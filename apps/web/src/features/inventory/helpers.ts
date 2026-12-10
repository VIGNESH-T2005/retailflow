import type { StockAdjustmentReason, StockMovementType } from '@retailflow/contracts';
import Decimal from 'decimal.js';

export const stockMovementTypeLabels: Record<StockMovementType, string> = {
  ADJUSTMENT: 'Adjustment',
  SALE: 'Sale',
  RETURN: 'Return',
  RECEIPT: 'Goods receipt',
  TRANSFER_IN: 'Transfer in',
  TRANSFER_OUT: 'Transfer out',
  OPENING_BALANCE: 'Opening balance',
};

export const stockAdjustmentReasonLabels: Record<StockAdjustmentReason, string> = {
  STOCK_COUNT: 'Stock count',
  DAMAGE: 'Damage',
  LOSS: 'Loss',
  RECEIPT: 'Receipt',
  CUSTOMER_RETURN: 'Customer return',
  PURCHASE_RETURN: 'Purchase return',
  CORRECTION: 'Correction',
  OTHER: 'Other',
};

export const stockMovementTypeOptions = Object.entries(stockMovementTypeLabels) as Array<
  [StockMovementType, string]
>;

/**
 * Reasons a person can reasonably choose in the adjustment dialog. System
 * reasons such as RECEIPT and CUSTOMER_RETURN are written by their own flows.
 */
export const manualAdjustmentReasons: StockAdjustmentReason[] = [
  'STOCK_COUNT',
  'DAMAGE',
  'LOSS',
  'CORRECTION',
  'OTHER',
];

export type StockLevelState = 'out' | 'low' | 'healthy';

export function stockLevelState(
  quantity: string | number,
  reorderPoint: string | number,
): StockLevelState {
  const onHand = new Decimal(quantity);

  if (onHand.lessThanOrEqualTo(0)) {
    return 'out';
  }

  return onHand.lessThanOrEqualTo(new Decimal(reorderPoint)) ? 'low' : 'healthy';
}

export type MovementDirection = 'in' | 'out';

export function movementDirection(quantityDelta: string | number): MovementDirection {
  return new Decimal(quantityDelta).isNegative() ? 'out' : 'in';
}

const signedQuantityPattern = /^-?(?:0|[1-9]\d{0,10})(?:\.\d{1,3})?$/;
const countedQuantityPattern = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,3})?$/;

export interface AdjustmentInputValues {
  mode: 'delta' | 'counted';
  delta: string;
  counted: string;
  currentQuantity: string;
}

export interface AdjustmentDeltaResult {
  delta: string | null;
  error: string | null;
}

/**
 * Resolves the adjustment form into the signed delta the API expects. Counted
 * mode compares the physical count against the current quantity; the server
 * still validates and records the authoritative movement.
 */
export function resolveAdjustmentDelta(values: AdjustmentInputValues): AdjustmentDeltaResult {
  if (values.mode === 'delta') {
    const trimmed = values.delta.trim();

    if (!signedQuantityPattern.test(trimmed)) {
      return { delta: null, error: 'Enter a quantity with up to 3 decimal places.' };
    }

    const delta = new Decimal(trimmed);
    if (delta.isZero()) {
      return { delta: null, error: 'The adjustment must not be zero.' };
    }

    return { delta: delta.toFixed(3), error: null };
  }

  const trimmed = values.counted.trim();

  if (!countedQuantityPattern.test(trimmed)) {
    return { delta: null, error: 'Enter a non-negative counted quantity with up to 3 decimals.' };
  }

  const delta = new Decimal(trimmed).minus(values.currentQuantity.trim());

  if (delta.isZero()) {
    return { delta: null, error: 'The counted quantity matches the current stock.' };
  }

  return { delta: delta.toFixed(3), error: null };
}

/** Projected on-hand stock for the adjustment preview, or null when invalid. */
export function projectedQuantity(currentQuantity: string, quantityDelta: string): string | null {
  try {
    return new Decimal(currentQuantity).plus(quantityDelta).toFixed(3);
  } catch {
    return null;
  }
}

/** Formats a movement delta with an explicit sign for the ledger table. */
export function formatQuantityDelta(quantityDelta: string | number): string {
  const delta = new Decimal(quantityDelta);
  const absolute = delta
    .abs()
    .toFixed(3)
    .replace(/\.?0+$/, '');

  if (delta.isZero()) {
    return absolute;
  }

  return `${delta.isNegative() ? '−' : '+'}${absolute}`;
}
