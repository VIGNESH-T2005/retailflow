import { Decimal } from 'decimal.js';

export const MONEY_SCALE = 4;
export const QUANTITY_SCALE = 3;

type DecimalLike = string | number | { toString(): string };

export function toDecimal(value: DecimalLike): Decimal {
  return new Decimal(value.toString());
}

export function formatMoney(value: DecimalLike): string {
  return toDecimal(value).toFixed(MONEY_SCALE);
}

export function formatQuantity(value: DecimalLike): string {
  return toDecimal(value).toFixed(QUANTITY_SCALE);
}

export function normalizeNameKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}
