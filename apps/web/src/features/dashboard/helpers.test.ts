import { describe, expect, it } from 'vitest';
import { calendarDays, dateKeyInTimeZone, saleItemCount, sumSales } from './helpers';

describe('dateKeyInTimeZone', () => {
  it('rolls to the next trading day at IST midnight', () => {
    expect(dateKeyInTimeZone(new Date('2026-12-02T18:29:59.000Z'), 'Asia/Kolkata')).toBe(
      '2026-12-02',
    );
    expect(dateKeyInTimeZone(new Date('2026-12-02T18:30:00.000Z'), 'Asia/Kolkata')).toBe(
      '2026-12-03',
    );
  });
});

describe('calendarDays', () => {
  it('returns the last seven trading days ending today, oldest first', () => {
    const days = calendarDays(7, 'Asia/Kolkata', new Date('2026-12-03T05:00:00.000Z'));

    expect(days.map((day) => day.key)).toEqual([
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
    expect(days[0]?.label).toBe('Fri');
    expect(days.at(-1)?.label).toBe('Thu');
  });
});

describe('sales totals', () => {
  it('adds sale totals as decimals, not floating point', () => {
    expect(sumSales([{ total: '0.10' }, { total: '0.20' }]).toFixed(2)).toBe('0.30');
  });

  it('returns zero for an empty day', () => {
    expect(sumSales([]).toFixed(2)).toBe('0.00');
  });

  it('counts item quantities across a sale', () => {
    expect(saleItemCount({ items: [{ quantity: '1.5' }, { quantity: '2' }] }).toFixed(3)).toBe(
      '3.500',
    );
  });
});
