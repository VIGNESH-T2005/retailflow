import {
  formatQuantity,
  type ReturnDisposition,
  type ReturnableSaleItem,
  type SaleReturnItemRequest,
} from '@retailflow/contracts';
import { Decimal } from 'decimal.js';

export type ReturnDraftLine = {
  item: ReturnableSaleItem;
  selected: boolean;
  quantity: string;
  disposition: ReturnDisposition;
};

export function initialReturnLines(items: ReturnableSaleItem[]): ReturnDraftLine[] {
  return items.map((item) => ({
    item,
    selected: false,
    quantity: item.returnableQuantity,
    disposition: 'RESTOCK',
  }));
}

/** Estimates the refund before the server reprices the return from its snapshot. */
export function estimateLineRefund(line: ReturnDraftLine): string {
  if (!line.selected) {
    return '0.0000';
  }

  const quantity = new Decimal(line.quantity || '0');
  const returnable = new Decimal(line.item.returnableQuantity);

  if (quantity.lessThanOrEqualTo(0) || returnable.lessThanOrEqualTo(0)) {
    return '0.0000';
  }

  return Decimal.min(quantity, returnable)
    .times(line.item.refundableAmount)
    .dividedBy(returnable)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    .toFixed(4);
}

export function estimateReturnRefund(lines: ReturnDraftLine[]): string {
  return lines
    .reduce((total, line) => total.plus(estimateLineRefund(line)), new Decimal(0))
    .toFixed(4);
}

/**
 * Validates the draft locally so obvious mistakes are caught before creating a
 * return. The API remains authoritative and reprices every line.
 */
export function buildReturnItems(lines: ReturnDraftLine[]): SaleReturnItemRequest[] {
  const selected = lines.filter((line) => line.selected);

  if (selected.length === 0) {
    throw new Error('Select at least one item to return.');
  }

  return selected.map((line) => {
    const quantity = new Decimal(line.quantity || '0');
    const returnable = new Decimal(line.item.returnableQuantity);

    if (quantity.lessThanOrEqualTo(0)) {
      throw new Error(`Enter a return quantity for ${line.item.name}.`);
    }

    if (quantity.greaterThan(returnable)) {
      throw new Error(
        `${line.item.name} has only ${formatQuantity(returnable)} returnable at this time.`,
      );
    }

    return {
      saleItemId: line.item.saleItemId,
      quantity: formatQuantity(quantity),
      disposition: line.disposition,
    };
  });
}
