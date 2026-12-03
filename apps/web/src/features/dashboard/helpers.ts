import Decimal from 'decimal.js';

/**
 * A stable YYYY-MM-DD key for an instant in a business time zone. Using the
 * organization time zone keeps "today" aligned with the store's trading day.
 */
export function dateKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const lookup = new Map(parts.map((part) => [part.type, part.value]));

  return `${lookup.get('year')}-${lookup.get('month')}-${lookup.get('day')}`;
}

/**
 * The last `count` calendar days ending today in `timeZone`, oldest first.
 * Keys are generated in UTC so labels never shift across a DST boundary.
 */
export function calendarDays(
  count: number,
  timeZone: string,
  now: Date = new Date(),
): Array<{ key: string; label: string }> {
  const todayKey = dateKeyInTimeZone(now, timeZone);
  const [year, month, day] = todayKey.split('-').map(Number);
  const anchor = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1);

  return Array.from({ length: count }, (_, index) => {
    const date = new Date(anchor - (count - 1 - index) * 86_400_000);
    const key = date.toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat('en-IN', {
      weekday: 'short',
      timeZone: 'UTC',
    }).format(date);

    return { key, label };
  });
}

export function sumSales(sales: Array<{ total: string | number }>): Decimal {
  return sales.reduce((total, sale) => total.plus(sale.total), new Decimal(0));
}

export function saleItemCount(sale: { items: Array<{ quantity: string | number }> }): Decimal {
  return sale.items.reduce((total, item) => total.plus(item.quantity), new Decimal(0));
}
