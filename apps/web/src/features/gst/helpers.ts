import Decimal from 'decimal.js';
import { dateKeyInTimeZone } from '@/features/dashboard/helpers';

/** The current monthly GST period (`YYYY-MM`) in the organization's time zone. */
export function currentGstPeriod(timeZone: string, now: Date = new Date()): string {
  return dateKeyInTimeZone(now, timeZone).slice(0, 7);
}

/** A readable month label for a `YYYY-MM` GST period. */
export function formatGstPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, 1));

  if (Number.isNaN(date.getTime())) {
    return period;
  }

  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** HSN codes are optional on historical sales, which fall into an unclassified bucket. */
export function hsnLabel(hsnCode: string | null | undefined): string {
  const trimmed = hsnCode?.trim();
  return trimmed ? trimmed : 'Unclassified';
}

export function isNegativeAmount(value: string | number): boolean {
  return new Decimal(value).isNegative();
}
