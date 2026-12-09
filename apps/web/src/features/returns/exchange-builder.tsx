import {
  type CalculatedSale,
  type CreateSaleExchangeRequest,
  type PosProduct,
  type SaleReturnReason,
  type SaleReturnItemRequest,
  type SaleReturnable,
  PosCalculationError,
  calculateSale,
  formatMoney,
  formatQuantity,
} from '@retailflow/contracts';
import Decimal from 'decimal.js';
import {
  ArrowLeftRight,
  LoaderCircle,
  PackagePlus,
  Search,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PaymentPanel } from '@/features/pos/payment-panel';
import { summarizePayments, toPaymentInputs } from '@/features/pos/payment-summary';
import { useProductSearch } from '@/features/pos/use-pos-queries';
import type { PaymentDraft } from '@/features/pos/use-checkout-draft';
import {
  formatCurrency,
  formatQuantity as formatDisplayQuantity,
  formatTaxRate,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  buildReturnItems,
  estimateReturnRefund,
  initialReturnLines,
  type ReturnDraftLine,
} from './helpers';

const selectClassName =
  'h-9 rounded-xl border border-input bg-card px-2.5 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

const quantityInputPattern = /^\d{0,9}(?:\.\d{0,3})?$/;
const moneyInputPattern = /^\d{0,10}(?:\.\d{0,4})?$/;

const reasonOptions: Array<{ value: SaleReturnReason; label: string }> = [
  { value: 'WRONG_ITEM', label: 'Wrong item' },
  { value: 'CHANGED_MIND', label: 'Changed mind' },
  { value: 'DAMAGED', label: 'Damaged' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'QUALITY', label: 'Quality issue' },
  { value: 'OTHER', label: 'Other' },
];

type ReplacementDraftLine = {
  product: PosProduct;
  quantity: string;
  discount: string;
};

function newPaymentId(): string {
  return `exchange-pay-${crypto.randomUUID()}`;
}

interface TaxSnapshot {
  standardRateBps: number;
  reducedRateBps: number;
  pricesIncludeTax: boolean;
}

interface ExchangeBuilderProps {
  organizationId: string;
  returnable: SaleReturnable;
  currency: string;
  taxSnapshot: TaxSnapshot | null;
  submitting: boolean;
  error: string | null;
  onSubmit: (input: CreateSaleExchangeRequest) => void;
  onDraftChange?: () => void;
  onCancel: () => void;
}

export function ExchangeBuilder({
  organizationId,
  returnable,
  currency,
  taxSnapshot,
  submitting,
  error,
  onSubmit,
  onDraftChange,
  onCancel,
}: ExchangeBuilderProps) {
  const [lines, setLines] = useState<ReturnDraftLine[]>(() => initialReturnLines(returnable.items));
  const [replacements, setReplacements] = useState<ReplacementDraftLine[]>([]);
  const [payments, setPayments] = useState<PaymentDraft[]>([]);
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState<SaleReturnReason>('WRONG_ITEM');
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search);
  const products = useProductSearch(organizationId, returnable.sale.branch.id, deferredSearch);

  const selectedLines = lines.filter((line) => line.selected);
  const estimatedCredit = estimateReturnRefund(lines);

  let calculated: CalculatedSale | null = null;
  let calculationError: string | null = null;

  if (taxSnapshot && replacements.length > 0) {
    try {
      calculated = calculateSale(
        taxSnapshot,
        replacements.map((line) => ({
          unitPrice: line.product.sellingPrice,
          quantity: line.quantity,
          discount: line.discount,
          taxCategory: line.product.taxCategory,
        })),
      );
    } catch (caught) {
      calculationError =
        caught instanceof PosCalculationError || caught instanceof Error
          ? caught.message
          : 'The replacement items could not be calculated.';
    }
  }

  const replacementTotal = calculated?.total ?? '0.0000';
  const difference = new Decimal(replacementTotal).minus(estimatedCredit);
  const settlementLabel = difference.greaterThan(0)
    ? `Customer pays ${formatCurrency(difference.toFixed(4), currency)}`
    : difference.lessThan(0)
      ? `Store refunds ${formatCurrency(difference.abs().toFixed(4), currency)}`
      : 'Even exchange';
  const paymentSummary = summarizePayments(payments, replacementTotal);

  function draftChanged(): void {
    setValidationError(null);
    onDraftChange?.();
  }

  function updateLine(saleItemId: string, update: Partial<ReturnDraftLine>): void {
    setLines((current) =>
      current.map((line) => (line.item.saleItemId === saleItemId ? { ...line, ...update } : line)),
    );
    draftChanged();
  }

  function restockedQuantityFor(productId: string): Decimal {
    return selectedLines
      .filter((line) => line.disposition === 'RESTOCK' && line.item.productId === productId)
      .reduce((total, line) => total.plus(new Decimal(line.quantity || '0')), new Decimal(0));
  }

  function sellableQuantityFor(product: PosProduct): Decimal {
    return new Decimal(product.availableQuantity).plus(restockedQuantityFor(product.id));
  }

  function canAddProduct(product: PosProduct): boolean {
    return sellableQuantityFor(product).greaterThan(0);
  }

  function addReplacement(product: PosProduct): void {
    if (submitting) {
      return;
    }

    const available = sellableQuantityFor(product);
    const existing = replacements.find((line) => line.product.id === product.id);
    const nextQuantity = new Decimal(existing?.quantity ?? '0').plus(1);

    if (nextQuantity.greaterThan(available)) {
      setValidationError(
        `Only ${formatDisplayQuantity(available.toFixed(3))} of ${product.name} is available for this exchange.`,
      );
      return;
    }

    draftChanged();
    setReplacements((current) =>
      existing
        ? current.map((line) =>
            line.product.id === product.id
              ? { ...line, quantity: formatQuantity(nextQuantity) }
              : line,
          )
        : [
            ...current,
            {
              product,
              quantity: formatQuantity(1),
              discount: formatMoney(0),
            },
          ],
    );
  }

  function updateReplacement(productId: string, patch: Partial<ReplacementDraftLine>): void {
    draftChanged();
    setReplacements((current) =>
      current.map((line) => (line.product.id === productId ? { ...line, ...patch } : line)),
    );
  }

  function removeReplacement(productId: string): void {
    draftChanged();
    setReplacements((current) => current.filter((line) => line.product.id !== productId));
  }

  function addPayment(method: PaymentDraft['method']): void {
    const amount =
      Number(paymentSummary.remaining) > 0 ? paymentSummary.remaining : replacementTotal;
    setPayments((current) => [
      ...current,
      {
        id: newPaymentId(),
        method,
        amount,
        tenderedAmount: method === 'CASH' ? amount : '',
        reference: '',
      },
    ]);
  }

  function updatePayment(id: string, patch: Partial<Omit<PaymentDraft, 'id'>>): void {
    setPayments((current) =>
      current.map((payment) => (payment.id === id ? { ...payment, ...patch } : payment)),
    );
  }

  function removePayment(id: string): void {
    setPayments((current) => current.filter((payment) => payment.id !== id));
  }

  function handleSubmit(): void {
    setValidationError(null);

    let returnItems: SaleReturnItemRequest[];
    try {
      returnItems = buildReturnItems(lines);
    } catch (submissionError) {
      setValidationError(
        submissionError instanceof Error ? submissionError.message : 'The return is invalid.',
      );
      return;
    }

    if (!taxSnapshot) {
      setValidationError('Tax settings are still loading. Try again in a moment.');
      return;
    }

    if (replacements.length === 0) {
      setValidationError('Add at least one replacement item.');
      return;
    }

    for (const line of replacements) {
      const quantity = new Decimal(line.quantity || '0');

      if (quantity.lessThanOrEqualTo(0)) {
        setValidationError(`Enter a quantity for ${line.product.name}.`);
        return;
      }

      if (quantity.greaterThan(sellableQuantityFor(line.product))) {
        setValidationError(
          `${line.product.name} has only ${formatDisplayQuantity(
            sellableQuantityFor(line.product).toFixed(3),
          )} available for this exchange.`,
        );
        return;
      }
    }

    if (calculationError) {
      setValidationError(calculationError);
      return;
    }

    if (paymentSummary.error) {
      setValidationError(paymentSummary.error);
      return;
    }

    onSubmit({
      reason,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      returnItems,
      items: replacements.map((line) => ({
        productId: line.product.id,
        quantity: formatQuantity(new Decimal(line.quantity)),
        discount: formatMoney(new Decimal(line.discount || '0')),
      })),
      payments: toPaymentInputs(payments),
    });
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <ArrowLeftRight className="size-4 text-primary" aria-hidden="true" />
            Exchange items
          </h2>
          <p className="text-xs text-muted-foreground">
            {returnable.sale.invoiceNumber ?? 'Sale'} ·{' '}
            {returnable.sale.customer?.name ?? 'Walk-in customer'} · return credit estimated from
            the original invoice.
          </p>
        </div>
        <Badge variant="outline">Return credit {formatCurrency(estimatedCredit, currency)}</Badge>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-gold/30 bg-gold/10 px-3 py-2.5 text-[0.6875rem] leading-5 text-warning">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          The returned lines are refunded to the original tender in full, and the replacement sale
          is paid in full. The settlement below shows the net difference for the customer.
        </span>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">1. Returned items</h3>
          <span className="text-[0.6875rem] text-muted-foreground">
            {selectedLines.length} selected · {formatCurrency(estimatedCredit, currency)} credit
          </span>
        </div>

        {returnable.items.every((item) => Number(item.returnableQuantity) === 0) ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            Nothing is returnable on this sale, so it cannot be exchanged.
          </div>
        ) : (
          lines.map((line) => {
            const item = line.item;
            const available = Number(item.returnableQuantity) > 0;

            return (
              <div
                key={item.saleItemId}
                className={cn(
                  'rounded-xl border px-3 py-2.5 transition-colors',
                  line.selected
                    ? 'border-primary/35 bg-primary/[0.035]'
                    : 'border-border/70 bg-card/60',
                  !available && 'opacity-55',
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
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
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.name}</p>
                    <p className="text-[0.625rem] text-muted-foreground">
                      {item.sku} · sold {formatDisplayQuantity(item.soldQuantity)} · GST{' '}
                      {formatTaxRate(item.taxRateBps)} · {formatQuantity(item.returnableQuantity)}{' '}
                      returnable
                    </p>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="space-y-1">
                      <label
                        className="block text-[0.625rem] text-muted-foreground"
                        htmlFor={`exchange-quantity-${item.saleItemId}`}
                      >
                        Qty
                      </label>
                      <Input
                        id={`exchange-quantity-${item.saleItemId}`}
                        className="h-8 w-20"
                        inputMode="decimal"
                        value={line.quantity}
                        disabled={!line.selected || submitting}
                        onChange={(event) => {
                          if (quantityInputPattern.test(event.target.value)) {
                            updateLine(item.saleItemId, { quantity: event.target.value });
                          }
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        className="block text-[0.625rem] text-muted-foreground"
                        htmlFor={`exchange-disposition-${item.saleItemId}`}
                      >
                        Stock
                      </label>
                      <select
                        id={`exchange-disposition-${item.saleItemId}`}
                        className={cn(selectClassName, 'h-8')}
                        value={line.disposition}
                        disabled={!line.selected || submitting}
                        onChange={(event) =>
                          updateLine(item.saleItemId, {
                            disposition: event.target.value as ReturnDraftLine['disposition'],
                          })
                        }
                      >
                        <option value="RESTOCK">Restock</option>
                        <option value="WRITE_OFF">Write-off</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">2. Replacement items</h3>
          <span className="text-[0.6875rem] text-muted-foreground">
            {replacements.length} line{replacements.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            className="h-10 pl-9"
            value={search}
            placeholder="Search name, SKU, or barcode at this branch…"
            onChange={(event) => setSearch(event.target.value)}
            disabled={submitting}
            autoComplete="off"
            spellCheck={false}
            aria-label="Search replacement products"
          />
        </div>

        <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
          {products.isPending ? (
            <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Loading products…
            </div>
          ) : null}

          {products.isError ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Products could not be loaded.
            </p>
          ) : null}

          {products.data?.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
              No products match this search.
            </p>
          ) : null}

          {products.data?.map((product) => {
            const sellable = sellableQuantityFor(product);
            const disabled = submitting || !canAddProduct(product);

            return (
              <button
                key={product.id}
                type="button"
                onClick={() => addReplacement(product)}
                disabled={disabled}
                className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background px-3 py-2 text-left transition-colors hover:border-primary/35 hover:bg-secondary/40 disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-border/70 disabled:hover:bg-background"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium">{product.name}</span>
                  <span className="block truncate font-mono text-[0.625rem] text-muted-foreground">
                    {product.sku} · {formatCurrency(product.sellingPrice, currency)} /{' '}
                    {product.unit}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <Badge
                    variant={sellable.greaterThan(0) ? 'muted' : 'destructive'}
                    className="text-[0.625rem]"
                  >
                    {sellable.greaterThan(0)
                      ? `${formatDisplayQuantity(sellable.toFixed(3))} available`
                      : 'Out of stock'}
                  </Badge>
                  <span className="mt-0.5 block text-[0.625rem] text-muted-foreground">
                    <PackagePlus className="mr-0.5 inline size-3" aria-hidden="true" />
                    Add
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {replacements.length > 0 ? (
          <ul className="divide-y divide-border/70 rounded-xl border border-border/70 bg-background px-3">
            {replacements.map((line) => (
              <li key={line.product.id} className="space-y-2 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{line.product.name}</p>
                    <p className="text-[0.625rem] text-muted-foreground">
                      {line.product.sku} · {formatCurrency(line.product.sellingPrice, currency)} /{' '}
                      {line.product.unit}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground hover:text-destructive"
                    onClick={() => removeReplacement(line.product.id)}
                    disabled={submitting}
                    aria-label={`Remove ${line.product.name}`}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="space-y-1">
                    <span className="block text-[0.625rem] text-muted-foreground">Quantity</span>
                    <Input
                      className="h-8 w-24"
                      inputMode="decimal"
                      value={line.quantity}
                      disabled={submitting}
                      onChange={(event) => {
                        if (quantityInputPattern.test(event.target.value)) {
                          updateReplacement(line.product.id, { quantity: event.target.value });
                        }
                      }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[0.625rem] text-muted-foreground">
                      Discount ({currency})
                    </span>
                    <Input
                      className="h-8 w-24"
                      inputMode="decimal"
                      value={line.discount}
                      disabled={submitting}
                      onChange={(event) => {
                        if (moneyInputPattern.test(event.target.value)) {
                          updateReplacement(line.product.id, { discount: event.target.value });
                        }
                      }}
                    />
                  </label>
                  <span className="ml-auto text-[0.625rem] text-muted-foreground">
                    Line total will be repriced by the server from current tax settings.
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
            Add the items the customer is taking in exchange.
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <div className="space-y-1">
          <label
            className="block text-[0.6875rem] font-medium text-muted-foreground"
            htmlFor="exchange-reason"
          >
            Reason
          </label>
          <select
            id="exchange-reason"
            className={cn(selectClassName, 'h-10 w-full')}
            value={reason}
            disabled={submitting}
            onChange={(event) => {
              setReason(event.target.value as SaleReturnReason);
              draftChanged();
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
            htmlFor="exchange-notes"
          >
            Notes <span className="font-normal">(optional)</span>
          </label>
          <Input
            id="exchange-notes"
            value={notes}
            maxLength={500}
            disabled={submitting}
            placeholder="Exchange context for the invoice trail…"
            onChange={(event) => {
              setNotes(event.target.value);
              draftChanged();
            }}
          />
        </div>
      </div>

      <div className="grid gap-2 rounded-xl border border-border/60 bg-secondary/25 px-3 py-2.5 text-xs sm:grid-cols-3">
        <div>
          <p className="text-[0.625rem] text-muted-foreground">Return credit</p>
          <p className="font-semibold tabular-nums">{formatCurrency(estimatedCredit, currency)}</p>
        </div>
        <div>
          <p className="text-[0.625rem] text-muted-foreground">Replacement total</p>
          <p className="font-semibold tabular-nums">{formatCurrency(replacementTotal, currency)}</p>
        </div>
        <div>
          <p className="text-[0.625rem] text-muted-foreground">Net settlement</p>
          <p
            className={cn(
              'font-semibold tabular-nums',
              difference.greaterThan(0)
                ? 'text-warning'
                : difference.lessThan(0)
                  ? 'text-success'
                  : 'text-foreground',
            )}
          >
            {settlementLabel}
          </p>
        </div>
      </div>

      <PaymentPanel
        currency={currency}
        total={replacementTotal}
        payments={payments}
        summary={paymentSummary}
        onAdd={addPayment}
        onUpdate={updatePayment}
        onRemove={removePayment}
        onCheckout={handleSubmit}
        submitting={submitting}
        checkoutError={error}
        disabled={selectedLines.length === 0}
        actionLabel="Complete exchange"
        busyLabel="Completing exchange…"
      />

      {calculationError ? (
        <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          {calculationError}
        </p>
      ) : null}

      {validationError ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {validationError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
          <TriangleAlert className="size-3.5 text-warning" aria-hidden="true" />
          Stock, refunds, credit note, and the replacement invoice all commit together.
        </p>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>
          Cancel exchange
        </Button>
      </div>
    </section>
  );
}
