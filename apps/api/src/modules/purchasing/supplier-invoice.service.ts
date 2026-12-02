import {
  type CreateSupplierInvoiceRequest,
  type SupplierInvoice,
  type SupplierInvoiceListQuery,
  formatMoney,
  roundMoney,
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
import { isUniqueConstraintError, optionalText, parseDateOnly } from './purchase.helpers.js';
import { toSupplierInvoice } from './purchase.mapper.js';
import {
  createSupplierInvoice,
  createSupplierInvoiceItems,
  findInvoicedQuantities,
  findPurchaseOrderById,
  findPurchaseOrderItems,
  findPurchaseSupplier,
  findSupplierInvoiceById,
  findSupplierInvoiceByNumber,
  listSupplierInvoices,
  lockPurchaseOrderRow,
} from './purchase-order.repository.js';

export interface SupplierInvoiceListResult {
  items: SupplierInvoice[];
  meta: ReturnType<typeof toPaginationMeta>;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export async function getSupplierInvoices(
  tenant: TenantContext,
  query: SupplierInvoiceListQuery,
): Promise<SupplierInvoiceListResult> {
  const { items, total } = await listSupplierInvoices(prisma, tenant.organizationId, query);
  return {
    items: items.map(toSupplierInvoice),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getSupplierInvoice(
  tenant: TenantContext,
  supplierInvoiceId: string,
): Promise<SupplierInvoice> {
  const invoice = await findSupplierInvoiceById(prisma, tenant.organizationId, supplierInvoiceId);
  if (!invoice) {
    throw new AppError(404, 'NOT_FOUND', 'Supplier invoice not found.');
  }

  return toSupplierInvoice(invoice);
}

export async function getPurchaseOrderInvoices(
  tenant: TenantContext,
  purchaseOrderId: string,
): Promise<SupplierInvoice[]> {
  const purchaseOrder = await findPurchaseOrderById(prisma, tenant.organizationId, purchaseOrderId);
  if (!purchaseOrder) {
    throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
  }

  return purchaseOrder.invoices.map(toSupplierInvoice);
}

export async function recordSupplierInvoice(
  tenant: TenantContext,
  actorUserId: string,
  purchaseOrderId: string,
  input: CreateSupplierInvoiceRequest,
  metadata: RequestMetadata,
): Promise<SupplierInvoice> {
  try {
    return await prisma.$transaction(
      async (transaction) => {
        const locked = await lockPurchaseOrderRow(
          transaction,
          tenant.organizationId,
          purchaseOrderId,
        );

        if (locked.status !== 'PARTIALLY_RECEIVED' && locked.status !== 'RECEIVED') {
          throw new AppError(
            409,
            'CONFLICT',
            'Supplier invoices can only be recorded against received stock.',
          );
        }

        const existingNumber = await findSupplierInvoiceByNumber(
          transaction,
          tenant.organizationId,
          locked.supplier_id,
          input.supplierInvoiceNumber,
        );
        if (existingNumber) {
          throw new AppError(409, 'CONFLICT', 'This supplier invoice number is already recorded.', [
            {
              field: 'supplierInvoiceNumber',
              code: 'DUPLICATE_SUPPLIER_INVOICE',
              message: 'Supplier invoice numbers must be unique per supplier.',
            },
          ]);
        }

        const supplier = await findPurchaseSupplier(
          transaction,
          tenant.organizationId,
          locked.supplier_id,
        );
        if (!supplier) {
          throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
        }

        const orderItems = await findPurchaseOrderItems(
          transaction,
          tenant.organizationId,
          purchaseOrderId,
        );
        const orderItemsById = new Map(orderItems.map((item) => [item.id, item]));
        const invoicedQuantities = await findInvoicedQuantities(
          transaction,
          tenant.organizationId,
          [...orderItemsById.keys()],
        );

        const invoiceLines = input.items.map((item, index) => {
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

          const alreadyInvoiced = toDecimal(invoicedQuantities.get(orderItem.id) ?? '0');
          const remaining = toDecimal(orderItem.quantityReceived).minus(alreadyInvoiced);
          const quantity = toDecimal(item.quantity);
          if (quantity.greaterThan(remaining)) {
            throw new AppError(
              409,
              'CONFLICT',
              'A supplier invoice exceeds the received quantity for one or more items.',
              [
                {
                  field: `items[${index}].quantity`,
                  code: 'EXCEEDS_RECEIVED_QUANTITY',
                  message: `Only ${formatDecimalQuantity(remaining)} remains uninvoiced for this item.`,
                },
              ],
            );
          }

          const grossAmount = roundMoney(toDecimal(orderItem.unitCost).times(quantity));
          const taxAmount = roundMoney(grossAmount.times(orderItem.taxRateBps).dividedBy(10_000));

          return {
            orderItem,
            quantity: formatDecimalQuantity(quantity),
            grossAmount,
            taxAmount,
            lineTotal: grossAmount.plus(taxAmount),
          };
        });

        const subtotal = invoiceLines.reduce(
          (sum, line) => sum.plus(line.grossAmount),
          toDecimal(0),
        );
        const taxTotal = invoiceLines.reduce((sum, line) => sum.plus(line.taxAmount), toDecimal(0));
        const total = invoiceLines.reduce((sum, line) => sum.plus(line.lineTotal), toDecimal(0));

        const invoiceDate = parseDateOnly(input.invoiceDate);
        const dueDate = input.dueDate
          ? parseDateOnly(input.dueDate)
          : addDays(invoiceDate, supplier.paymentTermsDays);

        const supplierInvoiceId = randomUUID();
        await createSupplierInvoice(transaction, {
          id: supplierInvoiceId,
          organizationId: tenant.organizationId,
          purchaseOrderId,
          supplierId: locked.supplier_id,
          supplierInvoiceNumber: input.supplierInvoiceNumber,
          invoiceDate,
          dueDate,
          currency: locked.currency,
          subtotal: formatMoney(subtotal),
          taxTotal: formatMoney(taxTotal),
          total: formatMoney(total),
          notes: optionalText(input.notes),
          createdByUserId: actorUserId,
        });

        await createSupplierInvoiceItems(
          transaction,
          invoiceLines.map((line) => ({
            organizationId: tenant.organizationId,
            supplierInvoiceId,
            purchaseOrderItemId: line.orderItem.id,
            productId: line.orderItem.productId,
            quantity: line.quantity,
            unitCost: line.orderItem.unitCost.toString(),
            taxRateBps: line.orderItem.taxRateBps,
            taxAmount: formatMoney(line.taxAmount),
            lineTotal: formatMoney(line.lineTotal),
          })),
        );

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.SUPPLIER_INVOICE_CREATED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'supplier_invoice',
          targetId: supplierInvoiceId,
          metadata: {
            supplierInvoiceNumber: input.supplierInvoiceNumber,
            purchaseOrderId,
            supplierId: locked.supplier_id,
            total: formatMoney(total),
            itemCount: invoiceLines.length,
          },
          ...auditFields(metadata),
        });

        const created = await findSupplierInvoiceById(
          transaction,
          tenant.organizationId,
          supplierInvoiceId,
        );
        if (!created) {
          throw new Error('Created supplier invoice could not be loaded.');
        }

        return toSupplierInvoice(created);
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'This supplier invoice number is already recorded.', [
        {
          field: 'supplierInvoiceNumber',
          code: 'DUPLICATE_SUPPLIER_INVOICE',
          message: 'Supplier invoice numbers must be unique per supplier.',
        },
      ]);
    }

    throw error;
  }
}
