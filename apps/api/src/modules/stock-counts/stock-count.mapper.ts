import {
  formatQuantity,
  stockCountSchema,
  stockCountSummarySchema,
  type StockCount,
  type StockCountItem,
  type StockCountSummary,
} from '@retailflow/contracts';
import { toDecimal } from '../../lib/decimal.js';
import type { StockCountItemRow, StockCountRow } from './stock-count.repository.js';

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function varianceQuantity(row: StockCountItemRow): string | null {
  if (row.countedQuantity === null) {
    return null;
  }

  return formatQuantity(toDecimal(row.countedQuantity).minus(toDecimal(row.expectedQuantity)));
}

function toStockCountItem(row: StockCountItemRow): StockCountItem {
  return {
    id: row.id,
    productId: row.productId,
    name: row.name,
    sku: row.sku,
    unit: row.unit,
    expectedQuantity: formatQuantity(row.expectedQuantity),
    countedQuantity: row.countedQuantity === null ? null : formatQuantity(row.countedQuantity),
    varianceQuantity: varianceQuantity(row),
  };
}

export function toStockCountSummary(row: StockCountRow): StockCountSummary {
  const counted = row.items.filter((item) => item.countedQuantity !== null);
  const varianceItems = counted.filter(
    (item) => !toDecimal(item.countedQuantity ?? 0).equals(toDecimal(item.expectedQuantity)),
  );
  const netVariance = counted.reduce((total, item) => {
    return total.plus(toDecimal(item.countedQuantity ?? 0).minus(toDecimal(item.expectedQuantity)));
  }, toDecimal(0));

  return stockCountSummarySchema.parse({
    id: row.id,
    countNumber: row.countNumber,
    status: row.status,
    branch: row.branch,
    note: row.note,
    itemCount: row.items.length,
    countedItemCount: counted.length,
    varianceItemCount: varianceItems.length,
    netVarianceQuantity: formatQuantity(netVariance),
    createdBy: row.createdBy,
    postedBy: row.postedBy,
    cancelledBy: row.cancelledBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    postedAt: toIso(row.postedAt),
    cancelledAt: toIso(row.cancelledAt),
  });
}

export function toStockCount(row: StockCountRow): StockCount {
  return stockCountSchema.parse({
    ...toStockCountSummary(row),
    items: row.items.map(toStockCountItem),
  });
}
