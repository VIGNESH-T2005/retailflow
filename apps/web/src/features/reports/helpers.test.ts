import { describe, expect, it } from 'vitest';
import {
  formatBusinessDate,
  gstSchemeLabel,
  sumTax,
  sumTenderNet,
  todayKey,
  varianceState,
} from './helpers';

describe('todayKey', () => {
  it('rolls to the next trading day at IST midnight', () => {
    expect(todayKey('Asia/Kolkata', new Date('2026-12-02T18:29:59.000Z'))).toBe('2026-12-02');
    expect(todayKey('Asia/Kolkata', new Date('2026-12-02T18:30:00.000Z'))).toBe('2026-12-03');
  });
});

describe('formatBusinessDate', () => {
  it('formats a date-only key without shifting the trading day', () => {
    expect(formatBusinessDate('2026-12-10')).toBe('Thu, 10 Dec, 2026');
  });
});

describe('report labels', () => {
  it('labels the GST scheme split', () => {
    expect(gstSchemeLabel('INTRA_STATE')).toBe('CGST + SGST');
    expect(gstSchemeLabel('INTER_STATE')).toBe('IGST');
  });

  it('classifies cash variance against expected cash', () => {
    expect(varianceState('12.50')).toBe('over');
    expect(varianceState('-3')).toBe('short');
    expect(varianceState('0.0000')).toBe('balanced');
  });
});

describe('report totals', () => {
  it('adds net tax and tender amounts as decimals', () => {
    expect(sumTax([{ taxAmount: '0.10' }, { taxAmount: '0.20' }]).toFixed(2)).toBe('0.30');
    expect(sumTenderNet([{ net: '118.0000' }, { net: '-52.5000' }]).toFixed(2)).toBe('65.50');
  });

  it('returns zero for an empty report', () => {
    expect(sumTax([]).isZero()).toBe(true);
    expect(sumTenderNet([]).isZero()).toBe(true);
  });
});
