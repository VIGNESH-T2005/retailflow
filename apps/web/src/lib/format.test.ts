import { describe, expect, it } from 'vitest';
import {
  formatClock,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatLatency,
  formatNumber,
  formatQuantity,
  formatTaxRate,
  formatTime,
  formatUnit,
  formatUptime,
} from './format';

describe('formatCurrency', () => {
  it('renders INR with the rupee symbol and two decimals', () => {
    expect(formatCurrency('112.50', 'INR')).toBe('₹112.50');
  });

  it('uses Indian digit grouping', () => {
    expect(formatCurrency(12_345_678.9, 'INR')).toBe('₹1,23,45,678.90');
  });

  it('keeps the currency of a historical invoice', () => {
    expect(formatCurrency('112.50', 'USD')).toBe('$112.50');
  });

  it('falls back to a plain string for an unsupported currency', () => {
    expect(formatCurrency(10, 'NOT_A_CURRENCY')).toBe('NOT_A_CURRENCY 10');
  });
});

describe('date and time formatting', () => {
  it('renders DD/MM/YYYY in the business time zone', () => {
    expect(formatDate('2026-12-02T18:30:00.000Z', 'Asia/Kolkata')).toBe('03/12/2026');
  });

  it('uses a 24-hour clock', () => {
    expect(formatTime('2026-12-02T18:30:00.000Z', 'Asia/Kolkata')).toBe('00:00');
    expect(formatClock(new Date('2026-12-03T04:05:06.000Z'), 'Asia/Kolkata')).toBe('09:35:06');
  });

  it('combines date and time for receipts', () => {
    expect(formatDateTime('2026-12-02T18:30:00.000Z', 'Asia/Kolkata')).toBe('03/12/2026, 00:00');
  });

  it('returns the raw value when a date cannot be parsed', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });
});

describe('quantity and rate formatting', () => {
  it('formats quantities with at most three decimals', () => {
    expect(formatQuantity('1.500')).toBe('1.5');
    expect(formatQuantity(2)).toBe('2');
  });

  it('maps inventory units to shop-friendly labels', () => {
    expect(formatUnit('EACH')).toBe('pcs');
    expect(formatUnit('KG')).toBe('kg');
    expect(formatUnit('DOZEN')).toBe('dozen');
  });

  it('formats GST basis points as percentages', () => {
    expect(formatTaxRate(500)).toBe('5%');
    expect(formatTaxRate(250)).toBe('2.50%');
  });

  it('groups plain numbers with Indian separators', () => {
    expect(formatNumber(1234567)).toBe('12,34,567');
  });
});

describe('operational formatting', () => {
  it('compacts large currency amounts', () => {
    expect(formatCompactCurrency(250_000, 'INR')).toMatch(/₹2\.5L/);
  });

  it('renders latency in ms and seconds', () => {
    expect(formatLatency(250)).toBe('250 ms');
    expect(formatLatency(1_500)).toBe('1.50 s');
  });

  it('renders uptime from the largest unit down', () => {
    expect(formatUptime(90_061)).toBe('1d 1h');
    expect(formatUptime(3_661)).toBe('1h 1m');
    expect(formatUptime(125)).toBe('2m 5s');
    expect(formatUptime(9)).toBe('9s');
  });
});
