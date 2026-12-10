import {
  formatQuantity,
  type CreateStockTransferRequest,
  type PaginationMeta,
  type StockTransfer,
  type StockTransferListQuery,
  type StockTransferSummary,
} from '@retailflow/contracts';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { formatQuantity as formatDecimalQuantity, toDecimal } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { lockInventoryLevel } from '../inventory/inventory.repository.js';
import {
  hashTransferRequest,
  isUniqueConstraintError,
  optionalText,
} from './stock-transfer.helpers.js';
import { toStockTransfer, toStockTransferSummary } from './stock-transfer.mapper.js';
import {
  allocateStockTransferNumber,
  createStockTransfer,
  createStockTransferItems,
  createTransferStockMovements,
  findStockTransferById,
  findStockTransferByIdempotencyKey,
  findTransferBranch,
  findTransferProducts,
  listStockTransfers,
  lockStockTransferRow,
  updateStockTransferStatus,
  type StockTransferItemQuantityRow,
  type StockTransferRow,
  type StockTransferWithIdempotencyRow,
} from './stock-transfer.repository.js';

export interface StockTransferListResult {
  items: StockTransferSummary[];
  meta: PaginationMeta;
}

export interface StockTransferResult {
  transfer: StockTransfer;
  replay: boolean;
}

function replayTransfer(
  existing: StockTransferWithIdempotencyRow,
  requestHash: string,
): StockTransferResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different stock transfer.',
    );
  }

  return { transfer: toStockTransfer(existing), replay: true };
}

function requireItems(row: StockTransferRow): StockTransferItemQuantityRow[] {
  if (row.items.length === 0) {
    throw new Error('A stock transfer must have at least one item.');
  }

  // Locking inventory rows in a stable product order keeps concurrent transfers
  // from deadlocking on the same pair of items.
  return [...row.items].sort((left, right) => left.productId.localeCompare(right.productId));
}

export async function getStockTransfers(
  tenant: TenantContext,
  query: StockTransferListQuery,
): Promise<StockTransferListResult> {
  const { items, total } = await listStockTransfers(prisma, tenant.organizationId, query);

  return {
    items: items.map(toStockTransferSummary),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getStockTransfer(
  tenant: TenantContext,
  stockTransferId: string,
): Promise<StockTransfer> {
  const transfer = await findStockTransferById(prisma, tenant.organizationId, stockTransferId);

  if (!transfer) {
    throw new AppError(404, 'NOT_FOUND', 'Stock transfer not found.');
  }

  return toStockTransfer(transfer);
}

export async function createStockTransferDraft(
  tenant: TenantContext,
  actorUserId: string,
  idempotencyKey: string,
  input: CreateStockTransferRequest,
  metadata: RequestMetadata,
): Promise<StockTransferResult> {
  const requestHash = hashTransferRequest(input);
  const existing = await findStockTransferByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );

  if (existing) {
    return replayTransfer(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:transfer:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findStockTransferByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayTransfer(duplicate, requestHash);
        }

        if (input.fromBranchId === input.toBranchId) {
          throw new AppError(409, 'CONFLICT', 'Choose two different branches for a transfer.');
        }

        const fromBranch = await findTransferBranch(
          transaction,
          tenant.organizationId,
          input.fromBranchId,
        );
        if (!fromBranch) {
          throw new AppError(404, 'NOT_FOUND', 'Source branch not found.');
        }
        if (!fromBranch.isActive) {
          throw new AppError(
            409,
            'CONFLICT',
            'Stock cannot be dispatched from an inactive branch.',
          );
        }

        const toBranch = await findTransferBranch(
          transaction,
          tenant.organizationId,
          input.toBranchId,
        );
        if (!toBranch) {
          throw new AppError(404, 'NOT_FOUND', 'Destination branch not found.');
        }
        if (!toBranch.isActive) {
          throw new AppError(409, 'CONFLICT', 'Stock cannot be transferred to an inactive branch.');
        }

        const productIds = [...new Set(input.items.map((item) => item.productId))];
        if (productIds.length !== input.items.length) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Each product can appear only once on a transfer.',
            [
              {
                field: 'items',
                code: 'DUPLICATE_PRODUCT',
                message: 'Remove duplicate product lines from the transfer.',
              },
            ],
          );
        }

        const products = await findTransferProducts(transaction, tenant.organizationId, productIds);
        const productsById = new Map(products.map((product) => [product.id, product]));

        for (const [index, item] of input.items.entries()) {
          if (!productsById.has(item.productId)) {
            throw new AppError(404, 'NOT_FOUND', 'One or more products were not found.', [
              {
                field: `items[${index}].productId`,
                code: 'PRODUCT_NOT_FOUND',
                message: 'This product does not belong to the organization.',
              },
            ]);
          }
        }

        const sequence = await allocateStockTransferNumber(transaction, tenant.organizationId);
        const transferNumber = `TR-${String(sequence).padStart(6, '0')}`;
        const stockTransferId = randomUUID();

        await createStockTransfer(transaction, {
          id: stockTransferId,
          organizationId: tenant.organizationId,
          fromBranchId: fromBranch.id,
          toBranchId: toBranch.id,
          transferNumber,
          sequence,
          note: optionalText(input.note),
          idempotencyKey,
          requestHash,
          createdByUserId: actorUserId,
        });

        await createStockTransferItems(
          transaction,
          input.items.map((item) => {
            const product = productsById.get(item.productId);
            if (!product) {
              throw new Error('Validated transfer product disappeared.');
            }

            return {
              organizationId: tenant.organizationId,
              stockTransferId,
              productId: product.id,
              name: product.name,
              sku: product.sku,
              unit: product.unit,
              quantity: formatQuantity(item.quantity),
            };
          }),
        );

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.STOCK_TRANSFER_CREATED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'stock_transfer',
          targetId: stockTransferId,
          metadata: {
            transferNumber,
            fromBranchId: fromBranch.id,
            toBranchId: toBranch.id,
            itemCount: input.items.length,
          },
          ...auditFields(metadata),
        });

        const created = await findStockTransferById(
          transaction,
          tenant.organizationId,
          stockTransferId,
        );
        if (!created) {
          throw new Error('Created stock transfer could not be loaded.');
        }

        return { transfer: toStockTransfer(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const raced = await findStockTransferByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (raced) {
        return replayTransfer(raced, requestHash);
      }
    }

    throw error;
  }
}

export async function dispatchStockTransfer(
  tenant: TenantContext,
  actorUserId: string,
  stockTransferId: string,
  metadata: RequestMetadata,
): Promise<StockTransfer> {
  return prisma.$transaction(
    async (transaction) => {
      const locked = await lockStockTransferRow(
        transaction,
        tenant.organizationId,
        stockTransferId,
      );
      if (!locked) {
        throw new AppError(404, 'NOT_FOUND', 'Stock transfer not found.');
      }

      if (locked.status !== 'DRAFT') {
        throw new AppError(
          409,
          'CONFLICT',
          `Transfer ${locked.transfer_number} is already ${locked.status.toLowerCase()}.`,
        );
      }

      const transfer = await findStockTransferById(
        transaction,
        tenant.organizationId,
        stockTransferId,
      );
      if (!transfer) {
        throw new AppError(404, 'NOT_FOUND', 'Stock transfer not found.');
      }

      const fromBranch = await findTransferBranch(
        transaction,
        tenant.organizationId,
        locked.from_branch_id,
      );
      if (!fromBranch || !fromBranch.isActive) {
        throw new AppError(409, 'CONFLICT', 'Stock cannot be dispatched from an inactive branch.');
      }

      const toBranch = await findTransferBranch(
        transaction,
        tenant.organizationId,
        locked.to_branch_id,
      );
      if (!toBranch || !toBranch.isActive) {
        throw new AppError(409, 'CONFLICT', 'Stock cannot be transferred to an inactive branch.');
      }

      const items = requireItems(transfer);

      for (const [index, item] of items.entries()) {
        const level = await lockInventoryLevel(
          transaction,
          tenant.organizationId,
          locked.from_branch_id,
          item.productId,
        );
        const available = toDecimal(level.quantity);
        const requested = toDecimal(item.quantity);

        if (requested.greaterThan(available)) {
          throw new AppError(
            409,
            'CONFLICT',
            'One or more products do not have enough stock at the source branch.',
            [
              {
                field: `items[${index}].quantity`,
                code: 'INSUFFICIENT_STOCK',
                message: `${item.name} has only ${formatDecimalQuantity(available)} available at ${fromBranch.code}.`,
              },
            ],
          );
        }
      }

      await createTransferStockMovements(
        transaction,
        'TRANSFER_OUT',
        items.map((item) => ({
          organizationId: tenant.organizationId,
          branchId: locked.from_branch_id,
          productId: item.productId,
          stockTransferId,
          stockTransferItemId: item.id,
          quantityDelta: formatQuantity(toDecimal(item.quantity).negated()),
          note: `Transfer ${locked.transfer_number} to ${toBranch.code}`,
          createdByUserId: actorUserId,
        })),
      );

      const dispatchedAt = new Date();
      await updateStockTransferStatus(transaction, tenant.organizationId, stockTransferId, {
        status: 'DISPATCHED',
        dispatchedByUserId: actorUserId,
        dispatchedAt,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.STOCK_TRANSFER_DISPATCHED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'stock_transfer',
        targetId: stockTransferId,
        metadata: {
          transferNumber: locked.transfer_number,
          fromBranchId: locked.from_branch_id,
          toBranchId: locked.to_branch_id,
          itemCount: items.length,
        },
        ...auditFields(metadata),
      });

      const updated = await findStockTransferById(
        transaction,
        tenant.organizationId,
        stockTransferId,
      );
      if (!updated) {
        throw new Error('Dispatched stock transfer could not be loaded.');
      }

      return toStockTransfer(updated);
    },
    { timeout: 20_000 },
  );
}

export async function receiveStockTransfer(
  tenant: TenantContext,
  actorUserId: string,
  stockTransferId: string,
  metadata: RequestMetadata,
): Promise<StockTransfer> {
  return prisma.$transaction(
    async (transaction) => {
      const locked = await lockStockTransferRow(
        transaction,
        tenant.organizationId,
        stockTransferId,
      );
      if (!locked) {
        throw new AppError(404, 'NOT_FOUND', 'Stock transfer not found.');
      }

      if (locked.status !== 'DISPATCHED') {
        throw new AppError(
          409,
          'CONFLICT',
          `Only dispatched transfers can be received. Transfer ${locked.transfer_number} is ${locked.status.toLowerCase()}.`,
        );
      }

      const transfer = await findStockTransferById(
        transaction,
        tenant.organizationId,
        stockTransferId,
      );
      if (!transfer) {
        throw new AppError(404, 'NOT_FOUND', 'Stock transfer not found.');
      }

      const toBranch = await findTransferBranch(
        transaction,
        tenant.organizationId,
        locked.to_branch_id,
      );
      if (!toBranch || !toBranch.isActive) {
        throw new AppError(409, 'CONFLICT', 'Stock cannot be received into an inactive branch.');
      }

      const items = requireItems(transfer);

      await createTransferStockMovements(
        transaction,
        'TRANSFER_IN',
        items.map((item) => ({
          organizationId: tenant.organizationId,
          branchId: locked.to_branch_id,
          productId: item.productId,
          stockTransferId,
          stockTransferItemId: item.id,
          quantityDelta: formatQuantity(item.quantity),
          note: `Transfer ${locked.transfer_number} from ${transfer.fromBranch.code}`,
          createdByUserId: actorUserId,
        })),
      );

      const receivedAt = new Date();
      await updateStockTransferStatus(transaction, tenant.organizationId, stockTransferId, {
        status: 'RECEIVED',
        receivedByUserId: actorUserId,
        receivedAt,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.STOCK_TRANSFER_RECEIVED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'stock_transfer',
        targetId: stockTransferId,
        metadata: {
          transferNumber: locked.transfer_number,
          fromBranchId: locked.from_branch_id,
          toBranchId: locked.to_branch_id,
          itemCount: items.length,
        },
        ...auditFields(metadata),
      });

      const updated = await findStockTransferById(
        transaction,
        tenant.organizationId,
        stockTransferId,
      );
      if (!updated) {
        throw new Error('Received stock transfer could not be loaded.');
      }

      return toStockTransfer(updated);
    },
    { timeout: 20_000 },
  );
}

export async function cancelStockTransfer(
  tenant: TenantContext,
  actorUserId: string,
  stockTransferId: string,
  metadata: RequestMetadata,
): Promise<StockTransfer> {
  return prisma.$transaction(async (transaction) => {
    const locked = await lockStockTransferRow(transaction, tenant.organizationId, stockTransferId);
    if (!locked) {
      throw new AppError(404, 'NOT_FOUND', 'Stock transfer not found.');
    }

    if (locked.status !== 'DRAFT') {
      throw new AppError(
        409,
        'CONFLICT',
        `Only draft transfers can be cancelled. Transfer ${locked.transfer_number} is ${locked.status.toLowerCase()}.`,
      );
    }

    const cancelledAt = new Date();
    await updateStockTransferStatus(transaction, tenant.organizationId, stockTransferId, {
      status: 'CANCELLED',
      cancelledByUserId: actorUserId,
      cancelledAt,
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.STOCK_TRANSFER_CANCELLED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'stock_transfer',
      targetId: stockTransferId,
      metadata: {
        transferNumber: locked.transfer_number,
        fromBranchId: locked.from_branch_id,
        toBranchId: locked.to_branch_id,
      },
      ...auditFields(metadata),
    });

    const updated = await findStockTransferById(
      transaction,
      tenant.organizationId,
      stockTransferId,
    );
    if (!updated) {
      throw new Error('Cancelled stock transfer could not be loaded.');
    }

    return toStockTransfer(updated);
  });
}
