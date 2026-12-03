import type { GstScheme } from '@retailflow/contracts';
import { formatMoney } from '@retailflow/contracts';
import Decimal from 'decimal.js';
import { formatTaxRate } from '@/lib/format';

export interface TaxBreakdownEntry {
  label: string;
  amount: string;
}

/**
 * Groups invoice line tax into rate buckets and labels them for the receipt.
 *
 * - `INTER_STATE` supplies one IGST line per rate.
 * - `INTRA_STATE` splits each rate into CGST and SGST, assigning any rounding
 *   remainder to SGST so the two halves always add back to the invoiced tax.
 * - Old invoices without a saved scheme keep the generic "GST" label so a
 *   historical receipt is never relabelled as a tax treatment it did not use.
 */
export function taxBreakdown(
  items: Array<{ taxRateBps: number; taxAmount: string }>,
  scheme: GstScheme | undefined,
): TaxBreakdownEntry[] {
  const buckets = new Map<number, Decimal>();

  for (const item of items) {
    const current = buckets.get(item.taxRateBps) ?? new Decimal(0);
    buckets.set(item.taxRateBps, current.plus(item.taxAmount));
  }

  return [...buckets.entries()]
    .sort(([left], [right]) => left - right)
    .flatMap(([rate, amount]) => {
      if (rate === 0) {
        return [{ label: 'GST @ 0%', amount: formatMoney(amount) }];
      }

      if (scheme === 'INTER_STATE') {
        return [{ label: `IGST @ ${formatTaxRate(rate)}`, amount: formatMoney(amount) }];
      }

      if (scheme === undefined) {
        return [{ label: `GST @ ${formatTaxRate(rate)}`, amount: formatMoney(amount) }];
      }

      const centralAmount = amount.dividedBy(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const stateAmount = amount.minus(centralAmount);

      return [
        {
          label: `CGST @ ${formatTaxRate(rate / 2)}`,
          amount: formatMoney(centralAmount),
        },
        {
          label: `SGST @ ${formatTaxRate(rate / 2)}`,
          amount: formatMoney(stateAmount),
        },
      ];
    });
}
