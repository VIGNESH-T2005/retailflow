import {
  formatQuantity,
  stockTransferSchema,
  stockTransferSummarySchema,
  type StockTransfer,
  type StockTransferSummary,
} from '@retailflow/contracts';
import { toDecimal } from '../../lib/decimal.js';
import type { StockTransferRow } from './stock-transfer.repository.js';

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function totalQuantity(row: StockTransferRow): string {
  return formatQuantity(
    row.items.reduce((sum, item) => sum.plus(toDecimal(item.quantity)), toDecimal(0)),
  );
}

export function toStockTransferSummary(row: StockTransferRow): StockTransferSummary {
  return stockTransferSummarySchema.parse({
    id: row.id,
    transferNumber: row.transferNumber,
    status: row.status,
    fromBranch: row.fromBranch,
    toBranch: row.toBranch,
    note: row.note,
    itemCount: row.items.length,
    totalQuantity: totalQuantity(row),
    createdBy: row.createdBy,
    dispatchedBy: row.dispatchedBy,
    receivedBy: row.receivedBy,
    cancelledBy: row.cancelledBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    dispatchedAt: toIso(row.dispatchedAt),
    receivedAt: toIso(row.receivedAt),
    cancelledAt: toIso(row.cancelledAt),
  });
}

export function toStockTransfer(row: StockTransferRow): StockTransfer {
  return stockTransferSchema.parse({
    ...toStockTransferSummary(row),
    items: row.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      unit: item.unit,
      quantity: formatQuantity(item.quantity),
    })),
  });
}
