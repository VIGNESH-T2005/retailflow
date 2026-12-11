import type { GstScheme, PaymentMethod } from '@retailflow/contracts';
import Decimal from 'decimal.js';
import { dateKeyInTimeZone } from '@/features/dashboard/helpers';

/** Today's business date key in the organization's time zone. */
export function todayKey(timeZone: string, now: Date = new Date()): string {
  return dateKeyInTimeZone(now, timeZone);
}

/**
 * A readable label for a date-only business key. Parsing in UTC keeps the
 * label on the same trading day regardless of the viewer's local time zone.
 */
export function formatBusinessDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));

  if (Number.isNaN(date.getTime())) {
    return key;
  }

  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function gstSchemeLabel(scheme: GstScheme): string {
  return scheme === 'INTER_STATE' ? 'IGST' : 'CGST + SGST';
}

export const tenderLabels: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  STORE_CREDIT: 'Store credit',
};

export type VarianceState = 'over' | 'short' | 'balanced';

/** Counted cash above expected is an overage; below is a shortfall. */
export function varianceState(value: string | number): VarianceState {
  const variance = new Decimal(value);

  if (variance.greaterThan(0)) {
    return 'over';
  }

  if (variance.lessThan(0)) {
    return 'short';
  }

  return 'balanced';
}

export function sumTax(rows: Array<{ taxAmount: string }>): Decimal {
  return rows.reduce((total, row) => total.plus(row.taxAmount), new Decimal(0));
}

export function sumTenderNet(rows: Array<{ net: string }>): Decimal {
  return rows.reduce((total, row) => total.plus(row.net), new Decimal(0));
}
