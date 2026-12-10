import { describe, expect, it } from 'vitest';
import {
  formatQuantityDelta,
  manualAdjustmentReasons,
  movementDirection,
  projectedQuantity,
  resolveAdjustmentDelta,
  stockAdjustmentReasonLabels,
  stockLevelState,
  stockMovementTypeLabels,
} from './helpers';

describe('stock level state', () => {
  it('distinguishes out, low, and healthy stock', () => {
    expect(stockLevelState('0.000', '5.000')).toBe('out');
    expect(stockLevelState('2.500', '5.000')).toBe('low');
    expect(stockLevelState('5.000', '5.000')).toBe('low');
    expect(stockLevelState('12.000', '5.000')).toBe('healthy');
  });
});

describe('movement presentation', () => {
  it('labels ledger movements and adjustment reasons', () => {
    expect(stockMovementTypeLabels.SALE).toBe('Sale');
    expect(stockMovementTypeLabels.OPENING_BALANCE).toBe('Opening balance');
    expect(stockAdjustmentReasonLabels.STOCK_COUNT).toBe('Stock count');
    expect(manualAdjustmentReasons).not.toContain('CUSTOMER_RETURN');
  });

  it('classifies and formats signed quantities', () => {
    expect(movementDirection('-3')).toBe('out');
    expect(movementDirection('0')).toBe('in');
    expect(formatQuantityDelta('2.500')).toBe('+2.5');
    expect(formatQuantityDelta('-1.250')).toBe('−1.25');
    expect(formatQuantityDelta('0.000')).toBe('0');
  });
});

describe('stock adjustment form', () => {
  it('resolves a signed delta and a physical count into API deltas', () => {
    expect(
      resolveAdjustmentDelta({
        mode: 'delta',
        delta: '-2.5',
        counted: '',
        currentQuantity: '10.000',
      }).delta,
    ).toBe('-2.500');

    expect(
      resolveAdjustmentDelta({
        mode: 'counted',
        delta: '',
        counted: '7',
        currentQuantity: '10.000',
      }).delta,
    ).toBe('-3.000');

    expect(
      resolveAdjustmentDelta({
        mode: 'counted',
        delta: '',
        counted: '12.25',
        currentQuantity: '10.000',
      }).delta,
    ).toBe('2.250');
  });

  it('rejects zero, malformed, and unchanged adjustments', () => {
    expect(
      resolveAdjustmentDelta({
        mode: 'delta',
        delta: '0',
        counted: '',
        currentQuantity: '10',
      }).error,
    ).toBeDefined();

    expect(
      resolveAdjustmentDelta({
        mode: 'delta',
        delta: '2.1234',
        counted: '',
        currentQuantity: '10',
      }).error,
    ).toBeDefined();

    expect(
      resolveAdjustmentDelta({
        mode: 'counted',
        delta: '',
        counted: '10',
        currentQuantity: '10.000',
      }).error,
    ).toBeDefined();

    expect(
      resolveAdjustmentDelta({
        mode: 'counted',
        delta: '',
        counted: '-1',
        currentQuantity: '10.000',
      }).error,
    ).toBeDefined();
  });

  it('projects the resulting stock for the preview', () => {
    expect(projectedQuantity('10.000', '-3.000')).toBe('7.000');
    expect(projectedQuantity('', '1')).toBeNull();
  });
});
