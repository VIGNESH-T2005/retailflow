import type { ReturnableSaleItem } from '@retailflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  buildReturnItems,
  estimateReturnRefund,
  initialReturnLines,
  type ReturnDraftLine,
} from './helpers';

function item(overrides: Partial<ReturnableSaleItem> = {}): ReturnableSaleItem {
  return {
    saleItemId: '11111111-1111-4111-8111-111111111111',
    productId: '22222222-2222-4222-8222-222222222222',
    name: 'Arabica Coffee',
    sku: 'COF-001',
    barcode: null,
    unit: 'EACH',
    soldQuantity: '2.000',
    returnedQuantity: '0.000',
    pendingQuantity: '0.000',
    returnableQuantity: '2.000',
    unitPrice: '100.0000',
    lineTotal: '212.4000',
    taxCategory: 'STANDARD',
    taxRateBps: 1800,
    refundedAmount: '0.0000',
    refundableAmount: '212.4000',
    ...overrides,
  };
}

describe('return draft helpers', () => {
  it('starts every line unselected with the full returnable quantity', () => {
    const lines = initialReturnLines([item()]);
    expect(lines).toEqual([
      {
        item: item(),
        selected: false,
        quantity: '2.000',
        disposition: 'RESTOCK',
      },
    ]);
  });

  it('estimates a proportional refund and totals selected lines', () => {
    const lines: ReturnDraftLine[] = [
      { item: item(), selected: true, quantity: '1', disposition: 'RESTOCK' },
      {
        item: item({
          saleItemId: '33333333-3333-4333-8333-333333333333',
          name: 'Whole Milk',
          refundableAmount: '52.5000',
          returnableQuantity: '1.000',
          soldQuantity: '1.000',
        }),
        selected: true,
        quantity: '1',
        disposition: 'WRITE_OFF',
      },
    ];

    expect(estimateReturnRefund(lines)).toBe('158.7000');
    expect(estimateReturnRefund([{ ...lines[0]!, selected: false }])).toBe('0.0000');
  });

  it('builds validated return items in a stable quantity format', () => {
    const lines: ReturnDraftLine[] = [
      { item: item(), selected: true, quantity: '1.5', disposition: 'RESTOCK' },
      {
        item: item({ saleItemId: '33333333-3333-4333-8333-333333333333' }),
        selected: false,
        quantity: '2',
        disposition: 'WRITE_OFF',
      },
    ];

    expect(buildReturnItems(lines)).toEqual([
      {
        saleItemId: '11111111-1111-4111-8111-111111111111',
        quantity: '1.500',
        disposition: 'RESTOCK',
      },
    ]);
  });

  it('blocks empty, zero, and oversized return selections', () => {
    expect(() => buildReturnItems([])).toThrow('Select at least one item');

    expect(() =>
      buildReturnItems([{ item: item(), selected: true, quantity: '0', disposition: 'RESTOCK' }]),
    ).toThrow('Enter a return quantity');

    expect(() =>
      buildReturnItems([{ item: item(), selected: true, quantity: '3', disposition: 'RESTOCK' }]),
    ).toThrow('2.000 returnable');
  });
});
