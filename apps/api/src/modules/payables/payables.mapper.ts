import {
  formatMoney,
  payableSchema,
  supplierPaymentSchema,
  type Payable,
  type PayableStatus,
  type SupplierPayment,
} from '@retailflow/contracts';
import { toDecimal } from '../../lib/decimal.js';
import type { PayableRow } from './payable.repository.js';
import type {
  SupplierPaymentRow,
  SupplierPaymentWithIdempotencyRow,
} from './supplier-payment.repository.js';

function toDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function wholeDaysBetween(earlier: string, later: string): number {
  const milliseconds =
    Date.parse(`${later}T00:00:00.000Z`) - Date.parse(`${earlier}T00:00:00.000Z`);
  return Math.max(0, Math.round(milliseconds / 86_400_000));
}

export function payableStatus(row: PayableRow, today: string): PayableStatus {
  const balance = toDecimal(row.balanceDue);
  if (balance.lessThanOrEqualTo(0)) {
    return 'PAID';
  }
  if (row.dueDate !== null && row.dueDate < today) {
    return 'OVERDUE';
  }
  if (toDecimal(row.amountPaid).greaterThan(0)) {
    return 'PARTIALLY_PAID';
  }

  return 'OPEN';
}

export function toPayable(row: PayableRow, today: string): Payable {
  const status = payableStatus(row, today);
  const daysOverdue =
    status === 'OVERDUE' && row.dueDate ? wholeDaysBetween(row.dueDate, today) : 0;

  return payableSchema.parse({
    supplierInvoiceId: row.supplierInvoiceId,
    supplierInvoiceNumber: row.supplierInvoiceNumber,
    purchaseOrderId: row.purchaseOrderId,
    supplier: {
      id: row.supplierId,
      name: row.supplierName,
      status: row.supplierStatus,
    },
    currency: row.currency,
    invoiceDate: row.invoiceDate,
    dueDate: row.dueDate,
    total: formatMoney(row.total),
    amountPaid: formatMoney(row.amountPaid),
    balanceDue: formatMoney(row.balanceDue),
    status,
    daysOverdue,
    createdAt: row.createdAt.toISOString(),
  });
}

export function toSupplierPayment(
  row: SupplierPaymentRow | SupplierPaymentWithIdempotencyRow,
): SupplierPayment {
  return supplierPaymentSchema.parse({
    id: row.id,
    paymentNumber: row.paymentNumber,
    supplier: row.supplier,
    currency: row.currency,
    paymentDate: toDateOnly(row.paymentDate),
    method: row.method,
    reference: row.reference,
    notes: row.notes,
    amount: formatMoney(row.amount),
    status: row.voidRecord ? 'VOIDED' : 'RECORDED',
    allocations: row.allocations.map((allocation) => ({
      id: allocation.id,
      supplierInvoiceId: allocation.supplierInvoiceId,
      supplierInvoiceNumber: allocation.supplierInvoice.supplierInvoiceNumber,
      invoiceTotal: formatMoney(allocation.supplierInvoice.total),
      invoiceDueDate: allocation.supplierInvoice.dueDate
        ? toDateOnly(allocation.supplierInvoice.dueDate)
        : null,
      amount: formatMoney(allocation.amount),
    })),
    void: row.voidRecord
      ? {
          reason: row.voidRecord.reason,
          voidedBy: row.voidRecord.voidedBy,
          voidedAt: row.voidRecord.voidedAt.toISOString(),
        }
      : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  });
}
