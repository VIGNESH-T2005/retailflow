import {
  formatQuantity,
  type CreateStockCountRequest,
  type PaginationMeta,
  type SaveStockCountCountsRequest,
  type StockCount,
  type StockCountListQuery,
  type StockCountSummary,
} from '@retailflow/contracts';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { formatQuantity as formatDecimalQuantity, toDecimal } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import { hashIdempotentRequest } from '../../lib/request-fingerprint.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { createStockMovement, lockInventoryLevel } from '../inventory/inventory.repository.js';
import { isUniqueConstraintError, optionalText } from './stock-count.helpers.js';
import { toStockCount, toStockCountSummary } from './stock-count.mapper.js';
import {
  allocateStockCountNumber,
  createStockCount,
  createStockCountItems,
  findStockCountBranch,
  findStockCountById,
  findStockCountByIdempotencyKey,
  findStockCountInventoryLevels,
  findStockCountProducts,
  listStockCounts,
  lockStockCountRow,
  updateStockCountItemCountedQuantity,
  updateStockCountStatus,
  type StockCountItemRow,
  type StockCountRow,
  type StockCountWithIdempotencyRow,
} from './stock-count.repository.js';

export interface StockCountListResult {
  items: StockCountSummary[];
  meta: PaginationMeta;
}

export interface StockCountResult {
  stockCount: StockCount;
  replay: boolean;
}

function replayStockCount(
  existing: StockCountWithIdempotencyRow,
  requestHash: string,
): StockCountResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different stock count.',
    );
  }

  return { stockCount: toStockCount(existing), replay: true };
}

function requireItems(row: StockCountRow): StockCountItemRow[] {
  if (row.items.length === 0) {
    throw new Error('A stock count must have at least one item.');
  }

  // Locking inventory rows in a stable product order keeps concurrent counts
  // and adjustments from deadlocking on the same set of products.
  return [...row.items].sort((left, right) => left.productId.localeCompare(right.productId));
}

export async function getStockCounts(
  tenant: TenantContext,
  query: StockCountListQuery,
): Promise<StockCountListResult> {
  const { items, total } = await listStockCounts(prisma, tenant.organizationId, query);

  return {
    items: items.map(toStockCountSummary),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getStockCount(
  tenant: TenantContext,
  stockCountId: string,
): Promise<StockCount> {
  const stockCount = await findStockCountById(prisma, tenant.organizationId, stockCountId);

  if (!stockCount) {
    throw new AppError(404, 'NOT_FOUND', 'Stock count not found.');
  }

  return toStockCount(stockCount);
}

export async function createStockCountDraft(
  tenant: TenantContext,
  actorUserId: string,
  idempotencyKey: string,
  input: CreateStockCountRequest,
  metadata: RequestMetadata,
): Promise<StockCountResult> {
  const requestHash = hashIdempotentRequest(input);
  const existing = await findStockCountByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );

  if (existing) {
    return replayStockCount(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:stock-count:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findStockCountByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayStockCount(duplicate, requestHash);
        }

        const branch = await findStockCountBranch(
          transaction,
          tenant.organizationId,
          input.branchId,
        );
        if (!branch) {
          throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
        }
        if (!branch.isActive) {
          throw new AppError(409, 'CONFLICT', 'Stock counts cannot start for an inactive branch.');
        }

        const productIds = [...new Set(input.productIds)];
        if (productIds.length !== input.productIds.length) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Each product can appear only once on a stock count.',
            [
              {
                field: 'productIds',
                code: 'DUPLICATE_PRODUCT',
                message: 'Remove duplicate products from the count.',
              },
            ],
          );
        }

        const products = await findStockCountProducts(
          transaction,
          tenant.organizationId,
          productIds,
        );
        const productsById = new Map(products.map((product) => [product.id, product]));

        for (const [index, productId] of input.productIds.entries()) {
          if (!productsById.has(productId)) {
            throw new AppError(404, 'NOT_FOUND', 'One or more products were not found.', [
              {
                field: `productIds[${index}]`,
                code: 'PRODUCT_NOT_FOUND',
                message: 'This product does not belong to the organization.',
              },
            ]);
          }
        }

        const levels = await findStockCountInventoryLevels(
          transaction,
          tenant.organizationId,
          branch.id,
          productIds,
        );
        const quantities = new Map(
          levels.map((level) => [level.productId, formatDecimalQuantity(level.quantity)]),
        );

        const sequence = await allocateStockCountNumber(transaction, tenant.organizationId);
        const countNumber = `SC-${String(sequence).padStart(6, '0')}`;
        const stockCountId = randomUUID();

        await createStockCount(transaction, {
          id: stockCountId,
          organizationId: tenant.organizationId,
          branchId: branch.id,
          countNumber,
          sequence,
          note: optionalText(input.note),
          idempotencyKey,
          requestHash,
          createdByUserId: actorUserId,
        });

        await createStockCountItems(
          transaction,
          input.productIds.map((productId) => {
            const product = productsById.get(productId);
            if (!product) {
              throw new Error('Validated stock count product disappeared.');
            }

            return {
              organizationId: tenant.organizationId,
              stockCountId,
              productId: product.id,
              name: product.name,
              sku: product.sku,
              unit: product.unit,
              expectedQuantity: quantities.get(product.id) ?? '0.000',
            };
          }),
        );

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.STOCK_COUNT_CREATED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'stock_count',
          targetId: stockCountId,
          metadata: {
            countNumber,
            branchId: branch.id,
            itemCount: input.productIds.length,
          },
          ...auditFields(metadata),
        });

        const created = await findStockCountById(transaction, tenant.organizationId, stockCountId);
        if (!created) {
          throw new Error('Created stock count could not be loaded.');
        }

        return { stockCount: toStockCount(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const raced = await findStockCountByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (raced) {
        return replayStockCount(raced, requestHash);
      }
    }

    throw error;
  }
}

export async function saveStockCountCounts(
  tenant: TenantContext,
  actorUserId: string,
  stockCountId: string,
  input: SaveStockCountCountsRequest,
  metadata: RequestMetadata,
): Promise<StockCount> {
  return prisma.$transaction(
    async (transaction) => {
      const locked = await lockStockCountRow(transaction, tenant.organizationId, stockCountId);
      if (!locked) {
        throw new AppError(404, 'NOT_FOUND', 'Stock count not found.');
      }

      if (locked.status !== 'DRAFT') {
        throw new AppError(
          409,
          'CONFLICT',
          `Only draft stock counts can be counted. ${locked.count_number} is ${locked.status.toLowerCase()}.`,
        );
      }

      const stockCount = await findStockCountById(transaction, tenant.organizationId, stockCountId);
      if (!stockCount) {
        throw new AppError(404, 'NOT_FOUND', 'Stock count not found.');
      }

      const itemsById = new Map(stockCount.items.map((item) => [item.id, item]));
      for (const [index, entry] of input.items.entries()) {
        if (!itemsById.has(entry.itemId)) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'One or more stock count lines were not found.',
            [
              {
                field: `items[${index}].itemId`,
                code: 'ITEM_NOT_FOUND',
                message: 'This line does not belong to the stock count.',
              },
            ],
          );
        }
      }

      for (const entry of input.items) {
        await updateStockCountItemCountedQuantity(
          transaction,
          tenant.organizationId,
          entry.itemId,
          entry.countedQuantity === null ? null : formatQuantity(entry.countedQuantity),
        );
      }

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.STOCK_COUNT_COUNTS_SAVED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'stock_count',
        targetId: stockCountId,
        metadata: {
          countNumber: locked.count_number,
          savedItemCount: input.items.length,
        },
        ...auditFields(metadata),
      });

      const updated = await findStockCountById(transaction, tenant.organizationId, stockCountId);
      if (!updated) {
        throw new Error('Counted stock count could not be loaded.');
      }

      return toStockCount(updated);
    },
    { timeout: 20_000 },
  );
}

export async function postStockCount(
  tenant: TenantContext,
  actorUserId: string,
  stockCountId: string,
  metadata: RequestMetadata,
): Promise<StockCount> {
  return prisma.$transaction(
    async (transaction) => {
      const locked = await lockStockCountRow(transaction, tenant.organizationId, stockCountId);
      if (!locked) {
        throw new AppError(404, 'NOT_FOUND', 'Stock count not found.');
      }

      if (locked.status !== 'DRAFT') {
        throw new AppError(
          409,
          'CONFLICT',
          `Only draft stock counts can be posted. ${locked.count_number} is ${locked.status.toLowerCase()}.`,
        );
      }

      const stockCount = await findStockCountById(transaction, tenant.organizationId, stockCountId);
      if (!stockCount) {
        throw new AppError(404, 'NOT_FOUND', 'Stock count not found.');
      }

      const branch = await findStockCountBranch(
        transaction,
        tenant.organizationId,
        locked.branch_id,
      );
      if (!branch || !branch.isActive) {
        throw new AppError(409, 'CONFLICT', 'Stock counts cannot post for an inactive branch.');
      }

      const items = requireItems(stockCount);
      const countedById = new Map(items.map((item) => [item.id, item.countedQuantity]));

      const uncountedDetails = stockCount.items.flatMap((item, index) =>
        countedById.get(item.id) === null
          ? [
              {
                field: `items[${index}].countedQuantity`,
                code: 'COUNT_REQUIRED',
                message: `${item.name} has not been counted yet.`,
              },
            ]
          : [],
      );
      if (uncountedDetails.length > 0) {
        throw new AppError(
          409,
          'CONFLICT',
          'Every line must be counted before the count can be posted.',
          uncountedDetails,
        );
      }

      const staleDetails: Array<{ field: string; code: string; message: string }> = [];
      for (const item of items) {
        const level = await lockInventoryLevel(
          transaction,
          tenant.organizationId,
          locked.branch_id,
          item.productId,
        );
        const current = toDecimal(level.quantity);
        const expected = toDecimal(item.expectedQuantity);

        if (!current.equals(expected)) {
          const index = stockCount.items.findIndex((entry) => entry.id === item.id);
          staleDetails.push({
            field: `items[${index}].expectedQuantity`,
            code: 'STALE_COUNT',
            message: `${item.name} now has ${formatDecimalQuantity(current)} at ${branch.code}, but this count expected ${formatDecimalQuantity(expected)}. Start a new count.`,
          });
        }
      }

      if (staleDetails.length > 0) {
        throw new AppError(
          409,
          'CONFLICT',
          'Stock changed after this count started, so posting would overwrite newer movements.',
          staleDetails,
        );
      }

      let varianceItemCount = 0;
      let netVariance = toDecimal(0);

      for (const item of items) {
        const counted = toDecimal(item.countedQuantity ?? 0);
        const expected = toDecimal(item.expectedQuantity);
        const delta = counted.minus(expected);

        if (delta.isZero()) {
          continue;
        }

        varianceItemCount += 1;
        netVariance = netVariance.plus(delta);

        await createStockMovement(transaction, {
          organizationId: tenant.organizationId,
          branchId: locked.branch_id,
          productId: item.productId,
          type: 'ADJUSTMENT',
          reason: 'STOCK_COUNT',
          quantityDelta: formatDecimalQuantity(delta),
          note: `Stock count ${locked.count_number}`,
          createdByUserId: actorUserId,
          stockCountId,
          stockCountItemId: item.id,
        });
      }

      const postedAt = new Date();
      await updateStockCountStatus(transaction, tenant.organizationId, stockCountId, {
        status: 'POSTED',
        postedByUserId: actorUserId,
        postedAt,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.STOCK_COUNT_POSTED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'stock_count',
        targetId: stockCountId,
        metadata: {
          countNumber: locked.count_number,
          branchId: locked.branch_id,
          itemCount: items.length,
          varianceItemCount,
          netVarianceQuantity: formatDecimalQuantity(netVariance),
        },
        ...auditFields(metadata),
      });

      const updated = await findStockCountById(transaction, tenant.organizationId, stockCountId);
      if (!updated) {
        throw new Error('Posted stock count could not be loaded.');
      }

      return toStockCount(updated);
    },
    { timeout: 30_000 },
  );
}

export async function cancelStockCount(
  tenant: TenantContext,
  actorUserId: string,
  stockCountId: string,
  metadata: RequestMetadata,
): Promise<StockCount> {
  return prisma.$transaction(async (transaction) => {
    const locked = await lockStockCountRow(transaction, tenant.organizationId, stockCountId);
    if (!locked) {
      throw new AppError(404, 'NOT_FOUND', 'Stock count not found.');
    }

    if (locked.status !== 'DRAFT') {
      throw new AppError(
        409,
        'CONFLICT',
        `Only draft stock counts can be cancelled. ${locked.count_number} is ${locked.status.toLowerCase()}.`,
      );
    }

    const cancelledAt = new Date();
    await updateStockCountStatus(transaction, tenant.organizationId, stockCountId, {
      status: 'CANCELLED',
      cancelledByUserId: actorUserId,
      cancelledAt,
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.STOCK_COUNT_CANCELLED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'stock_count',
      targetId: stockCountId,
      metadata: {
        countNumber: locked.count_number,
        branchId: locked.branch_id,
      },
      ...auditFields(metadata),
    });

    const updated = await findStockCountById(transaction, tenant.organizationId, stockCountId);
    if (!updated) {
      throw new Error('Cancelled stock count could not be loaded.');
    }

    return toStockCount(updated);
  });
}
