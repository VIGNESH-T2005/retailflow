import {
  type CreatePurchaseReturnRequest,
  type PurchaseReturn,
  type PurchaseReturnListQuery,
  formatQuantity,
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
import { hashPurchaseRequest, isUniqueConstraintError, optionalText } from './purchase.helpers.js';
import { toPurchaseReturn } from './purchase.mapper.js';
import {
  allocatePurchaseReturnNumber,
  createPurchaseReturn,
  createPurchaseReturnItems,
  createPurchaseReturnStockMovements,
  findPurchaseOrderById,
  findPurchaseOrderItems,
  findPurchaseReturnById,
  findPurchaseReturnByIdempotencyKey,
  listPurchaseReturns,
  lockPurchaseOrderRow,
  type PurchaseReturnWithIdempotencyRow,
} from './purchase-order.repository.js';

export interface PurchaseReturnListResult {
  items: PurchaseReturn[];
  meta: ReturnType<typeof toPaginationMeta>;
}

export interface PurchaseReturnResult {
  purchaseReturn: PurchaseReturn;
  replay: boolean;
}

function replayReturn(
  existing: PurchaseReturnWithIdempotencyRow,
  requestHash: string,
): PurchaseReturnResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different purchase return.',
    );
  }

  return { purchaseReturn: toPurchaseReturn(existing), replay: true };
}

export async function getPurchaseReturns(
  tenant: TenantContext,
  query: PurchaseReturnListQuery,
): Promise<PurchaseReturnListResult> {
  const { items, total } = await listPurchaseReturns(prisma, tenant.organizationId, query);
  return {
    items: items.map(toPurchaseReturn),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getPurchaseReturn(
  tenant: TenantContext,
  purchaseReturnId: string,
): Promise<PurchaseReturn> {
  const purchaseReturn = await findPurchaseReturnById(
    prisma,
    tenant.organizationId,
    purchaseReturnId,
  );
  if (!purchaseReturn) {
    throw new AppError(404, 'NOT_FOUND', 'Purchase return not found.');
  }

  return toPurchaseReturn(purchaseReturn);
}

export async function getPurchaseOrderReturns(
  tenant: TenantContext,
  purchaseOrderId: string,
): Promise<PurchaseReturn[]> {
  const purchaseOrder = await findPurchaseOrderById(prisma, tenant.organizationId, purchaseOrderId);
  if (!purchaseOrder) {
    throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
  }

  return purchaseOrder.returns.map(toPurchaseReturn);
}

export async function returnPurchaseOrderItems(
  tenant: TenantContext,
  actorUserId: string,
  purchaseOrderId: string,
  idempotencyKey: string,
  input: CreatePurchaseReturnRequest,
  metadata: RequestMetadata,
): Promise<PurchaseReturnResult> {
  const requestHash = hashPurchaseRequest(input);
  const existing = await findPurchaseReturnByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );

  if (existing) {
    return replayReturn(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:return:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findPurchaseReturnByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayReturn(duplicate, requestHash);
        }

        const locked = await lockPurchaseOrderRow(
          transaction,
          tenant.organizationId,
          purchaseOrderId,
        );

        if (locked.status !== 'PARTIALLY_RECEIVED' && locked.status !== 'RECEIVED') {
          throw new AppError(409, 'CONFLICT', 'Only received stock can be returned to a supplier.');
        }

        const orderItems = await findPurchaseOrderItems(
          transaction,
          tenant.organizationId,
          purchaseOrderId,
        );
        const orderItemsById = new Map(orderItems.map((item) => [item.id, item]));

        const requested = input.items.map((item, index) => {
          const orderItem = orderItemsById.get(item.purchaseOrderItemId);
          if (!orderItem) {
            throw new AppError(
              404,
              'NOT_FOUND',
              'One or more purchase order items were not found.',
              [
                {
                  field: `items[${index}].purchaseOrderItemId`,
                  code: 'PURCHASE_ITEM_NOT_FOUND',
                  message: 'This item does not belong to the purchase order.',
                },
              ],
            );
          }

          const returnable = toDecimal(orderItem.quantityReceived).minus(
            orderItem.quantityReturned,
          );
          if (toDecimal(item.quantity).greaterThan(returnable)) {
            throw new AppError(
              409,
              'CONFLICT',
              'A purchase return exceeds the returnable quantity for one or more items.',
              [
                {
                  field: `items[${index}].quantity`,
                  code: 'EXCEEDS_RETURNABLE_QUANTITY',
                  message: `Only ${formatDecimalQuantity(returnable)} remains returnable for this item.`,
                },
              ],
            );
          }

          return { orderItem, quantity: formatQuantity(item.quantity) };
        });

        const sortedByProduct = [...requested].sort((left, right) =>
          left.orderItem.productId.localeCompare(right.orderItem.productId),
        );
        const productIds = [...new Set(sortedByProduct.map((entry) => entry.orderItem.productId))];
        const availableByProduct = new Map<string, string>();
        for (const productId of productIds) {
          const lockedLevel = await lockInventoryLevel(
            transaction,
            tenant.organizationId,
            locked.branch_id,
            productId,
          );
          availableByProduct.set(productId, lockedLevel.quantity);
        }

        for (const [index, entry] of requested.entries()) {
          const available = toDecimal(availableByProduct.get(entry.orderItem.productId) ?? '0');
          if (toDecimal(entry.quantity).greaterThan(available)) {
            throw new AppError(
              409,
              'CONFLICT',
              'A purchase return would make stock negative for one or more items.',
              [
                {
                  field: `items[${index}].quantity`,
                  code: 'INSUFFICIENT_STOCK',
                  message: `Only ${formatDecimalQuantity(available)} is available at this branch.`,
                },
              ],
            );
          }
        }

        const returnSequence = await allocatePurchaseReturnNumber(
          transaction,
          tenant.organizationId,
        );
        const returnNumber = `PRN-${String(returnSequence).padStart(6, '0')}`;
        const purchaseReturnId = randomUUID();
        const returnedAt = new Date();

        await createPurchaseReturn(transaction, {
          id: purchaseReturnId,
          organizationId: tenant.organizationId,
          purchaseOrderId,
          supplierId: locked.supplier_id,
          branchId: locked.branch_id,
          returnNumber,
          sequence: returnSequence,
          reason: input.reason,
          note: optionalText(input.note),
          idempotencyKey,
          requestHash,
          createdByUserId: actorUserId,
          returnedAt,
        });

        await createPurchaseReturnItems(
          transaction,
          requested.map((entry) => ({
            organizationId: tenant.organizationId,
            purchaseReturnId,
            purchaseOrderItemId: entry.orderItem.id,
            productId: entry.orderItem.productId,
            quantity: entry.quantity,
            unitCost: entry.orderItem.unitCost.toString(),
          })),
        );

        for (const entry of requested) {
          await transaction.purchaseOrderItem.update({
            where: {
              organizationId_id: {
                organizationId: tenant.organizationId,
                id: entry.orderItem.id,
              },
            },
            data: { quantityReturned: { increment: entry.quantity } },
            select: { id: true },
          });
        }

        await createPurchaseReturnStockMovements(
          transaction,
          purchaseReturnId,
          sortedByProduct.map((entry) => ({
            organizationId: tenant.organizationId,
            branchId: locked.branch_id,
            productId: entry.orderItem.productId,
            quantityDelta: formatDecimalQuantity(`-${entry.quantity}`),
            note: `Purchase return ${returnNumber} for order ${locked.order_number}`,
            createdByUserId: actorUserId,
          })),
        );

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.PURCHASE_RETURNED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'purchase_return',
          targetId: purchaseReturnId,
          metadata: {
            returnNumber,
            purchaseOrderId,
            orderNumber: locked.order_number,
            reason: input.reason,
            itemCount: requested.length,
          },
          ...auditFields(metadata),
        });

        const created = await findPurchaseReturnById(
          transaction,
          tenant.organizationId,
          purchaseReturnId,
        );
        if (!created) {
          throw new Error('Created purchase return could not be loaded.');
        }

        return { purchaseReturn: toPurchaseReturn(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findPurchaseReturnByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayReturn(replay, requestHash);
      }
    }

    throw error;
  }
}
