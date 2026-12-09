import type { CreateSaleVoidRequest, SaleReturnable, SaleVoidReason } from '@retailflow/contracts';
import Decimal from 'decimal.js';
import { Ban, LoaderCircle, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Portal } from '@/components/ui/portal';
import { formatCurrency, formatQuantity } from '@/lib/format';

const selectClassName =
  'h-10 w-full rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

const reasonOptions: Array<{ value: SaleVoidReason; label: string }> = [
  { value: 'CUSTOMER_REQUEST', label: 'Customer request' },
  { value: 'PRICING_ERROR', label: 'Pricing error' },
  { value: 'PAYMENT_ERROR', label: 'Payment error' },
  { value: 'DUPLICATE', label: 'Duplicate sale' },
  { value: 'OTHER', label: 'Other' },
];

interface VoidSaleDialogProps {
  returnable: SaleReturnable;
  currency: string;
  submitting: boolean;
  error: string | null;
  onConfirm: (input: CreateSaleVoidRequest) => void;
  onClose: () => void;
}

export function VoidSaleDialog({
  returnable,
  currency,
  submitting,
  error,
  onConfirm,
  onClose,
}: VoidSaleDialogProps) {
  const [reason, setReason] = useState<SaleVoidReason>('CUSTOMER_REQUEST');
  const [notes, setNotes] = useState('');

  const sale = returnable.sale;
  const itemCount = returnable.items.length;
  const restockQuantity = returnable.items
    .reduce((total, item) => total.plus(item.soldQuantity), new Decimal(0))
    .toFixed(3);

  function handleConfirm(): void {
    onConfirm({
      reason,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
  }

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="void-sale-title"
      >
        <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-xl sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-[0.625rem] font-bold tracking-[0.14em] text-destructive uppercase">
                <Ban className="size-3.5" aria-hidden="true" />
                Irreversible action
              </p>
              <h2 id="void-sale-title" className="mt-1 text-lg font-semibold tracking-tight">
                Void {sale.invoiceNumber ?? 'sale'}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {sale.customer?.name ?? 'Walk-in customer'} · {formatCurrency(sale.total, currency)}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              disabled={submitting}
              aria-label="Close void dialog"
            >
              <X aria-hidden="true" />
            </Button>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2.5 text-xs leading-5 text-destructive">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              This reverses the entire sale in one step: each captured tender is refunded in full,
              sold quantities return to branch stock, and the invoice is marked void. Only same-day
              sales without any return can be voided.
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl border border-border/70 bg-muted/25 px-3 py-2">
              <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                Sale total
              </p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums">
                {formatCurrency(sale.total, currency)}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/25 px-3 py-2">
              <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                Lines
              </p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums">{itemCount}</p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/25 px-3 py-2">
              <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                Restocked
              </p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums">
                {formatQuantity(restockQuantity)} units
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="void-reason"
              className="block text-[0.6875rem] font-medium text-muted-foreground"
            >
              Reason
            </label>
            <select
              id="void-reason"
              className={selectClassName}
              value={reason}
              disabled={submitting}
              onChange={(event) => setReason(event.target.value as SaleVoidReason)}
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
              htmlFor="void-notes"
              className="block text-[0.6875rem] font-medium text-muted-foreground"
            >
              Notes <span className="font-normal">(optional)</span>
            </label>
            <Input
              id="void-notes"
              value={notes}
              maxLength={500}
              disabled={submitting}
              placeholder="Why is this sale being voided?"
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-secondary/30 px-3 py-2 text-[0.6875rem] leading-5 text-muted-foreground">
            <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
            Refunds follow the original payment split and are recorded against the void document.
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive"
            >
              {error}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Keep sale
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirm}
              disabled={submitting}
            >
              {submitting ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Ban aria-hidden="true" />
              )}
              {submitting ? 'Voiding sale…' : 'Void sale in full'}
            </Button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
