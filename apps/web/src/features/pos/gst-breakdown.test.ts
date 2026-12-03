import { describe, expect, it } from 'vitest';
import { taxBreakdown } from './gst-breakdown';

describe('taxBreakdown', () => {
  it('splits intra-state tax into CGST and SGST at half the rate', () => {
    expect(taxBreakdown([{ taxRateBps: 500, taxAmount: '0.90' }], 'INTRA_STATE')).toEqual([
      { label: 'CGST @ 2.50%', amount: '0.4500' },
      { label: 'SGST @ 2.50%', amount: '0.4500' },
    ]);
  });

  it('assigns the rounding remainder to SGST so both halves add back', () => {
    expect(taxBreakdown([{ taxRateBps: 1800, taxAmount: '1.01' }], 'INTRA_STATE')).toEqual([
      { label: 'CGST @ 9%', amount: '0.5100' },
      { label: 'SGST @ 9%', amount: '0.5000' },
    ]);
  });

  it('uses one IGST line for inter-state supplies', () => {
    expect(taxBreakdown([{ taxRateBps: 1800, taxAmount: '18.00' }], 'INTER_STATE')).toEqual([
      { label: 'IGST @ 18%', amount: '18.0000' },
    ]);
  });

  it('keeps a generic GST label for legacy invoices without a scheme', () => {
    expect(taxBreakdown([{ taxRateBps: 500, taxAmount: '0.90' }], undefined)).toEqual([
      { label: 'GST @ 5%', amount: '0.9000' },
    ]);
  });

  it('labels zero-rated lines without splitting them', () => {
    expect(taxBreakdown([{ taxRateBps: 0, taxAmount: '0.00' }], 'INTRA_STATE')).toEqual([
      { label: 'GST @ 0%', amount: '0.0000' },
    ]);
  });

  it('groups lines by rate and sorts the buckets ascending', () => {
    expect(
      taxBreakdown(
        [
          { taxRateBps: 1800, taxAmount: '9.00' },
          { taxRateBps: 500, taxAmount: '0.50' },
          { taxRateBps: 1800, taxAmount: '9.00' },
        ],
        'INTRA_STATE',
      ),
    ).toEqual([
      { label: 'CGST @ 2.50%', amount: '0.2500' },
      { label: 'SGST @ 2.50%', amount: '0.2500' },
      { label: 'CGST @ 9%', amount: '9.0000' },
      { label: 'SGST @ 9%', amount: '9.0000' },
    ]);
  });

  it('returns no entries for an invoice without items', () => {
    expect(taxBreakdown([], 'INTRA_STATE')).toEqual([]);
  });
});
