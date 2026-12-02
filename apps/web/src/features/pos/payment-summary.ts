import {
  type NormalizedPayment,
  PosCalculationError,
  calculatePayments,
  formatMoney,
  type PaymentInput,
} from '@retailflow/contracts';
import Decimal from 'decimal.js';
import type { PaymentDraft } from './use-checkout-draft';

export type PaymentSummary = {
  paid: string;
  remaining: string;
  overpaid: string;
  changeDue: string;
  error: string | null;
  normalized: NormalizedPayment[] | null;
};

export function toPaymentInputs(payments: PaymentDraft[]): PaymentInput[] {
  return payments.map((payment) => ({
    method: payment.method,
    amount: payment.amount,
    ...(payment.method === 'CASH' && payment.tenderedAmount.trim()
      ? { tenderedAmount: payment.tenderedAmount.trim() }
      : {}),
    ...(payment.reference.trim() ? { reference: payment.reference.trim() } : {}),
  }));
}

export function summarizePayments(payments: PaymentDraft[], total: string): PaymentSummary {
  let paid = new Decimal(0);

  for (const payment of payments) {
    try {
      const amount = new Decimal(payment.amount);
      if (amount.isFinite() && amount.isPositive()) {
        paid = paid.plus(amount);
      }
    } catch {
      // Invalid inputs are reported by calculatePayments below.
    }
  }

  let saleTotal: Decimal;
  try {
    saleTotal = new Decimal(total);
  } catch {
    saleTotal = new Decimal(0);
  }

  const normalizedPaid = new Decimal(formatMoney(paid));
  const remaining = Decimal.max(0, saleTotal.minus(normalizedPaid));
  const overpaid = Decimal.max(0, normalizedPaid.minus(saleTotal));
  let error: string | null = null;
  let changeDue = '0.0000';
  let normalized: NormalizedPayment[] | null = null;

  if (payments.length === 0) {
    error = 'Add at least one payment method.';
  } else {
    try {
      const result = calculatePayments(total, toPaymentInputs(payments));
      changeDue = result.changeDue;
      normalized = result.payments;
    } catch (caught) {
      error =
        caught instanceof PosCalculationError
          ? caught.message
          : caught instanceof Error
            ? caught.message
            : 'Payments could not be validated.';
    }
  }

  return {
    paid: formatMoney(normalizedPaid),
    remaining: formatMoney(remaining),
    overpaid: formatMoney(overpaid),
    changeDue,
    error,
    normalized,
  };
}
