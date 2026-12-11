import type { StockCountStatus } from '@retailflow/contracts';
import { formatQuantity } from '@/lib/format';

export const stockCountStatusLabels: Record<StockCountStatus, string> = {
  DRAFT: 'Draft',
  POSTED: 'Posted',
  CANCELLED: 'Cancelled',
};

export const stockCountStatusOptions: StockCountStatus[] = ['DRAFT', 'POSTED', 'CANCELLED'];

export type StockCountBadgeVariant = 'muted' | 'success' | 'outline';

export function stockCountBadgeVariant(status: StockCountStatus): StockCountBadgeVariant {
  switch (status) {
    case 'DRAFT':
      return 'muted';
    case 'POSTED':
      return 'success';
    case 'CANCELLED':
      return 'outline';
  }
}

export interface CountProductLineDraft {
  key: string;
  productId: string;
  productName: string;
}

export type CountProductIdsResult =
  { error: string; productIds: null } | { error: null; productIds: string[] };

export function buildStockCountProductIds(lines: CountProductLineDraft[]): CountProductIdsResult {
  const selected = lines.filter((line) => line.productId);

  if (selected.length === 0) {
    return { error: 'Add at least one product to the stock count.', productIds: null };
  }

  const seen = new Set<string>();
  const productIds: string[] = [];

  for (const line of selected) {
    if (seen.has(line.productId)) {
      return {
        error: 'Each product may appear only once on a stock count.',
        productIds: null,
      };
    }

    seen.add(line.productId);
    productIds.push(line.productId);
  }

  return { error: null, productIds };
}

export interface CountValueLine {
  itemId: string;
  value: string;
}

const quantityPattern = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,3})?$/;

export type CountedItemsResult =
  | { error: string; items: null }
  | {
      error: null;
      items: Array<{ itemId: string; countedQuantity: string | null }>;
    };

export function buildCountedItems(
  lines: CountValueLine[],
  requireAll: boolean,
): CountedItemsResult {
  if (lines.length === 0) {
    return { error: 'This stock count has no items.', items: null };
  }

  const seen = new Set<string>();
  const items: Array<{ itemId: string; countedQuantity: string | null }> = [];

  for (const line of lines) {
    if (seen.has(line.itemId)) {
      return {
        error: 'Each count line may appear only once.',
        items: null,
      };
    }
    seen.add(line.itemId);

    const value = line.value.trim();
    if (!value) {
      if (requireAll) {
        return {
          error: 'Enter a counted quantity for every item before posting.',
          items: null,
        };
      }

      items.push({ itemId: line.itemId, countedQuantity: null });
      continue;
    }

    if (!quantityPattern.test(value)) {
      return {
        error: 'Counted quantities must be zero or more with up to 3 decimal places.',
        items: null,
      };
    }

    items.push({ itemId: line.itemId, countedQuantity: value });
  }

  return { error: null, items };
}

export function formatVariance(value: string): string {
  const numeric = Number(value);

  if (!Number.isFinite(numeric) || numeric === 0) {
    return '0';
  }

  return `${numeric > 0 ? '+' : ''}${formatQuantity(value)}`;
}
