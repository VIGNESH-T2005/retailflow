import { Decimal } from 'decimal.js';
import type { PaymentMethod } from './sales.js';

export const RETURN_MONEY_SCALE = 4;

export type ReturnLineSnapshot = {
  quantity: string;
  grossAmount: string;
  discountAmount: string;
  netAmount: string;
  taxAmount: string;
  lineTotal: string;
};

export type ReturnLineAmounts = {
  grossAmount: string;
  discountAmount: string;
  netAmount: string;
  taxAmount: string;
  lineTotal: string;
};

export type RefundablePayment = {
  id: string;
  method: PaymentMethod;
  amount: string;
  refundedAmount: string;
};

export type RefundAllocation = {
  originalPaymentId: string;
  method: PaymentMethod;
  amount: string;
};

function decimal(value: string): Decimal {
  return new Decimal(value);
}

function money(value: Decimal): string {
  return value
    .toDecimalPlaces(RETURN_MONEY_SCALE, Decimal.ROUND_HALF_UP)
    .toFixed(RETURN_MONEY_SCALE);
}

function proportional(original: string, returnQuantity: Decimal, soldQuantity: Decimal): Decimal {
  return decimal(original)
    .times(returnQuantity)
    .dividedBy(soldQuantity)
    .toDecimalPlaces(RETURN_MONEY_SCALE, Decimal.ROUND_HALF_UP);
}

/**
 * Splits one sale line into the amounts refunded by a return. Partial returns
 * use the original snapshot proportionally; returning the remaining quantity
 * returns the exact remainder so cumulative refunds always equal the sale line.
 */
export function calculateReturnLineAmounts(input: {
  soldQuantity: string;
  returnQuantity: string;
  alreadyReturnedQuantity: string;
  line: ReturnLineSnapshot;
  alreadyRefunded: ReturnLineAmounts;
}): ReturnLineAmounts {
  const soldQuantity = decimal(input.soldQuantity);
  const alreadyReturnedQuantity = decimal(input.alreadyReturnedQuantity);
  const returnQuantity = decimal(input.returnQuantity);

  if (returnQuantity.lessThanOrEqualTo(0)) {
    throw new RangeError('Return quantity must be greater than zero.');
  }

  if (alreadyReturnedQuantity.plus(returnQuantity).greaterThan(soldQuantity)) {
    throw new RangeError('The return exceeds the remaining returnable quantity.');
  }

  const isFinalQuantity = returnQuantity.equals(soldQuantity.minus(alreadyReturnedQuantity));
  const remainingTotal = Decimal.max(
    0,
    decimal(input.line.lineTotal).minus(input.alreadyRefunded.lineTotal),
  );
  const remainingTax = Decimal.max(
    0,
    decimal(input.line.taxAmount).minus(input.alreadyRefunded.taxAmount),
  );
  const remainingDiscount = Decimal.max(
    0,
    decimal(input.line.discountAmount).minus(input.alreadyRefunded.discountAmount),
  );

  const lineTotal = isFinalQuantity
    ? remainingTotal
    : Decimal.min(proportional(input.line.lineTotal, returnQuantity, soldQuantity), remainingTotal);
  const taxAmount = Decimal.min(
    isFinalQuantity
      ? remainingTax
      : proportional(input.line.taxAmount, returnQuantity, soldQuantity),
    lineTotal,
  );
  const netAmount = lineTotal.minus(taxAmount);
  const discountAmount = Decimal.min(
    isFinalQuantity
      ? remainingDiscount
      : proportional(input.line.discountAmount, returnQuantity, soldQuantity),
    remainingDiscount,
  );
  const grossAmount = netAmount.plus(discountAmount);

  return {
    grossAmount: money(grossAmount),
    discountAmount: money(discountAmount),
    netAmount: money(netAmount),
    taxAmount: money(taxAmount),
    lineTotal: money(lineTotal),
  };
}

export function calculateReturnTotals(items: ReturnLineAmounts[]): {
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
} {
  const totals = items.reduce(
    (accumulator, item) => ({
      subtotal: accumulator.subtotal.plus(decimal(item.netAmount)),
      discountTotal: accumulator.discountTotal.plus(decimal(item.discountAmount)),
      taxTotal: accumulator.taxTotal.plus(decimal(item.taxAmount)),
      total: accumulator.total.plus(decimal(item.lineTotal)),
    }),
    {
      subtotal: new Decimal(0),
      discountTotal: new Decimal(0),
      taxTotal: new Decimal(0),
      total: new Decimal(0),
    },
  );

  return {
    subtotal: money(totals.subtotal),
    discountTotal: money(totals.discountTotal),
    taxTotal: money(totals.taxTotal),
    total: money(totals.total),
  };
}

/**
 * Allocates a refund across the original captured tenders in payment order.
 * Each tender can only refund its unrefunded balance, so split-payment refunds
 * always reconcile to the original payments.
 */
export function allocateRefundToPayments(
  refundTotal: string,
  payments: RefundablePayment[],
): RefundAllocation[] {
  let remaining = decimal(refundTotal);

  if (remaining.lessThanOrEqualTo(0)) {
    throw new RangeError('Refund total must be greater than zero.');
  }

  const allocations: RefundAllocation[] = [];

  for (const payment of payments) {
    if (remaining.isZero()) {
      break;
    }

    const available = Decimal.max(0, decimal(payment.amount).minus(payment.refundedAmount));
    if (available.isZero()) {
      continue;
    }

    const amount = Decimal.min(remaining, available);
    allocations.push({
      originalPaymentId: payment.id,
      method: payment.method,
      amount: money(amount),
    });
    remaining = remaining.minus(amount);
  }

  if (!remaining.isZero()) {
    throw new RangeError('The refund exceeds the refundable balance of the original payments.');
  }

  return allocations;
}
