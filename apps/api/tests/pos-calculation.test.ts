import {
  PosCalculationError,
  calculateLine,
  calculatePayments,
  calculateSale,
  formatMoney,
} from '@retailflow/contracts';
import { describe, expect, it } from 'vitest';

const exclusive = {
  standardRateBps: 1800,
  reducedRateBps: 500,
  pricesIncludeTax: false,
};

const inclusive = { ...exclusive, pricesIncludeTax: true };

describe('POS calculation', () => {
  it('calculates exclusive GST after an item discount', () => {
    const line = calculateLine(exclusive, {
      unitPrice: '100.0000',
      quantity: '2',
      discount: '20.0000',
      taxCategory: 'STANDARD',
    });

    expect(line).toMatchObject({
      quantity: '2.000',
      unitPrice: '100.0000',
      grossAmount: '200.0000',
      discountAmount: '20.0000',
      netAmount: '180.0000',
      taxRateBps: 1800,
      taxAmount: '32.4000',
      lineTotal: '212.4000',
    });
  });

  it('extracts inclusive GST from the discounted line total', () => {
    const line = calculateLine(inclusive, {
      unitPrice: '118.0000',
      quantity: '1',
      discount: '18.0000',
      taxCategory: 'STANDARD',
    });

    expect(line).toMatchObject({
      grossAmount: '118.0000',
      netAmount: '84.7458',
      taxAmount: '15.2542',
      lineTotal: '100.0000',
    });
  });

  it('rounds monetary amounts half up to four decimal places', () => {
    expect(formatMoney('1.00505')).toBe('1.0051');
    expect(
      calculateLine(exclusive, {
        unitPrice: '10.5555',
        quantity: '1',
        discount: '0',
        taxCategory: 'STANDARD',
      }),
    ).toMatchObject({
      taxAmount: '1.9000',
      lineTotal: '12.4555',
    });
  });

  it('handles reduced, zero, and exempt tax categories', () => {
    expect(
      calculateLine(exclusive, {
        unitPrice: '50.0000',
        quantity: '1',
        discount: '0',
        taxCategory: 'REDUCED',
      }).taxAmount,
    ).toBe('2.5000');

    for (const taxCategory of ['ZERO', 'EXEMPT'] as const) {
      const line = calculateLine(exclusive, {
        unitPrice: '50.0000',
        quantity: '2',
        discount: '5.0000',
        taxCategory,
      });
      expect(line.taxRateBps).toBe(0);
      expect(line.taxAmount).toBe('0.0000');
      expect(line.lineTotal).toBe('95.0000');
    }
  });

  it('aggregates sale totals that reconcile exactly', () => {
    const sale = calculateSale(exclusive, [
      {
        unitPrice: '100.0000',
        quantity: '2',
        discount: '20.0000',
        taxCategory: 'STANDARD',
      },
      {
        unitPrice: '50.0000',
        quantity: '1',
        discount: '0',
        taxCategory: 'REDUCED',
      },
    ]);

    expect(sale).toMatchObject({
      subtotal: '230.0000',
      discountTotal: '20.0000',
      taxTotal: '34.9000',
      total: '264.9000',
    });
  });

  it('rejects discounts larger than the line and invalid quantities', () => {
    expect(() =>
      calculateLine(exclusive, {
        unitPrice: '10',
        quantity: '1',
        discount: '10.0001',
        taxCategory: 'STANDARD',
      }),
    ).toThrowError(PosCalculationError);

    expect(() =>
      calculateLine(exclusive, {
        unitPrice: '10',
        quantity: '0',
        discount: '0',
        taxCategory: 'STANDARD',
      }),
    ).toThrowError(/greater than zero/);

    expect(() =>
      calculateLine(exclusive, {
        unitPrice: '10',
        quantity: '1.0001',
        discount: '0',
        taxCategory: 'STANDARD',
      }),
    ).toThrowError(/3 decimal places/);
  });

  it('normalizes split payments and cash change', () => {
    const result = calculatePayments('264.9000', [
      { method: 'UPI', amount: '200.0000', reference: ' upi-42 ' },
      { method: 'CASH', amount: '64.9000', tenderedAmount: '100.0000' },
    ]);

    expect(result.amountPaid).toBe('264.9000');
    expect(result.changeDue).toBe('35.1000');
    expect(result.payments).toEqual([
      {
        method: 'UPI',
        amount: '200.0000',
        tenderedAmount: null,
        changeAmount: null,
        reference: 'upi-42',
      },
      {
        method: 'CASH',
        amount: '64.9000',
        tenderedAmount: '100.0000',
        changeAmount: '35.1000',
        reference: null,
      },
    ]);
  });

  it('requires captured payments to equal the sale total', () => {
    expect(() =>
      calculatePayments('264.9000', [{ method: 'CARD', amount: '264.8999' }]),
    ).toThrowError(/equal the sale total/);

    expect(() =>
      calculatePayments('264.9000', [
        { method: 'CARD', amount: '200.0000' },
        { method: 'UPI', amount: '60.0000' },
      ]),
    ).toThrowError(/equal the sale total/);
  });

  it('rejects invalid cash tenders and non-cash tenders', () => {
    expect(() =>
      calculatePayments('100.0000', [
        { method: 'CASH', amount: '100.0000', tenderedAmount: '99.0000' },
      ]),
    ).toThrowError(/cannot be less/);

    expect(() =>
      calculatePayments('100.0000', [
        { method: 'CARD', amount: '100.0000', tenderedAmount: '100.0000' },
      ]),
    ).toThrowError(/Only cash payments/);
  });
});
