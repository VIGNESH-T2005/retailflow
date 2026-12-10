import type { StockTransferStatus } from '@retailflow/contracts';

export const stockTransferStatusLabels: Record<StockTransferStatus, string> = {
  DRAFT: 'Draft',
  DISPATCHED: 'In transit',
  RECEIVED: 'Received',
  CANCELLED: 'Cancelled',
};

export const stockTransferStatusOptions: StockTransferStatus[] = [
  'DRAFT',
  'DISPATCHED',
  'RECEIVED',
  'CANCELLED',
];

export type TransferBadgeVariant = 'muted' | 'warning' | 'success' | 'outline';

export function stockTransferBadgeVariant(status: StockTransferStatus): TransferBadgeVariant {
  switch (status) {
    case 'DRAFT':
      return 'muted';
    case 'DISPATCHED':
      return 'warning';
    case 'RECEIVED':
      return 'success';
    case 'CANCELLED':
      return 'outline';
  }
}

export interface TransferLineDraft {
  key: string;
  productId: string;
  productName: string;
  quantity: string;
}

const quantityPattern = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,3})?$/;

export type TransferItemsResult =
  | { error: string; items: null }
  | {
      error: null;
      items: Array<{ productId: string; quantity: string }>;
    };

export function buildTransferItems(lines: TransferLineDraft[]): TransferItemsResult {
  const selected = lines.filter((line) => line.productId);

  if (selected.length === 0) {
    return { error: 'Add at least one product to the transfer.', items: null };
  }

  const seen = new Set<string>();
  const items: Array<{ productId: string; quantity: string }> = [];

  for (const line of selected) {
    if (seen.has(line.productId)) {
      return {
        error: 'Each product may appear only once. Increase its quantity instead.',
        items: null,
      };
    }
    seen.add(line.productId);

    const quantity = line.quantity.trim();
    if (!quantityPattern.test(quantity) || Number(quantity) <= 0) {
      return {
        error: 'Every item needs a quantity greater than zero with up to 3 decimal places.',
        items: null,
      };
    }

    items.push({ productId: line.productId, quantity });
  }

  return { error: null, items };
}
