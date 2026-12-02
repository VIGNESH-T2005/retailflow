import { Decimal } from 'decimal.js';
import type { TaxCategory } from './catalog.js';
import type { PaymentMethod } from './sales.js';

export const MONEY_SCALE = 4;
export const QUANTITY_SCALE = 3;

export type TaxSettingSnapshot = {
  standardRateBps: number;
  reducedRateBps: number;
  pricesIncludeTax: boolean;
};

export type CalculationLineInput = {
  unitPrice: string;
  quantity: string;
  discount: string;
  taxCategory: TaxCategory;
};

export type CalculatedLine = {
  quantity: string;
  unitPrice: string;
  grossAmount: string;
  discountAmount: string;
  netAmount: string;
  taxCategory: TaxCategory;
  taxRateBps: number;
  taxAmount: string;
  lineTotal: string;
};

export type CalculatedSale = {
  lines: CalculatedLine[];
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
};

export type PaymentInput = {
  method: PaymentMethod;
  amount: string;
  tenderedAmount?: string | undefined;
  reference?: string | undefined;
};

export type NormalizedPayment = {
  method: PaymentMethod;
  amount: string;
  tenderedAmount: string | null;
  changeAmount: string | null;
  reference: string | null;
};

export type CalculatedPayments = {
  payments: NormalizedPayment[];
  amountPaid: string;
  changeDue: string;
};

export type PosCalculationErrorCode =
  | 'INVALID_QUANTITY'
  | 'INVALID_UNIT_PRICE'
  | 'INVALID_DISCOUNT'
  | 'DISCOUNT_EXCEEDS_LINE'
  | 'INVALID_PAYMENT_AMOUNT'
  | 'INVALID_CASH_TENDER'
  | 'INVALID_PAYMENT_TENDER'
  | 'PAYMENT_TOTAL_MISMATCH';

/**
 * A deterministic, shared calculation failure. The API maps it to a validation
 * error; the web client can use it to block checkout before sending a request.
 */
export class PosCalculationError extends Error {
  readonly code: PosCalculationErrorCode;
  readonly field: string | undefined;

  constructor(code: PosCalculationErrorCode, message: string, field?: string) {
    super(message);
    this.name = 'PosCalculationError';
    this.code = code;
    this.field = field;
  }
}

export function roundMoney(value: Decimal.Value): Decimal {
  return new Decimal(value).toDecimalPlaces(MONEY_SCALE, Decimal.ROUND_HALF_UP);
}

export function roundQuantity(value: Decimal.Value): Decimal {
  return new Decimal(value).toDecimalPlaces(QUANTITY_SCALE, Decimal.ROUND_HALF_UP);
}

export function formatMoney(value: Decimal.Value): string {
  return roundMoney(value).toFixed(MONEY_SCALE);
}

export function formatQuantity(value: Decimal.Value): string {
  return roundQuantity(value).toFixed(QUANTITY_SCALE);
}

export function taxRateForCategory(settings: TaxSettingSnapshot, taxCategory: TaxCategory): number {
  switch (taxCategory) {
    case 'STANDARD':
      return settings.standardRateBps;
    case 'REDUCED':
      return settings.reducedRateBps;
    case 'ZERO':
    case 'EXEMPT':
      return 0;
  }
}

function parseNonNegative(value: string, field: string, label: string): Decimal {
  let parsed: Decimal;

  try {
    parsed = new Decimal(value);
  } catch {
    throw new PosCalculationError('INVALID_DISCOUNT', `${label} is not a valid number.`, field);
  }

  if (!parsed.isFinite() || parsed.isNegative()) {
    throw new PosCalculationError('INVALID_DISCOUNT', `${label} must not be negative.`, field);
  }

  return parsed;
}

export function calculateLine(
  settings: TaxSettingSnapshot,
  input: CalculationLineInput,
  index = 0,
): CalculatedLine {
  let quantity: Decimal;
  let unitPrice: Decimal;

  try {
    quantity = new Decimal(input.quantity);
    unitPrice = new Decimal(input.unitPrice);
  } catch {
    throw new PosCalculationError(
      'INVALID_QUANTITY',
      'Quantity and unit price must be valid numbers.',
      `items[${index}].quantity`,
    );
  }

  if (!quantity.isFinite() || quantity.isNegative() || quantity.isZero()) {
    throw new PosCalculationError(
      'INVALID_QUANTITY',
      'Quantity must be greater than zero.',
      `items[${index}].quantity`,
    );
  }

  if (quantity.decimalPlaces() > QUANTITY_SCALE) {
    throw new PosCalculationError(
      'INVALID_QUANTITY',
      `Quantity supports at most ${QUANTITY_SCALE} decimal places.`,
      `items[${index}].quantity`,
    );
  }

  if (!unitPrice.isFinite() || unitPrice.isNegative()) {
    throw new PosCalculationError(
      'INVALID_UNIT_PRICE',
      'Unit price must not be negative.',
      `items[${index}].unitPrice`,
    );
  }

  if (unitPrice.decimalPlaces() > MONEY_SCALE) {
    throw new PosCalculationError(
      'INVALID_UNIT_PRICE',
      `Unit price supports at most ${MONEY_SCALE} decimal places.`,
      `items[${index}].unitPrice`,
    );
  }

  const grossAmount = roundMoney(unitPrice.times(quantity));
  const discount = parseNonNegative(input.discount, `items[${index}].discount`, 'Discount');

  if (discount.decimalPlaces() > MONEY_SCALE) {
    throw new PosCalculationError(
      'INVALID_DISCOUNT',
      `Discount supports at most ${MONEY_SCALE} decimal places.`,
      `items[${index}].discount`,
    );
  }

  if (discount.greaterThan(grossAmount)) {
    throw new PosCalculationError(
      'DISCOUNT_EXCEEDS_LINE',
      'A line discount cannot exceed the line amount.',
      `items[${index}].discount`,
    );
  }

  const discounted = grossAmount.minus(discount);
  const taxRateBps = taxRateForCategory(settings, input.taxCategory);
  const rate = new Decimal(taxRateBps).dividedBy(10_000);
  let netAmount: Decimal;
  let taxAmount: Decimal;
  let lineTotal: Decimal;

  if (settings.pricesIncludeTax) {
    taxAmount = roundMoney(discounted.times(taxRateBps).dividedBy(10_000 + taxRateBps));
    netAmount = discounted.minus(taxAmount);
    lineTotal = discounted;
  } else {
    taxAmount = roundMoney(discounted.times(rate));
    netAmount = discounted;
    lineTotal = netAmount.plus(taxAmount);
  }

  return {
    quantity: formatQuantity(quantity),
    unitPrice: formatMoney(unitPrice),
    grossAmount: formatMoney(grossAmount),
    discountAmount: formatMoney(discount),
    netAmount: formatMoney(netAmount),
    taxCategory: input.taxCategory,
    taxRateBps,
    taxAmount: formatMoney(taxAmount),
    lineTotal: formatMoney(lineTotal),
  };
}

export function calculateSale(
  settings: TaxSettingSnapshot,
  items: CalculationLineInput[],
): CalculatedSale {
  const lines = items.map((item, index) => calculateLine(settings, item, index));

  const subtotal = lines.reduce((sum, line) => sum.plus(line.netAmount), new Decimal(0));
  const discountTotal = lines.reduce((sum, line) => sum.plus(line.discountAmount), new Decimal(0));
  const taxTotal = lines.reduce((sum, line) => sum.plus(line.taxAmount), new Decimal(0));
  const total = lines.reduce((sum, line) => sum.plus(line.lineTotal), new Decimal(0));

  if (!total.equals(subtotal.plus(taxTotal))) {
    throw new Error('Calculated sale total does not equal subtotal plus tax.');
  }

  return {
    lines,
    subtotal: formatMoney(subtotal),
    discountTotal: formatMoney(discountTotal),
    taxTotal: formatMoney(taxTotal),
    total: formatMoney(total),
  };
}

export function calculatePayments(total: string, payments: PaymentInput[]): CalculatedPayments {
  const saleTotal = roundMoney(total);
  let amountPaid = new Decimal(0);
  let changeDue = new Decimal(0);
  const normalized: NormalizedPayment[] = [];

  for (const [index, payment] of payments.entries()) {
    let amount: Decimal;

    try {
      amount = roundMoney(payment.amount);
    } catch {
      throw new PosCalculationError(
        'INVALID_PAYMENT_AMOUNT',
        'Payment amount must be a valid number.',
        `payments[${index}].amount`,
      );
    }

    if (!amount.isFinite() || amount.isNegative() || amount.isZero()) {
      throw new PosCalculationError(
        'INVALID_PAYMENT_AMOUNT',
        'Payment amount must be greater than zero.',
        `payments[${index}].amount`,
      );
    }

    let tenderedAmount: Decimal | null = null;
    let changeAmount: Decimal | null = null;

    if (payment.method === 'CASH') {
      try {
        tenderedAmount = roundMoney(payment.tenderedAmount ?? payment.amount);
      } catch {
        throw new PosCalculationError(
          'INVALID_CASH_TENDER',
          'Cash tendered must be a valid number.',
          `payments[${index}].tenderedAmount`,
        );
      }

      if (tenderedAmount.lessThan(amount)) {
        throw new PosCalculationError(
          'INVALID_CASH_TENDER',
          'Cash tendered cannot be less than the cash payment amount.',
          `payments[${index}].tenderedAmount`,
        );
      }

      changeAmount = tenderedAmount.minus(amount);
    } else if (payment.tenderedAmount !== undefined) {
      throw new PosCalculationError(
        'INVALID_PAYMENT_TENDER',
        'Only cash payments may include a tendered amount.',
        `payments[${index}].tenderedAmount`,
      );
    }

    amountPaid = amountPaid.plus(amount);
    if (changeAmount) {
      changeDue = changeDue.plus(changeAmount);
    }

    normalized.push({
      method: payment.method,
      amount: formatMoney(amount),
      tenderedAmount: tenderedAmount ? formatMoney(tenderedAmount) : null,
      changeAmount: changeAmount ? formatMoney(changeAmount) : null,
      reference: payment.reference?.trim() || null,
    });
  }

  if (!amountPaid.equals(saleTotal)) {
    throw new PosCalculationError(
      'PAYMENT_TOTAL_MISMATCH',
      `Captured payments must equal the sale total of ${formatMoney(saleTotal)}.`,
      'payments',
    );
  }

  return {
    payments: normalized,
    amountPaid: formatMoney(amountPaid),
    changeDue: formatMoney(changeDue),
  };
}
