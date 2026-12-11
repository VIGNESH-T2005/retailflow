import { describe, expect, it } from 'vitest';
import {
  buildCountedItems,
  buildStockCountProductIds,
  formatVariance,
  stockCountBadgeVariant,
  stockCountStatusLabels,
  stockCountStatusOptions,
  type CountProductLineDraft,
} from './helpers';

function productLine(patch: Partial<CountProductLineDraft>): CountProductLineDraft {
  return {
    key: crypto.randomUUID(),
    productId: '',
    productName: '',
    ...patch,
  };
}

describe('stock count presentation', () => {
  it('labels every status and keeps the filter order', () => {
    expect(stockCountStatusOptions).toEqual(['DRAFT', 'POSTED', 'CANCELLED']);
    expect(stockCountStatusLabels.DRAFT).toBe('Draft');
    expect(stockCountStatusLabels.POSTED).toBe('Posted');
    expect(stockCountStatusLabels.CANCELLED).toBe('Cancelled');
  });

  it('maps statuses to badge variants', () => {
    expect(stockCountBadgeVariant('DRAFT')).toBe('muted');
    expect(stockCountBadgeVariant('POSTED')).toBe('success');
    expect(stockCountBadgeVariant('CANCELLED')).toBe('outline');
  });
});

describe('stock count product selection', () => {
  it('requires at least one product', () => {
    const result = buildStockCountProductIds([productLine({})]);

    expect(result.productIds).toBeNull();
    expect(result.error).toBe('Add at least one product to the stock count.');
  });

  it('keeps the selected product order', () => {
    const result = buildStockCountProductIds([
      productLine({ productId: 'product-1', productName: 'Bananas' }),
      productLine({ productId: 'product-2', productName: 'Croissants' }),
      productLine({}),
    ]);

    expect(result.error).toBeNull();
    expect(result.productIds).toEqual(['product-1', 'product-2']);
  });

  it('rejects duplicate products instead of silently merging lines', () => {
    const result = buildStockCountProductIds([
      productLine({ productId: 'product-1' }),
      productLine({ productId: 'product-1' }),
    ]);

    expect(result.productIds).toBeNull();
    expect(result.error).toContain('only once');
  });
});

describe('counted quantity grid', () => {
  it('saves blank lines as uncounted', () => {
    const result = buildCountedItems(
      [
        { itemId: 'item-1', value: ' 8.500 ' },
        { itemId: 'item-2', value: '' },
      ],
      false,
    );

    expect(result.error).toBeNull();
    expect(result.items).toEqual([
      { itemId: 'item-1', countedQuantity: '8.500' },
      { itemId: 'item-2', countedQuantity: null },
    ]);
  });

  it('requires every line before posting', () => {
    const result = buildCountedItems(
      [
        { itemId: 'item-1', value: '8.500' },
        { itemId: 'item-2', value: ' ' },
      ],
      true,
    );

    expect(result.items).toBeNull();
    expect(result.error).toContain('every item');
  });

  it('rejects negative and over-precise quantities', () => {
    for (const value of ['-1', '1.2345', 'abc', '01']) {
      const result = buildCountedItems([{ itemId: 'item-1', value }], false);

      expect(result.items, value).toBeNull();
      expect(result.error, value).toBeDefined();
    }
  });

  it('accepts zero and three-decimal counts', () => {
    const result = buildCountedItems(
      [
        { itemId: 'item-1', value: '0' },
        { itemId: 'item-2', value: '9.125' },
      ],
      true,
    );

    expect(result.error).toBeNull();
    expect(result.items).toEqual([
      { itemId: 'item-1', countedQuantity: '0' },
      { itemId: 'item-2', countedQuantity: '9.125' },
    ]);
  });

  it('rejects duplicate count lines', () => {
    const result = buildCountedItems(
      [
        { itemId: 'item-1', value: '1' },
        { itemId: 'item-1', value: '2' },
      ],
      false,
    );

    expect(result.items).toBeNull();
    expect(result.error).toContain('only once');
  });
});

describe('variance formatting', () => {
  it('shows a sign for positive variances and zero for none', () => {
    expect(formatVariance('1.500')).toBe('+1.5');
    expect(formatVariance('-1.500')).toBe('-1.5');
    expect(formatVariance('0.000')).toBe('0');
  });
});
