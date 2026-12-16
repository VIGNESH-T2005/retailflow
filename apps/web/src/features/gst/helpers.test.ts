import { describe, expect, it } from 'vitest';
import { currentGstPeriod, formatGstPeriod, hsnLabel, isNegativeAmount } from './helpers';

describe('GST period helpers', () => {
  it('rolls the current GST period at IST month boundaries', () => {
    expect(currentGstPeriod('Asia/Kolkata', new Date('2026-12-31T18:29:59.000Z'))).toBe('2026-12');
    expect(currentGstPeriod('Asia/Kolkata', new Date('2026-12-31T18:30:00.000Z'))).toBe('2027-01');
  });

  it('formats a YYYY-MM period as a readable month', () => {
    expect(formatGstPeriod('2026-12')).toBe('December 2026');
  });
});

describe('GST breakdown helpers', () => {
  it('labels missing historical HSN codes as unclassified', () => {
    expect(hsnLabel('090121')).toBe('090121');
    expect(hsnLabel(null)).toBe('Unclassified');
    expect(hsnLabel('  ')).toBe('Unclassified');
  });

  it('detects negative credit-note adjustments without floating-point drift', () => {
    expect(isNegativeAmount('-18.0000')).toBe(true);
    expect(isNegativeAmount('0.0000')).toBe(false);
    expect(isNegativeAmount('18.0000')).toBe(false);
  });
});
