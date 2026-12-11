import type { PaymentMethod } from '@retailflow/contracts';
import { formatMoney } from '@retailflow/contracts';
import Decimal from 'decimal.js';
import {
  Banknote,
  Coins,
  CreditCard,
  LoaderCircle,
  ReceiptText,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/format';
import type { PaymentSummary } from './payment-summary';
import type { PaymentDraft } from './use-checkout-draft';

const moneyInputPattern = /^\d{0,10}(?:\.\d{0,4})?$/;

const methodMeta: Record<PaymentMethod, { label: string; icon: typeof Banknote; hint: string }> = {
  CASH: { label: 'Cash', icon: Banknote, hint: 'Tendered and change' },
  UPI: { label: 'UPI', icon: Smartphone, hint: 'Reference optional' },
  CARD: { label: 'Card', icon: CreditCard, hint: 'Reference optional' },
  STORE_CREDIT: { label: 'Store credit', icon: Coins, hint: 'Customer credit balance' },
};

interface PaymentPanelProps {
  currency: string;
  total: string;
  payments: PaymentDraft[];
  summary: PaymentSummary;
  storeCreditBalance?: string;
  customerSelected?: boolean;
  onAdd: (method: PaymentMethod, amount: string) => void;
  onUpdate: (id: string, patch: Partial<Omit<PaymentDraft, 'id'>>) => void;
  onRemove: (id: string) => void;
  onCheckout: () => void;
  submitting: boolean;
  checkoutError: string | null;
  disabled?: boolean;
  actionLabel?: string;
  busyLabel?: string;
}

export function PaymentPanel({
  currency,
  total,
  payments,
  summary,
  storeCreditBalance = '0.0000',
  customerSelected = false,
  onAdd,
  onUpdate,
  onRemove,
  onCheckout,
  submitting,
  checkoutError,
  disabled = false,
  actionLabel,
  busyLabel,
}: PaymentPanelProps) {
  const amountAvailable = Number(summary.remaining) > 0 ? summary.remaining : total;
  const storeCreditTotal = payments
    .filter((payment) => payment.method === 'STORE_CREDIT')
    .reduce((sum, payment) => {
      try {
        return sum.plus(payment.amount || 0);
      } catch {
        return sum;
      }
    }, new Decimal(0));
  const creditExceeded = storeCreditTotal.greaterThan(storeCreditBalance);
  const canCheckout =
    !disabled &&
    !submitting &&
    Number(total) > 0 &&
    payments.length > 0 &&
    summary.normalized !== null &&
    summary.error === null &&
    !creditExceeded;

  function addPayment(method: PaymentMethod): void {
    if (method === 'STORE_CREDIT') {
      const available = Decimal.max(0, new Decimal(storeCreditBalance));
      const requested = new Decimal(Number(summary.remaining) > 0 ? summary.remaining : total);
      onAdd(method, formatMoney(Decimal.min(available, requested)));
      return;
    }

    onAdd(method, amountAvailable);
  }

  function handleAmountChange(payment: PaymentDraft, value: string): void {
    const patch: Partial<Omit<PaymentDraft, 'id'>> = { amount: value };
    if (payment.method === 'CASH' && payment.tenderedAmount === payment.amount) {
      patch.tenderedAmount = value;
    }
    onUpdate(payment.id, patch);
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wallet className="size-4 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold tracking-tight">Payment</h2>
        </div>
        {summary.normalized && summary.error === null ? (
          <Badge variant="success">Fully paid</Badge>
        ) : Number(summary.remaining) > 0 ? (
          <Badge variant="warning">{formatCurrency(summary.remaining, currency)} due</Badge>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(methodMeta) as PaymentMethod[]).map((method) => {
          const meta = methodMeta[method];
          const needsCustomer = method === 'STORE_CREDIT' && !customerSelected;
          const hasCredit = method === 'STORE_CREDIT' && Number(storeCreditBalance) <= 0;
          return (
            <Button
              key={method}
              type="button"
              variant="outline"
              size="sm"
              className="h-auto flex-col gap-1 py-2.5"
              onClick={() => addPayment(method)}
              disabled={
                disabled ||
                submitting ||
                Number(total) <= 0 ||
                needsCustomer ||
                (method === 'STORE_CREDIT' && hasCredit)
              }
              title={
                needsCustomer
                  ? 'Select a customer to use store credit'
                  : method === 'STORE_CREDIT' && hasCredit
                    ? 'This customer has no store credit'
                    : meta.hint
              }
            >
              <meta.icon className="size-4" aria-hidden="true" />
              {meta.label}
            </Button>
          );
        })}
      </div>

      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-[0.6875rem]">
        <span className="text-muted-foreground">Store credit available</span>
        <span className="font-mono font-medium">
          {customerSelected ? formatCurrency(storeCreditBalance, currency) : 'Select a customer'}
        </span>
      </div>

      {payments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border/80 bg-muted/30 px-3 py-2.5 text-center text-xs leading-5 text-muted-foreground">
          Choose a method to capture the exact total, then split it across methods if needed.
        </p>
      ) : (
        <ul className="space-y-2">
          {payments.map((payment) => {
            const meta = methodMeta[payment.method];
            let rowChange: string | null = null;
            try {
              const tendered = Number(payment.tenderedAmount || payment.amount);
              const amount = Number(payment.amount);
              if (Number.isFinite(tendered) && Number.isFinite(amount) && tendered >= amount) {
                rowChange = formatMoney(tendered - amount);
              }
            } catch {
              rowChange = null;
            }

            return (
              <li
                key={payment.id}
                className="space-y-2 rounded-xl border border-border/70 bg-background p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    <meta.icon className="size-3.5 text-primary" aria-hidden="true" />
                    {meta.label}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-6 text-muted-foreground hover:text-destructive"
                    onClick={() => onRemove(payment.id)}
                    aria-label={`Remove ${meta.label} payment`}
                    disabled={disabled || submitting}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                      Amount
                    </span>
                    <Input
                      value={payment.amount}
                      onChange={(event) => {
                        if (moneyInputPattern.test(event.target.value)) {
                          handleAmountChange(payment, event.target.value);
                        }
                      }}
                      onBlur={() => {
                        try {
                          handleAmountChange(payment, formatMoney(payment.amount || '0'));
                        } catch {
                          handleAmountChange(payment, formatMoney(0));
                        }
                      }}
                      inputMode="decimal"
                      className="h-8 text-xs"
                      disabled={disabled || submitting}
                    />
                  </label>

                  {payment.method === 'CASH' ? (
                    <label className="space-y-1">
                      <span className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                        Tendered
                      </span>
                      <Input
                        value={payment.tenderedAmount}
                        onChange={(event) => {
                          if (moneyInputPattern.test(event.target.value)) {
                            onUpdate(payment.id, { tenderedAmount: event.target.value });
                          }
                        }}
                        onBlur={() => {
                          try {
                            onUpdate(payment.id, {
                              tenderedAmount: formatMoney(
                                payment.tenderedAmount || payment.amount || '0',
                              ),
                            });
                          } catch {
                            onUpdate(payment.id, { tenderedAmount: payment.amount });
                          }
                        }}
                        inputMode="decimal"
                        className="h-8 text-xs"
                        disabled={disabled || submitting}
                      />
                    </label>
                  ) : payment.method === 'STORE_CREDIT' ? (
                    <div className="space-y-1">
                      <span className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                        Credit balance
                      </span>
                      <div className="flex h-8 items-center rounded-xl border border-border/70 bg-muted/30 px-2.5 font-mono text-xs">
                        {formatCurrency(storeCreditBalance, currency)}
                      </div>
                    </div>
                  ) : (
                    <label className="space-y-1">
                      <span className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                        Reference
                      </span>
                      <Input
                        value={payment.reference}
                        onChange={(event) =>
                          onUpdate(payment.id, { reference: event.target.value })
                        }
                        placeholder={payment.method === 'UPI' ? 'UPI ref' : 'Auth code'}
                        maxLength={120}
                        className="h-8 text-xs"
                        disabled={disabled || submitting}
                      />
                    </label>
                  )}
                </div>

                {payment.method === 'CASH' ? (
                  <div className="flex items-center justify-between text-[0.6875rem] text-muted-foreground">
                    <span>Change from tender</span>
                    <span className={rowChange ? 'font-medium text-success' : ''}>
                      {rowChange ? formatCurrency(rowChange, currency) : '—'}
                    </span>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/30 p-3 text-xs">
        <div className="flex items-center justify-between gap-2 text-muted-foreground">
          <span>Captured</span>
          <span className="font-mono">{formatCurrency(summary.paid, currency)}</span>
        </div>
        {Number(summary.remaining) > 0 ? (
          <div className="flex items-center justify-between gap-2 font-medium text-warning">
            <span>Remaining</span>
            <span className="font-mono">{formatCurrency(summary.remaining, currency)}</span>
          </div>
        ) : null}
        {Number(summary.overpaid) > 0 ? (
          <div className="flex items-center justify-between gap-2 font-medium text-warning">
            <span>Overpaid</span>
            <span className="font-mono">{formatCurrency(summary.overpaid, currency)}</span>
          </div>
        ) : null}
        {Number(summary.changeDue) > 0 ? (
          <div className="flex items-center justify-between gap-2 font-medium text-success">
            <span>Change due</span>
            <span className="font-mono">{formatCurrency(summary.changeDue, currency)}</span>
          </div>
        ) : null}
      </div>

      {summary.error ? (
        <p className="text-xs leading-5 text-muted-foreground">{summary.error}</p>
      ) : null}

      {creditExceeded ? (
        <p
          role="alert"
          className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs leading-5 text-warning"
        >
          Store credit used exceeds the customer&apos;s available balance of{' '}
          {formatCurrency(storeCreditBalance, currency)}.
        </p>
      ) : null}

      {checkoutError ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive"
        >
          {checkoutError}
        </p>
      ) : null}

      <Button
        type="button"
        size="lg"
        className="w-full"
        onClick={onCheckout}
        disabled={!canCheckout}
      >
        {submitting ? (
          <LoaderCircle className="animate-spin" aria-hidden="true" />
        ) : (
          <ReceiptText aria-hidden="true" />
        )}
        {submitting
          ? (busyLabel ?? 'Completing sale…')
          : (actionLabel ?? `Charge ${formatCurrency(total, currency)}`)}
      </Button>
    </div>
  );
}
