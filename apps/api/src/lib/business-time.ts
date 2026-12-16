const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>();

function dateKeyFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = dateKeyFormatters.get(timeZone);

  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dateKeyFormatters.set(timeZone, formatter);
  }

  return formatter;
}

/**
 * The calendar date (`YYYY-MM-DD`) of an instant in a business time zone.
 * This is the unit every report groups by, so a sale at 23:59 IST stays on
 * the Indian trading day even though it is still the previous UTC day.
 */
export function businessDateKey(instant: Date, timeZone: string): string {
  const parts = dateKeyFormatter(timeZone).formatToParts(instant);
  const lookup = new Map(parts.map((part) => [part.type, part.value]));

  return `${lookup.get('year')}-${lookup.get('month')}-${lookup.get('day')}`;
}

/**
 * The offset of `timeZone` from UTC at an instant, in milliseconds.
 * Positive values are east of UTC (Asia/Kolkata returns +05:30).
 */
function zoneOffsetMilliseconds(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const lookup = new Map(parts.map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(
    Number(lookup.get('year')),
    Number(lookup.get('month')) - 1,
    Number(lookup.get('day')),
    Number(lookup.get('hour')),
    Number(lookup.get('minute')),
    Number(lookup.get('second')),
  );

  return asUtc - instant.getTime();
}

/** Add calendar days to a business date key without time-zone arithmetic. */
export function addBusinessDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));

  return date.toISOString().slice(0, 10);
}

/**
 * The UTC instant at which a business date starts in `timeZone`.
 * The offset is resolved twice so zones with daylight-saving transitions
 * still resolve the local midnight rather than the UTC guess.
 */
export function businessDayStart(dateKey: string, timeZone: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  const utcMidnight = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  const firstOffset = zoneOffsetMilliseconds(new Date(utcMidnight), timeZone);
  let start = utcMidnight - firstOffset;
  const secondOffset = zoneOffsetMilliseconds(new Date(start), timeZone);

  if (secondOffset !== firstOffset) {
    start = utcMidnight - secondOffset;
  }

  return new Date(start);
}

export interface BusinessDayRange {
  start: Date;
  end: Date;
}

/**
 * The half-open UTC range `[start, end)` covering one business date.
 * The end is the start of the next business date, so the range stays
 * correct across daylight-saving transitions.
 */
export function businessDayRange(dateKey: string, timeZone: string): BusinessDayRange {
  return {
    start: businessDayStart(dateKey, timeZone),
    end: businessDayStart(addBusinessDays(dateKey, 1), timeZone),
  };
}

export function todayBusinessDate(timeZone: string, now: Date = new Date()): string {
  return businessDateKey(now, timeZone);
}

export interface BusinessMonthRange extends BusinessDayRange {
  period: string;
  periodStart: string;
  periodEnd: string;
}

/**
 * The half-open UTC range covering a calendar month (`YYYY-MM`) in `timeZone`,
 * together with the inclusive business date keys for that month.
 */
export function businessMonthRange(period: string, timeZone: string): BusinessMonthRange {
  const [year, month] = period.split('-').map(Number);
  if (!year || !month) {
    throw new Error(`Invalid GST period "${period}".`);
  }

  const periodStart = `${period}-01`;
  const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const periodEnd = `${period}-${String(lastDay).padStart(2, '0')}`;

  return {
    period,
    periodStart,
    periodEnd,
    start: businessDayStart(periodStart, timeZone),
    end: businessDayStart(nextMonth, timeZone),
  };
}
