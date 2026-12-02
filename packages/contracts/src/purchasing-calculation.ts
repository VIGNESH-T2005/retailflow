import { Decimal } from 'decimal.js';
import type { TaxCategory } from './catalog.js';
import {
  formatMoney,
  formatQuantity,
  roundMoney,
  taxRateForCategory,
  type TaxSettingSnapshot,
} from './pos-calculation.js';

export type PurchaseCalculationErrorCode = 'INVALID_PURCHASE_QUANTITY' | 'INVALID_UNIT_COST';

/**
 * A deterministic purchase calculation failure. Purchase orders and supplier
 * invoices use the same decimal rules as sales so every monetary value can be
 * validated on the client and recomputed on the server.
 */
export class PurchaseCalculationError extends Error {
  readonly code: PurchaseCalculationErrorCode;
  readonly field: string | undefined;

  constructor(code: PurchaseCalculationErrorCode, message: string, field?: string) {
    super(message);
    this.name = 'PurchaseCalculationError';
    this.code = code;
    this.field = field;
  }
}

export type PurchaseLineInput = {
  unitCost: string;
  quantity: string;
  taxCategory: TaxCategory;
};

export type CalculatedPurchaseLine = {
  quantity: string;
  unitCost: string;
  grossAmount: string;
  taxCategory: TaxCategory;
  taxRateBps: number;
  taxAmount: string;
  lineTotal: string;
};

export type CalculatedPurchase = {
  lines: CalculatedPurchaseLine[];
  subtotal: string;
  taxTotal: string;
  total: string;
};

export function calculatePurchase(
  settings: TaxSettingSnapshot,
  items: PurchaseLineInput[],
): CalculatedPurchase {
  const lines = items.map((item, index): CalculatedPurchaseLine => {
    let quantity: Decimal;
    let unitCost: Decimal;

    try {
      quantity = new Decimal(item.quantity);
      unitCost = new Decimal(item.unitCost);
    } catch {
      throw new PurchaseCalculationError(
        'INVALID_PURCHASE_QUANTITY',
        'Quantity and unit cost must be valid numbers.',
        `items[${index}].quantity`,
      );
    }

    if (!quantity.isFinite() || quantity.isNegative() || quantity.isZero()) {
      throw new PurchaseCalculationError(
        'INVALID_PURCHASE_QUANTITY',
        'Quantity must be greater than zero.',
        `items[${index}].quantity`,
      );
    }

    if (quantity.decimalPlaces() > 3) {
      throw new PurchaseCalculationError(
        'INVALID_PURCHASE_QUANTITY',
        'Quantity supports at most 3 decimal places.',
        `items[${index}].quantity`,
      );
    }

    if (!unitCost.isFinite() || unitCost.isNegative()) {
      throw new PurchaseCalculationError(
        'INVALID_UNIT_COST',
        'Unit cost must not be negative.',
        `items[${index}].unitCost`,
      );
    }

    if (unitCost.decimalPlaces() > 4) {
      throw new PurchaseCalculationError(
        'INVALID_UNIT_COST',
        'Unit cost supports at most 4 decimal places.',
        `items[${index}].unitCost`,
      );
    }

    const grossAmount = roundMoney(unitCost.times(quantity));
    const taxRateBps = taxRateForCategory(settings, item.taxCategory);
    const taxAmount = roundMoney(grossAmount.times(taxRateBps).dividedBy(10_000));

    return {
      quantity: formatQuantity(quantity),
      unitCost: formatMoney(unitCost),
      grossAmount: formatMoney(grossAmount),
      taxCategory: item.taxCategory,
      taxRateBps,
      taxAmount: formatMoney(taxAmount),
      lineTotal: formatMoney(grossAmount.plus(taxAmount)),
    };
  });

  const subtotal = lines.reduce((sum, line) => sum.plus(line.grossAmount), new Decimal(0));
  const taxTotal = lines.reduce((sum, line) => sum.plus(line.taxAmount), new Decimal(0));
  const total = lines.reduce((sum, line) => sum.plus(line.lineTotal), new Decimal(0));

  if (!total.equals(subtotal.plus(taxTotal))) {
    throw new Error('Calculated purchase total does not equal subtotal plus tax.');
  }

  return {
    lines,
    subtotal: formatMoney(subtotal),
    taxTotal: formatMoney(taxTotal),
    total: formatMoney(total),
  };
}
