import {
  type CreatePurchaseReceiptRequest,
  type PurchaseReceipt,
  formatQuantity,
} from '@retailflow/contracts';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { formatQuantity as formatDecimalQuantity, toDecimal } from '../../lib/decimal.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { hashPurchaseRequest, isUniqueConstraintError, optionalText } from './purchase.helpers.js';
import { toPurchaseReceipt } from './purchase.mapper.js';
import {
  allocatePurchaseReceiptNumber,
  createPurchaseReceipt,
  createPurchaseReceiptItems,
  createPurchaseReceiptStockMovements,
  findPurchaseBranch,
  findPurchaseOrderById,
  findPurchaseOrderItems,
  findPurchaseReceiptById,
  findPurchaseReceiptByIdempotencyKey,
  lockPurchaseOrderRow,
  updatePurchaseOrderStatus,
  type PurchaseReceiptWithIdempotencyRow,
} from './purchase-order.repository.js';

export interface PurchaseReceiptResult {
  receipt: PurchaseReceipt;
  replay: boolean;
}

function replayReceipt(
  existing: PurchaseReceiptWithIdempotencyRow,
  requestHash: string,
): PurchaseReceiptResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different goods receipt.',
    );
  }

  return { receipt: toPurchaseReceipt(existing), replay: true };
}

export async function receivePurchaseOrder(
  tenant: TenantContext,
  actorUserId: string,
  purchaseOrderId: string,
  idempotencyKey: string,
  input: CreatePurchaseReceiptRequest,
  metadata: RequestMetadata,
): Promise<PurchaseReceiptResult> {
  const requestHash = hashPurchaseRequest(input);
  const existing = await findPurchaseReceiptByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );

  if (existing) {
    return replayReceipt(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:receipt:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findPurchaseReceiptByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayReceipt(duplicate, requestHash);
        }

        const locked = await lockPurchaseOrderRow(
          transaction,
          tenant.organizationId,
          purchaseOrderId,
        );

        if (locked.status !== 'ORDERED' && locked.status !== 'PARTIALLY_RECEIVED') {
          throw new AppError(
            409,
            'CONFLICT',
            'Only ordered or partially received purchase orders can be received.',
          );
        }

        const branch = await findPurchaseBranch(
          transaction,
          tenant.organizationId,
          locked.branch_id,
        );
        if (!branch || !branch.isActive) {
          throw new AppError(409, 'CONFLICT', 'Goods cannot be received into an inactive branch.');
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

          const outstanding = toDecimal(orderItem.quantityOrdered).minus(
            orderItem.quantityReceived,
          );
          if (toDecimal(item.quantity).greaterThan(outstanding)) {
            throw new AppError(
              409,
              'CONFLICT',
              'A goods receipt exceeds the outstanding quantity for one or more items.',
              [
                {
                  field: `items[${index}].quantity`,
                  code: 'EXCEEDS_OUTSTANDING_QUANTITY',
                  message: `Only ${formatDecimalQuantity(outstanding)} remains outstanding for this item.`,
                },
              ],
            );
          }

          return { orderItem, quantity: formatQuantity(item.quantity) };
        });

        const receiptSequence = await allocatePurchaseReceiptNumber(
          transaction,
          tenant.organizationId,
        );
        const receiptNumber = `GRN-${String(receiptSequence).padStart(6, '0')}`;
        const purchaseReceiptId = randomUUID();
        const receivedAt = new Date();

        await createPurchaseReceipt(transaction, {
          id: purchaseReceiptId,
          organizationId: tenant.organizationId,
          purchaseOrderId,
          supplierId: locked.supplier_id,
          branchId: locked.branch_id,
          receiptNumber,
          sequence: receiptSequence,
          note: optionalText(input.note),
          idempotencyKey,
          requestHash,
          receivedByUserId: actorUserId,
          receivedAt,
        });

        await createPurchaseReceiptItems(
          transaction,
          requested.map((entry) => ({
            organizationId: tenant.organizationId,
            purchaseReceiptId,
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
            data: { quantityReceived: { increment: entry.quantity } },
            select: { id: true },
          });
        }

        const receivedByItemId = new Map(
          requested.map((entry) => [entry.orderItem.id, entry.quantity]),
        );
        const fullyReceived = orderItems.every((item) => {
          const nextReceived = toDecimal(item.quantityReceived).plus(
            receivedByItemId.get(item.id) ?? 0,
          );
          return nextReceived.greaterThanOrEqualTo(item.quantityOrdered);
        });
        const nextStatus = fullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';

        if (nextStatus !== locked.status) {
          await updatePurchaseOrderStatus(transaction, tenant.organizationId, purchaseOrderId, {
            status: nextStatus,
          });
        }

        const sortedMovements = [...requested].sort((left, right) =>
          left.orderItem.productId.localeCompare(right.orderItem.productId),
        );
        await createPurchaseReceiptStockMovements(
          transaction,
          purchaseReceiptId,
          sortedMovements.map((entry) => ({
            organizationId: tenant.organizationId,
            branchId: locked.branch_id,
            productId: entry.orderItem.productId,
            quantityDelta: formatDecimalQuantity(entry.quantity),
            note: `Goods receipt ${receiptNumber} for order ${locked.order_number}`,
            createdByUserId: actorUserId,
          })),
        );

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.PURCHASE_RECEIVED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'purchase_receipt',
          targetId: purchaseReceiptId,
          metadata: {
            receiptNumber,
            purchaseOrderId,
            orderNumber: locked.order_number,
            itemCount: requested.length,
            purchaseOrderStatus: nextStatus,
          },
          ...auditFields(metadata),
        });

        const created = await findPurchaseReceiptById(
          transaction,
          tenant.organizationId,
          purchaseReceiptId,
        );
        if (!created) {
          throw new Error('Created goods receipt could not be loaded.');
        }

        return { receipt: toPurchaseReceipt(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findPurchaseReceiptByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayReceipt(replay, requestHash);
      }
    }

    throw error;
  }
}

export async function getPurchaseOrderReceipts(
  tenant: TenantContext,
  purchaseOrderId: string,
): Promise<PurchaseReceipt[]> {
  const purchaseOrder = await findPurchaseOrderById(prisma, tenant.organizationId, purchaseOrderId);
  if (!purchaseOrder) {
    throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
  }

  return purchaseOrder.receipts.map(toPurchaseReceipt);
}
