import { describe, expect, it } from 'vitest';
import {
  buildTransferItems,
  stockTransferBadgeVariant,
  stockTransferStatusLabels,
  stockTransferStatusOptions,
  type TransferLineDraft,
} from './helpers';

function line(patch: Partial<TransferLineDraft>): TransferLineDraft {
  return {
    key: crypto.randomUUID(),
    productId: '',
    productName: '',
    quantity: '1',
    ...patch,
  };
}

describe('stock transfer presentation', () => {
  it('labels every status and keeps the filter order', () => {
    expect(stockTransferStatusOptions).toEqual(['DRAFT', 'DISPATCHED', 'RECEIVED', 'CANCELLED']);
    expect(stockTransferStatusLabels.DRAFT).toBe('Draft');
    expect(stockTransferStatusLabels.DISPATCHED).toBe('In transit');
    expect(stockTransferStatusLabels.RECEIVED).toBe('Received');
    expect(stockTransferStatusLabels.CANCELLED).toBe('Cancelled');
  });

  it('maps statuses to badge variants', () => {
    expect(stockTransferBadgeVariant('DRAFT')).toBe('muted');
    expect(stockTransferBadgeVariant('DISPATCHED')).toBe('warning');
    expect(stockTransferBadgeVariant('RECEIVED')).toBe('success');
    expect(stockTransferBadgeVariant('CANCELLED')).toBe('outline');
  });
});

describe('transfer item builder', () => {
  it('requires at least one product line', () => {
    const result = buildTransferItems([line({})]);

    expect(result.items).toBeNull();
    expect(result.error).toBe('Add at least one product to the transfer.');
  });

  it('ignores untouched empty rows once a product is selected', () => {
    const result = buildTransferItems([
      line({ productId: 'product-1', quantity: '2.5' }),
      line({}),
    ]);

    expect(result.error).toBeNull();
    expect(result.items).toEqual([{ productId: 'product-1', quantity: '2.5' }]);
  });

  it('rejects duplicate products instead of silently merging rows', () => {
    const result = buildTransferItems([
      line({ productId: 'product-1', quantity: '1' }),
      line({ productId: 'product-1', quantity: '2' }),
    ]);

    expect(result.items).toBeNull();
    expect(result.error).toContain('only once');
  });

  it('rejects zero, negative, and over-precise quantities', () => {
    for (const quantity of ['0', '0.000', '-1', '1.2345', '', 'abc']) {
      const result = buildTransferItems([line({ productId: 'product-1', quantity })]);

      expect(result.items, quantity).toBeNull();
      expect(result.error, quantity).toBeDefined();
    }
  });

  it('accepts positive quantities with up to three decimals and trims input', () => {
    const result = buildTransferItems([
      line({ productId: 'product-1', quantity: ' 1.25 ' }),
      line({ productId: 'product-2', quantity: '3' }),
      line({ productId: 'product-3', quantity: '0.001' }),
    ]);

    expect(result.error).toBeNull();
    expect(result.items).toEqual([
      { productId: 'product-1', quantity: '1.25' },
      { productId: 'product-2', quantity: '3' },
      { productId: 'product-3', quantity: '0.001' },
    ]);
  });
});
