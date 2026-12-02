import {
  formatMoney,
  formatQuantity,
  purchaseOrderSchema,
  purchaseReceiptSchema,
  purchaseReturnSchema,
  supplierInvoiceSchema,
  type PurchaseOrder,
  type PurchaseOrderSummary,
  type PurchaseReceipt,
  type PurchaseReturn,
  type SupplierInvoice,
} from '@retailflow/contracts';
import { toDecimal } from '../../lib/decimal.js';
import type {
  PurchaseOrderDetailRow,
  PurchaseOrderRow,
  PurchaseReceiptRow,
  PurchaseReceiptWithIdempotencyRow,
  PurchaseReturnRow,
  PurchaseReturnWithIdempotencyRow,
  SupplierInvoiceRow,
} from './purchase-order.repository.js';

export function toDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function toPurchaseOrderSummary(row: PurchaseOrderRow): PurchaseOrderSummary {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    status: row.status,
    supplier: row.supplier,
    branch: row.branch,
    currency: row.currency,
    subtotal: formatMoney(row.subtotal),
    taxTotal: formatMoney(row.taxTotal),
    total: formatMoney(row.total),
    expectedDate: row.expectedDate ? toDateOnly(row.expectedDate) : null,
    notes: row.notes,
    orderedAt: row.orderedAt ? row.orderedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPurchaseOrder(row: PurchaseOrderDetailRow): PurchaseOrder {
  return purchaseOrderSchema.parse({
    ...toPurchaseOrderSummary(row),
    items: row.items.map((item) => {
      const outstanding = toDecimal(item.quantityOrdered).minus(item.quantityReceived);
      const returnable = toDecimal(item.quantityReceived).minus(item.quantityReturned);
      return {
        id: item.id,
        productId: item.productId,
        name: item.name,
        sku: item.sku,
        unit: item.unit,
        quantityOrdered: formatQuantity(item.quantityOrdered),
        quantityReceived: formatQuantity(item.quantityReceived),
        quantityReturned: formatQuantity(item.quantityReturned),
        quantityOutstanding: formatQuantity(outstanding),
        quantityReturnable: formatQuantity(returnable),
        unitCost: formatMoney(item.unitCost),
        taxCategory: item.taxCategory,
        taxRateBps: item.taxRateBps,
        taxAmount: formatMoney(item.taxAmount),
        lineTotal: formatMoney(item.lineTotal),
      };
    }),
    receipts: row.receipts.map(toPurchaseReceipt),
    invoices: row.invoices.map(toSupplierInvoice),
    returns: row.returns.map(toPurchaseReturn),
  });
}

export function toPurchaseReceipt(
  row: PurchaseReceiptRow | PurchaseReceiptWithIdempotencyRow,
): PurchaseReceipt {
  return purchaseReceiptSchema.parse({
    id: row.id,
    receiptNumber: row.receiptNumber,
    purchaseOrderId: row.purchaseOrderId,
    supplier: row.supplier,
    branch: row.branch,
    note: row.note,
    items: row.items.map((item) => ({
      id: item.id,
      purchaseOrderItemId: item.purchaseOrderItemId,
      productId: item.productId,
      name: item.purchaseOrderItem.name,
      sku: item.purchaseOrderItem.sku,
      unit: item.purchaseOrderItem.unit,
      quantity: formatQuantity(item.quantity),
      unitCost: formatMoney(item.unitCost),
    })),
    receivedBy: row.receivedBy,
    receivedAt: row.receivedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  });
}

export function toSupplierInvoice(
  row: SupplierInvoiceRow | PurchaseOrderDetailRow['invoices'][number],
): SupplierInvoice {
  return supplierInvoiceSchema.parse({
    id: row.id,
    supplierInvoiceNumber: row.supplierInvoiceNumber,
    purchaseOrderId: row.purchaseOrderId,
    supplier: row.supplier,
    currency: row.currency,
    invoiceDate: toDateOnly(row.invoiceDate),
    dueDate: row.dueDate ? toDateOnly(row.dueDate) : null,
    subtotal: formatMoney(row.subtotal),
    taxTotal: formatMoney(row.taxTotal),
    total: formatMoney(row.total),
    notes: row.notes,
    items: row.items.map((item) => ({
      id: item.id,
      purchaseOrderItemId: item.purchaseOrderItemId,
      productId: item.productId,
      name: item.purchaseOrderItem.name,
      sku: item.purchaseOrderItem.sku,
      unit: item.purchaseOrderItem.unit,
      quantity: formatQuantity(item.quantity),
      unitCost: formatMoney(item.unitCost),
      taxRateBps: item.taxRateBps,
      taxAmount: formatMoney(item.taxAmount),
      lineTotal: formatMoney(item.lineTotal),
    })),
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  });
}

export function toPurchaseReturn(
  row: PurchaseReturnRow | PurchaseReturnWithIdempotencyRow,
): PurchaseReturn {
  return purchaseReturnSchema.parse({
    id: row.id,
    returnNumber: row.returnNumber,
    purchaseOrderId: row.purchaseOrderId,
    supplier: row.supplier,
    branch: row.branch,
    reason: row.reason,
    note: row.note,
    items: row.items.map((item) => ({
      id: item.id,
      purchaseOrderItemId: item.purchaseOrderItemId,
      productId: item.productId,
      name: item.purchaseOrderItem.name,
      sku: item.purchaseOrderItem.sku,
      unit: item.purchaseOrderItem.unit,
      quantity: formatQuantity(item.quantity),
      unitCost: formatMoney(item.unitCost),
    })),
    createdBy: row.createdBy,
    returnedAt: row.returnedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  });
}
