import type {
  CreateStockAdjustmentRequest,
  InventoryLevel,
  InventoryListQuery,
  LowStockQuery,
  MovementListQuery,
  PaginationMeta,
  StockMovement,
} from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { formatQuantity, toDecimal } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { findProductById } from '../catalog/product.repository.js';
import {
  createStockMovement,
  findInventoryLevel,
  listInventoryLevels,
  listLowStockLevels,
  listStockMovements,
  lockInventoryLevel,
  type InventoryLevelRow,
  type LowStockRow,
  type StockMovementRow,
} from './inventory.repository.js';

function toInventoryLevel(row: InventoryLevelRow): InventoryLevel {
  const quantity = toDecimal(row.quantity);
  return {
    id: row.id,
    branch: row.branch,
    product: {
      id: row.product.id,
      name: row.product.name,
      sku: row.product.sku,
      barcode: row.product.barcode,
      unit: row.product.unit,
    },
    quantity: formatQuantity(quantity),
    reorderPoint: formatQuantity(row.product.reorderPoint),
    isLowStock: quantity.lessThanOrEqualTo(toDecimal(row.product.reorderPoint)),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toStockMovement(row: StockMovementRow): StockMovement {
  return {
    id: row.id,
    type: row.type,
    reason: row.reason,
    quantityDelta: formatQuantity(row.quantityDelta),
    quantityAfter: formatQuantity(row.quantityAfter),
    branch: row.branch,
    product: row.product,
    note: row.note,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function lowStockToInventoryLevel(row: LowStockRow): InventoryLevel {
  return {
    id: row.id,
    branch: {
      id: row.branch_id,
      name: row.branch_name,
      code: row.branch_code,
    },
    product: {
      id: row.product_id,
      name: row.product_name,
      sku: row.sku,
      barcode: row.barcode,
      unit: row.unit as InventoryLevel['product']['unit'],
    },
    quantity: formatQuantity(row.quantity),
    reorderPoint: formatQuantity(row.reorder_point),
    isLowStock: true,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function getInventory(
  tenant: TenantContext,
  query: InventoryListQuery,
): Promise<{ items: InventoryLevel[]; meta: PaginationMeta }> {
  const { items, total } = await listInventoryLevels(prisma, tenant.organizationId, query);
  return {
    items: items.map(toInventoryLevel),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getLowStock(
  tenant: TenantContext,
  query: LowStockQuery,
): Promise<{ items: InventoryLevel[]; meta: PaginationMeta }> {
  const { items, total } = await listLowStockLevels(
    prisma,
    tenant.organizationId,
    query.branchId,
    query.page,
    query.pageSize,
  );

  return {
    items: items.map(lowStockToInventoryLevel),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getMovements(
  tenant: TenantContext,
  query: MovementListQuery,
): Promise<{ items: StockMovement[]; meta: PaginationMeta }> {
  const { items, total } = await listStockMovements(prisma, tenant.organizationId, query);
  return {
    items: items.map(toStockMovement),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function adjustStock(
  tenant: TenantContext,
  actorUserId: string,
  input: CreateStockAdjustmentRequest,
  metadata: RequestMetadata,
): Promise<{ movement: StockMovement; level: InventoryLevel }> {
  const branch = await prisma.branch.findUnique({
    where: { id: input.branchId, organizationId: tenant.organizationId },
    select: { id: true, name: true, isActive: true },
  });

  if (!branch) {
    throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
  }

  if (!branch.isActive) {
    throw new AppError(409, 'CONFLICT', 'Stock cannot be adjusted for an inactive branch.');
  }

  const product = await findProductById(prisma, tenant.organizationId, input.productId);
  if (!product) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found.');
  }

  if (product.status === 'ARCHIVED') {
    throw new AppError(409, 'CONFLICT', 'Stock cannot be adjusted for an archived product.');
  }

  const delta = toDecimal(input.quantityDelta);

  return prisma.$transaction(async (transaction) => {
    const locked = await lockInventoryLevel(
      transaction,
      tenant.organizationId,
      branch.id,
      product.id,
    );

    const resultingQuantity = toDecimal(locked.quantity).plus(delta);
    if (resultingQuantity.isNegative()) {
      throw new AppError(409, 'CONFLICT', 'The adjustment would make stock negative.', [
        {
          field: 'quantityDelta',
          code: 'INSUFFICIENT_STOCK',
          message: `Only ${formatQuantity(locked.quantity)} is available for this product at this branch.`,
        },
      ]);
    }

    const movement = await createStockMovement(transaction, {
      organizationId: tenant.organizationId,
      branchId: branch.id,
      productId: product.id,
      type: 'ADJUSTMENT',
      reason: input.reason,
      quantityDelta: formatQuantity(delta),
      note: input.note ?? null,
      createdByUserId: actorUserId,
    });

    const level = await findInventoryLevel(
      transaction,
      tenant.organizationId,
      branch.id,
      product.id,
    );

    if (!level) {
      throw new Error('Inventory level disappeared after applying a stock movement.');
    }

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.STOCK_ADJUSTED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'stock_movement',
      targetId: movement.id,
      metadata: {
        branchId: branch.id,
        productId: product.id,
        quantityDelta: formatQuantity(delta),
        quantityAfter: formatQuantity(movement.quantityAfter),
        reason: input.reason,
      },
      ...auditFields(metadata),
    });

    return {
      movement: toStockMovement(movement),
      level: toInventoryLevel(level),
    };
  });
}
