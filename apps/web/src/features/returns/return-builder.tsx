import {
  type CreateSaleReturnRequest,
  type ReturnRefundDestination,
  type SaleReturnReason,
  type SaleReturnable,
  type SaleReturnItemRequest,
} from '@retailflow/contracts';
import { RotateCcw, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency, formatQuantity, formatTaxRate, formatUnit } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  buildReturnItems,
  estimateLineRefund,
  estimateReturnRefund,
  initialReturnLines,
  type ReturnDraftLine,
} from './helpers';

const selectClassName =
  'h-9 rounded-xl border border-input bg-card px-2.5 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

const reasonOptions: Array<{ value: SaleReturnReason; label: string }> = [
  { value: 'DAMAGED', label: 'Damaged' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'WRONG_ITEM', label: 'Wrong item' },
  { value: 'CHANGED_MIND', label: 'Changed mind' },
  { value: 'QUALITY', label: 'Quality issue' },
  { value: 'OTHER', label: 'Other' },
];

interface ReturnBuilderProps {
  returnable: SaleReturnable;
  currency: string;
  canAutoApprove: boolean;
  submitting: boolean;
  error: string | null;
  onSubmit: (input: CreateSaleReturnRequest) => void;
  onDraftChange?: () => void;
}

export function ReturnBuilder({
  returnable,
  currency,
  canAutoApprove,
  submitting,
  error,
  onSubmit,
  onDraftChange,
}: ReturnBuilderProps) {
  const [lines, setLines] = useState<ReturnDraftLine[]>(() => initialReturnLines(returnable.items));
  const [reason, setReason] = useState<SaleReturnReason>('DAMAGED');
  const [refundDestination, setRefundDestination] = useState<ReturnRefundDestination>('ORIGINAL');
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const hasCustomer = Boolean(returnable.sale.customer);

  const selectedLines = lines.filter((line) => line.selected);
  const estimatedRefund = estimateReturnRefund(lines);

  function updateLine(saleItemId: string, update: Partial<ReturnDraftLine>): void {
    setValidationError(null);
    onDraftChange?.();
    setLines((current) =>
      current.map((line) => (line.item.saleItemId === saleItemId ? { ...line, ...update } : line)),
    );
  }

  function handleSubmit(): void {
    setValidationError(null);

    let items: SaleReturnItemRequest[];
    try {
      items = buildReturnItems(lines);
    } catch (submissionError) {
      setValidationError(
        submissionError instanceof Error ? submissionError.message : 'The return is invalid.',
      );
      return;
    }

    onSubmit({
      reason,
      refundDestination,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      items,
    });
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Return items</h2>
          <p className="text-xs text-muted-foreground">
            {returnable.sale.invoiceNumber ?? 'Sale'} ·{' '}
            {returnable.sale.customer?.name ?? 'Walk-in customer'} ·{' '}
            {formatCurrency(returnable.sale.total, currency)} sold
          </p>
        </div>
        <Badge variant="outline">
          {formatCurrency(returnable.sale.refundedTotal, currency)} already refunded
        </Badge>
      </div>

      {returnable.items.every((item) => Number(item.returnableQuantity) === 0) ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
          <p className="text-sm font-medium">Nothing is returnable on this sale</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Every sold quantity has already been returned or is waiting for approval.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {lines.map((line) => {
            const item = line.item;
            const available = Number(item.returnableQuantity) > 0;

            return (
              <div
                key={item.saleItemId}
                className={cn(
                  'rounded-xl border px-3 py-3 transition-colors',
                  line.selected
                    ? 'border-primary/35 bg-primary/[0.035]'
                    : 'border-border/70 bg-card/60',
                  !available && 'opacity-55',
                )}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <label className="mt-1 flex size-4 shrink-0 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={line.selected}
                      disabled={!available || submitting}
                      onChange={(event) =>
                        updateLine(item.saleItemId, { selected: event.target.checked })
                      }
                      aria-label={`Return ${item.name}`}
                    />
                  </label>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.name}</p>
                    <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                      {item.sku} · sold {formatQuantity(item.soldQuantity)} {formatUnit(item.unit)}{' '}
                      · returned {formatQuantity(item.returnedQuantity)}
                      {Number(item.pendingQuantity) > 0
                        ? ` · ${formatQuantity(item.pendingQuantity)} pending`
                        : ''}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-xs font-medium tabular-nums">
                      {formatCurrency(item.refundableAmount, currency)}
                    </p>
                    <p className="text-[0.625rem] text-muted-foreground">
                      {formatQuantity(item.returnableQuantity)} returnable · GST{' '}
                      {formatTaxRate(item.taxRateBps)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-end gap-2 pl-7">
                  <div className="space-y-1">
                    <label
                      className="block text-[0.625rem] font-medium text-muted-foreground"
                      htmlFor={`return-quantity-${item.saleItemId}`}
                    >
                      Quantity
                    </label>
                    <Input
                      id={`return-quantity-${item.saleItemId}`}
                      className="h-9 w-28"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={item.returnableQuantity}
                      step="0.001"
                      value={line.quantity}
                      disabled={!line.selected || submitting}
                      onChange={(event) =>
                        updateLine(item.saleItemId, { quantity: event.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      className="block text-[0.625rem] font-medium text-muted-foreground"
                      htmlFor={`return-disposition-${item.saleItemId}`}
                    >
                      Stock action
                    </label>
                    <select
                      id={`return-disposition-${item.saleItemId}`}
                      className={selectClassName}
                      value={line.disposition}
                      disabled={!line.selected || submitting}
                      onChange={(event) =>
                        updateLine(item.saleItemId, {
                          disposition: event.target.value as ReturnDraftLine['disposition'],
                        })
                      }
                    >
                      <option value="RESTOCK">Return to stock</option>
                      <option value="WRITE_OFF">Damage / write-off</option>
                    </select>
                  </div>

                  <div className="ml-auto text-right">
                    <p className="text-[0.625rem] text-muted-foreground">Estimated refund</p>
                    <p className="text-sm font-semibold tabular-nums">
                      {formatCurrency(estimateLineRefund(line), currency)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,14rem)_minmax(0,1fr)]">
        <div className="space-y-1">
          <label
            className="block text-[0.6875rem] font-medium text-muted-foreground"
            htmlFor="return-reason"
          >
            Reason
          </label>
          <select
            id="return-reason"
            className={cn(selectClassName, 'h-10 w-full')}
            value={reason}
            disabled={submitting}
            onChange={(event) => {
              setReason(event.target.value as SaleReturnReason);
              onDraftChange?.();
            }}
          >
            {reasonOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            className="block text-[0.6875rem] font-medium text-muted-foreground"
            htmlFor="return-destination"
          >
            Refund to
          </label>
          <select
            id="return-destination"
            className={cn(selectClassName, 'h-10 w-full')}
            value={refundDestination}
            disabled={submitting || !hasCustomer}
            onChange={(event) => {
              setRefundDestination(event.target.value as ReturnRefundDestination);
              onDraftChange?.();
            }}
          >
            <option value="ORIGINAL">Original tender</option>
            <option value="STORE_CREDIT">Store credit</option>
          </select>
          {!hasCustomer ? (
            <p className="text-[0.625rem] text-muted-foreground">
              Attach a customer to a sale to issue store credit.
            </p>
          ) : null}
        </div>

        <div className="space-y-1">
          <label
            className="block text-[0.6875rem] font-medium text-muted-foreground"
            htmlFor="return-notes"
          >
            Notes <span className="font-normal">(optional)</span>
          </label>
          <Input
            id="return-notes"
            value={notes}
            maxLength={500}
            disabled={submitting}
            placeholder="Condition, packaging, or approval context…"
            onChange={(event) => {
              setNotes(event.target.value);
              onDraftChange?.();
            }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-secondary/25 px-3 py-2.5">
        <div className="text-xs text-muted-foreground">
          {canAutoApprove ? (
            <span className="inline-flex items-center gap-1.5 text-success">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              Your role can approve returns, so this refund completes immediately.
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <TriangleAlert className="size-3.5 text-warning" aria-hidden="true" />A manager must
              approve this return before stock or money moves.
            </span>
          )}
          <p className="mt-1">
            {selectedLines.length} line{selectedLines.length === 1 ? '' : 's'} ·{' '}
            {refundDestination === 'STORE_CREDIT'
              ? 'refund to store credit'
              : 'refund to original tender'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-[0.625rem] text-muted-foreground">Estimated refund</p>
            <p className="text-lg font-semibold tabular-nums">
              {formatCurrency(estimatedRefund, currency)}
            </p>
          </div>
          <Button onClick={handleSubmit} disabled={submitting || selectedLines.length === 0}>
            <RotateCcw aria-hidden="true" />
            {submitting ? 'Recording…' : canAutoApprove ? 'Refund return' : 'Request return'}
          </Button>
        </div>
      </div>

      {(validationError ?? error) ? (
        <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {validationError ?? error}
        </p>
      ) : null}
    </section>
  );
}
