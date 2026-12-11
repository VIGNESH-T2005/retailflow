import {
  type CreateSaleExchangeRequest,
  type CreateSaleReturnRequest,
  type CreateSaleVoidRequest,
} from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Ban,
  Building2,
  History,
  LoaderCircle,
  ReceiptText,
  RotateCcw,
  TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageOrnament } from '@/components/ui/mandala';
import { PageHeader } from '@/components/ui/page-header';
import { useSession } from '@/features/auth/use-session';
import { useTaxSetting } from '@/features/pos/use-pos-queries';
import {
  approveSaleReturn,
  createSaleExchange,
  createSaleReturn,
  rejectSaleReturn,
  voidSale,
} from '@/features/returns/api';
import { CreditNoteDialog } from '@/features/returns/credit-note-dialog';
import { ExchangeBuilder } from '@/features/returns/exchange-builder';
import { ReturnBuilder } from '@/features/returns/return-builder';
import { ReturnsLedger } from '@/features/returns/returns-ledger';
import { VoidSaleDialog } from '@/features/returns/void-sale-dialog';
import {
  useCreditNote,
  useReturnableSales,
  useSaleExchanges,
  useSaleReturnable,
  useSaleReturns,
} from '@/features/returns/use-return-queries';
import { formatCurrency, formatDateTime, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

type SaleActionMode = 'RETURN' | 'EXCHANGE';

function newReturnKey(): string {
  return `return-${crypto.randomUUID()}`;
}

function newDecisionKey(): string {
  return `return-decision-${crypto.randomUUID()}`;
}

function newVoidKey(): string {
  return `void-${crypto.randomUUID()}`;
}

function newExchangeKey(): string {
  return `exchange-${crypto.randomUUID()}`;
}

export function ReturnsPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const [organizationId, setOrganizationId] = useState<string | undefined>();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedSaleId = searchParams.get('saleId') ?? undefined;
  const [createKey, setCreateKey] = useState<string | null>(null);
  const [exchangeKey, setExchangeKey] = useState<string | null>(null);
  const [voidKey, setVoidKey] = useState<string | null>(null);
  const [mode, setMode] = useState<SaleActionMode>('RETURN');
  const [voidDialogOpen, setVoidDialogOpen] = useState(false);
  const [creditNoteReturnId, setCreditNoteReturnId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const organizations = session.data?.organizations ?? [];
  const organization =
    organizations.find((entry) => entry.id === organizationId) ?? organizations[0];
  const canSell = organization?.permissions.includes('sale:create') ?? false;
  const canRefund = organization?.permissions.includes('sale:refund') ?? false;
  const canVoid = organization?.permissions.includes('sale:void') ?? false;
  const readableOrganizationId = canSell ? organization?.id : undefined;

  const sales = useReturnableSales(readableOrganizationId);
  const returns = useSaleReturns(readableOrganizationId);
  const returnable = useSaleReturnable(readableOrganizationId, selectedSaleId);
  const creditNote = useCreditNote(readableOrganizationId, creditNoteReturnId);
  const exchanges = useSaleExchanges(readableOrganizationId, selectedSaleId);
  const taxSetting = useTaxSetting(readableOrganizationId);

  const createMutation = useMutation({
    mutationFn: (variables: {
      saleId: string;
      idempotencyKey: string;
      input: CreateSaleReturnRequest;
    }) =>
      createSaleReturn(
        readableOrganizationId ?? '',
        variables.saleId,
        variables.idempotencyKey,
        variables.input,
      ),
    onSuccess: (saleReturn) => {
      setCreateKey(null);
      setActionError(null);
      setNotice(
        saleReturn.status === 'COMPLETED'
          ? `Return ${saleReturn.returnNumber} completed. ${formatCurrency(saleReturn.total, saleReturn.currency)} ${
              saleReturn.refundDestination === 'STORE_CREDIT'
                ? 'issued as store credit.'
                : 'refunded to the original tender.'
            }`
          : `Return ${saleReturn.returnNumber} recorded and waiting for manager approval.`,
      );

      if (saleReturn.creditNote) {
        setCreditNoteReturnId(saleReturn.id);
      }

      invalidateReturnQueries();
    },
    onError: (error) => {
      setNotice(null);
      setActionError(getErrorMessage(error));
    },
  });

  const approveMutation = useMutation({
    mutationFn: (variables: { saleReturnId: string; idempotencyKey: string }) =>
      approveSaleReturn(
        readableOrganizationId ?? '',
        variables.saleReturnId,
        variables.idempotencyKey,
      ),
    onSuccess: (saleReturn) => {
      setActionError(null);
      setNotice(
        `Return ${saleReturn.returnNumber} approved. ${formatCurrency(saleReturn.total, saleReturn.currency)} refunded and credit note ${saleReturn.creditNote?.creditNoteNumber ?? ''} issued.`,
      );
      setCreditNoteReturnId(saleReturn.id);
      invalidateReturnQueries();
    },
    onError: (error) => {
      setNotice(null);
      setActionError(getErrorMessage(error));
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (variables: { saleReturnId: string; idempotencyKey: string; reason: string }) =>
      rejectSaleReturn(
        readableOrganizationId ?? '',
        variables.saleReturnId,
        variables.idempotencyKey,
        variables.reason,
      ),
    onSuccess: (saleReturn) => {
      setActionError(null);
      setNotice(`Return ${saleReturn.returnNumber} rejected. No stock or money changed.`);
      invalidateReturnQueries();
    },
    onError: (error) => {
      setNotice(null);
      setActionError(getErrorMessage(error));
    },
  });

  const exchangeMutation = useMutation({
    mutationFn: (variables: {
      saleId: string;
      idempotencyKey: string;
      input: CreateSaleExchangeRequest;
    }) =>
      createSaleExchange(
        readableOrganizationId ?? '',
        variables.saleId,
        variables.idempotencyKey,
        variables.input,
      ),
    onSuccess: (exchange) => {
      setExchangeKey(null);
      setActionError(null);
      const settlement =
        exchange.settlementType === 'CUSTOMER_PAYS'
          ? `customer paid the ${formatCurrency(exchange.customerPaymentTotal, exchange.currency)} difference`
          : exchange.settlementType === 'STORE_REFUNDS'
            ? `${formatCurrency(exchange.storeRefundTotal, exchange.currency)} refunded to the customer`
            : 'the exchange settled evenly';
      setNotice(
        `Exchange ${exchange.exchangeNumber} completed. ${exchange.returnNumber} returned ${formatCurrency(exchange.returnTotal, exchange.currency)}; replacement ${exchange.replacementInvoiceNumber ?? 'sale'} billed ${formatCurrency(exchange.replacementTotal, exchange.currency)}; ${settlement}.`,
      );
      setCreditNoteReturnId(exchange.saleReturnId);
      invalidateReturnQueries();
    },
  });

  const voidMutation = useMutation({
    mutationFn: (variables: {
      saleId: string;
      idempotencyKey: string;
      input: CreateSaleVoidRequest;
    }) =>
      voidSale(
        readableOrganizationId ?? '',
        variables.saleId,
        variables.idempotencyKey,
        variables.input,
      ),
    onSuccess: (saleVoid) => {
      setVoidDialogOpen(false);
      setVoidKey(null);
      setActionError(null);
      setMode('RETURN');
      setSearchParams({});
      setCreateKey(null);
      setExchangeKey(null);
      setNotice(
        `Sale ${saleVoid.invoiceNumber ?? ''} voided as ${saleVoid.voidNumber}. ${formatCurrency(saleVoid.total, saleVoid.currency)} refunded and stock returned.`,
      );
      invalidateReturnQueries();
    },
  });

  function invalidateReturnQueries(): void {
    void queryClient.invalidateQueries({ queryKey: ['returns'] });
    void queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
    void queryClient.invalidateQueries({ queryKey: ['pos', 'recent'] });
    void queryClient.invalidateQueries({ queryKey: ['sales'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }

  function resetContext(): void {
    setSearchParams({});
    setCreateKey(null);
    setExchangeKey(null);
    setVoidKey(null);
    setMode('RETURN');
    setVoidDialogOpen(false);
    setCreditNoteReturnId(null);
    setActionError(null);
    setNotice(null);
    createMutation.reset();
    exchangeMutation.reset();
    voidMutation.reset();
  }

  function switchOrganization(nextOrganizationId: string): void {
    if (nextOrganizationId === organization?.id) {
      return;
    }

    setOrganizationId(nextOrganizationId);
    resetContext();
  }

  function selectSale(saleId: string): void {
    setSearchParams({ saleId });
    setCreateKey(null);
    setExchangeKey(null);
    setVoidKey(null);
    setMode('RETURN');
    setVoidDialogOpen(false);
    setActionError(null);
    setNotice(null);
    createMutation.reset();
    exchangeMutation.reset();
    voidMutation.reset();
  }

  function switchMode(nextMode: SaleActionMode): void {
    if (nextMode === mode) {
      return;
    }

    setMode(nextMode);
    setActionError(null);

    if (nextMode === 'EXCHANGE') {
      setCreateKey(null);
      createMutation.reset();
    } else {
      setExchangeKey(null);
      exchangeMutation.reset();
    }
  }

  function submitReturn(input: CreateSaleReturnRequest): void {
    if (!selectedSaleId) {
      return;
    }

    const idempotencyKey = createKey ?? newReturnKey();
    setCreateKey(idempotencyKey);
    createMutation.mutate({ saleId: selectedSaleId, idempotencyKey, input });
  }

  function submitExchange(input: CreateSaleExchangeRequest): void {
    if (!selectedSaleId) {
      return;
    }

    const idempotencyKey = exchangeKey ?? newExchangeKey();
    setExchangeKey(idempotencyKey);
    exchangeMutation.mutate({ saleId: selectedSaleId, idempotencyKey, input });
  }

  function openVoidDialog(): void {
    setVoidKey(null);
    voidMutation.reset();
    setVoidDialogOpen(true);
  }

  function closeVoidDialog(): void {
    if (voidMutation.isPending) {
      return;
    }

    setVoidDialogOpen(false);
    setVoidKey(null);
    voidMutation.reset();
  }

  function confirmVoid(input: CreateSaleVoidRequest): void {
    if (!selectedSaleId) {
      return;
    }

    const idempotencyKey = voidKey ?? newVoidKey();
    setVoidKey(idempotencyKey);
    voidMutation.mutate({ saleId: selectedSaleId, idempotencyKey, input });
  }

  function approveReturn(saleReturnId: string): void {
    setActionError(null);
    approveMutation.mutate({ saleReturnId, idempotencyKey: newDecisionKey() });
  }

  function rejectReturn(saleReturnId: string, reason: string): void {
    setActionError(null);
    rejectMutation.mutate({
      saleReturnId,
      idempotencyKey: newDecisionKey(),
      reason,
    });
  }

  const busyReturnId = approveMutation.isPending
    ? approveMutation.variables?.saleReturnId
    : rejectMutation.isPending
      ? rejectMutation.variables?.saleReturnId
      : null;

  if (!session.data) {
    return null;
  }

  if (organizations.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization yet"
        description="Ask an owner to add you to an organization before handling returns."
      />
    );
  }

  if (!canSell) {
    return (
      <EmptyState
        icon={RotateCcw}
        title="Returns are restricted"
        description="Your role does not include the sale:create permission."
      />
    );
  }

  const selectedSale = sales.data?.find((sale) => sale.id === selectedSaleId);
  const currency =
    returnable.data?.sale.currency ?? selectedSale?.currency ?? organization?.currency ?? 'INR';
  const taxSnapshot = taxSetting.data
    ? {
        standardRateBps: taxSetting.data.standardRateBps,
        reducedRateBps: taxSetting.data.reducedRateBps,
        pricesIncludeTax: taxSetting.data.pricesIncludeTax,
      }
    : null;

  // Remount the draft when the server's returnable snapshot changes so it can
  // never offer quantities or refunds that a completed return already used.
  const returnableSignature =
    returnable.data?.items
      .map((item) =>
        [
          item.saleItemId,
          item.returnedQuantity,
          item.pendingQuantity,
          item.returnableQuantity,
          item.refundedAmount,
        ].join(':'),
      )
      .join('|') ?? '';

  return (
    <div className="relative isolate space-y-5">
      <PageOrnament />

      <PageHeader
        eyebrow="Returns & refunds"
        title="Customer returns"
        description="Return sold lines against their invoice, refund the original tender, and issue a GST credit note."
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/80 p-3 shadow-[var(--elevation-soft)] sm:flex-row sm:flex-wrap sm:items-end">
        <div className="space-y-1">
          <label
            htmlFor="returns-organization"
            className="block text-[0.6875rem] font-medium text-muted-foreground"
          >
            Organization
          </label>
          <select
            id="returns-organization"
            className={cn(selectClassName, 'w-full sm:w-52')}
            value={organization?.id ?? ''}
            onChange={(event) => switchOrganization(event.target.value)}
            disabled={organizations.length < 2}
          >
            {organizations.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-[0.6875rem] leading-5 text-warning sm:ml-auto">
          Refunds follow the original payment split unless store credit is chosen. Restocked lines
          increase branch stock; write-offs do not.
        </div>
      </div>

      {notice ? (
        <p className="rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success">
          {notice}
        </p>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <ReceiptText className="size-4" aria-hidden="true" />
              Completed sales
            </h2>
            <p className="text-xs text-muted-foreground">
              Choose a sale to inspect its returnable lines.
            </p>
          </div>

          {sales.isPending ? (
            <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Loading sales…
            </div>
          ) : null}

          {sales.isError ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {getErrorMessage(sales.error)}
            </p>
          ) : null}

          {!sales.isPending && (sales.data?.length ?? 0) === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-3 py-8 text-center">
              <p className="text-sm font-medium">No completed sales</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Sales appear here after checkout.
              </p>
            </div>
          ) : null}

          <ul className="max-h-[34rem] space-y-1.5 overflow-y-auto pr-1">
            {sales.data?.map((sale) => (
              <li key={sale.id}>
                <button
                  type="button"
                  onClick={() => selectSale(sale.id)}
                  aria-pressed={selectedSaleId === sale.id}
                  className={cn(
                    'w-full rounded-xl border px-3 py-2.5 text-left transition-colors',
                    selectedSaleId === sale.id
                      ? 'border-primary/40 bg-primary/[0.06]'
                      : 'border-border/70 bg-card/60 hover:border-primary/25 hover:bg-secondary/40',
                  )}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate font-mono text-xs font-medium">
                        {sale.invoice?.invoiceNumber ?? 'No invoice'}
                      </span>
                      <span className="mt-0.5 block truncate text-[0.6875rem] text-muted-foreground">
                        {sale.customer?.name ?? 'Walk-in customer'} ·{' '}
                        {formatDateTime(sale.completedAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-xs font-semibold tabular-nums">
                        {formatCurrency(sale.total, sale.currency)}
                      </span>
                      <span className="block text-[0.625rem] text-muted-foreground">
                        {sale.items.length} line{sale.items.length === 1 ? '' : 's'}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className="min-w-0 space-y-4">
          {!selectedSaleId ? (
            <div className="grid min-h-64 place-items-center rounded-2xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
              <div>
                <History className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium">Select a sale to start a return</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  The original invoice snapshot sets the prices, discounts, and GST credited back.
                </p>
              </div>
            </div>
          ) : null}

          {selectedSaleId && returnable.isPending ? (
            <div className="flex items-center gap-2 rounded-2xl border border-border/80 bg-card px-4 py-10 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Loading returnable lines…
            </div>
          ) : null}

          {returnable.isError ? (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <span>{getErrorMessage(returnable.error)}</span>
              <Button variant="outline" size="sm" onClick={() => void returnable.refetch()}>
                Retry
              </Button>
            </div>
          ) : null}

          {returnable.data ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-0.5 shadow-sm"
                  role="group"
                  aria-label="After-sales action"
                >
                  <button
                    type="button"
                    onClick={() => switchMode('RETURN')}
                    aria-pressed={mode === 'RETURN'}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                      mode === 'RETURN'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Return
                  </button>
                  {canRefund ? (
                    <button
                      type="button"
                      onClick={() => switchMode('EXCHANGE')}
                      aria-pressed={mode === 'EXCHANGE'}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                        mode === 'EXCHANGE'
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                      Exchange
                    </button>
                  ) : null}
                </div>

                {canVoid ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={openVoidDialog}
                    className="text-destructive hover:border-destructive/35 hover:text-destructive"
                  >
                    <Ban aria-hidden="true" />
                    Void sale
                  </Button>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="tone-sand rounded-2xl border border-border/70 px-4 py-3">
                  <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
                    Sale total
                  </p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums">
                    {formatCurrency(returnable.data.sale.total, returnable.data.sale.currency)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {returnable.data.sale.invoiceNumber ?? 'No invoice'}
                  </p>
                </div>
                <div className="tone-leaf rounded-2xl border border-border/70 px-4 py-3">
                  <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
                    Refunded
                  </p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums">
                    {formatCurrency(
                      returnable.data.sale.refundedTotal,
                      returnable.data.sale.currency,
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">Completed returns</p>
                </div>
                <div className="tone-clay rounded-2xl border border-border/70 px-4 py-3">
                  <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
                    Refundable
                  </p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums">
                    {formatCurrency(
                      returnable.data.sale.refundableTotal,
                      returnable.data.sale.currency,
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">Before pending requests</p>
                </div>
              </div>

              {mode === 'EXCHANGE' && canRefund ? (
                <ExchangeBuilder
                  key={`exchange:${returnable.data.sale.id}:${returnableSignature}`}
                  organizationId={readableOrganizationId ?? ''}
                  returnable={returnable.data}
                  currency={currency}
                  taxSnapshot={taxSnapshot}
                  submitting={exchangeMutation.isPending}
                  error={exchangeMutation.isError ? getErrorMessage(exchangeMutation.error) : null}
                  onDraftChange={() => {
                    setExchangeKey(null);
                    if (exchangeMutation.isError) {
                      exchangeMutation.reset();
                    }
                  }}
                  onSubmit={submitExchange}
                  onCancel={() => switchMode('RETURN')}
                />
              ) : (
                <ReturnBuilder
                  key={`${returnable.data.sale.id}:${returnableSignature}`}
                  returnable={returnable.data}
                  currency={currency}
                  canAutoApprove={canRefund}
                  submitting={createMutation.isPending}
                  error={createMutation.isError ? getErrorMessage(createMutation.error) : null}
                  onDraftChange={() => {
                    setCreateKey(null);
                    if (createMutation.isError) {
                      createMutation.reset();
                    }
                  }}
                  onSubmit={submitReturn}
                />
              )}

              {exchanges.data && exchanges.data.length > 0 ? (
                <section className="space-y-2 rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
                      <ArrowLeftRight className="size-4 text-primary" aria-hidden="true" />
                      Exchange history
                    </h3>
                    <Badge variant="muted">{exchanges.data.length}</Badge>
                  </div>
                  <ul className="divide-y divide-border/70">
                    {exchanges.data.map((exchange) => (
                      <li
                        key={exchange.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs first:pt-0 last:pb-0"
                      >
                        <span className="font-mono font-medium">{exchange.exchangeNumber}</span>
                        <span className="text-muted-foreground">
                          {exchange.returnNumber} →{' '}
                          {exchange.replacementInvoiceNumber ?? 'replacement sale'}
                        </span>
                        <Badge
                          variant={
                            exchange.settlementType === 'CUSTOMER_PAYS'
                              ? 'warning'
                              : exchange.settlementType === 'STORE_REFUNDS'
                                ? 'success'
                                : 'muted'
                          }
                          className="text-[0.625rem]"
                        >
                          {exchange.settlementType === 'CUSTOMER_PAYS'
                            ? `Customer paid ${formatCurrency(exchange.customerPaymentTotal, exchange.currency)}`
                            : exchange.settlementType === 'STORE_REFUNDS'
                              ? `Refunded ${formatCurrency(exchange.storeRefundTotal, exchange.currency)}`
                              : 'Even exchange'}
                        </Badge>
                        <span className="ml-auto text-[0.6875rem] text-muted-foreground">
                          {formatDateTime(exchange.completedAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <ReturnsLedger
        returns={returns.data}
        loading={returns.isPending}
        error={returns.error}
        canApprove={canRefund}
        busyReturnId={busyReturnId ?? null}
        actionError={actionError}
        onApprove={approveReturn}
        onReject={rejectReturn}
        onViewCreditNote={setCreditNoteReturnId}
        onRetry={() => void returns.refetch()}
      />

      {creditNoteReturnId && creditNote.isPending ? (
        <div className="fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground shadow-lg">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Loading credit note…
        </div>
      ) : null}

      {creditNoteReturnId && creditNote.isError ? (
        <div className="fixed right-4 bottom-4 z-40 flex items-center gap-3 rounded-xl border border-destructive/25 bg-card px-3 py-2 text-xs text-destructive shadow-lg">
          <TriangleAlert className="size-4" aria-hidden="true" />
          {getErrorMessage(creditNote.error)}
          <Button variant="outline" size="sm" onClick={() => void creditNote.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {creditNote.data ? (
        <CreditNoteDialog
          creditNote={creditNote.data}
          onClose={() => setCreditNoteReturnId(null)}
        />
      ) : null}

      {voidDialogOpen && returnable.data ? (
        <VoidSaleDialog
          returnable={returnable.data}
          currency={currency}
          submitting={voidMutation.isPending}
          error={voidMutation.isError ? getErrorMessage(voidMutation.error) : null}
          onConfirm={confirmVoid}
          onClose={closeVoidDialog}
        />
      ) : null}

      {!canRefund ? (
        <p className="px-1 text-center text-[0.6875rem] text-muted-foreground">
          Your role can request returns. A manager or owner must approve them before refunds are
          issued.
        </p>
      ) : null}
    </div>
  );
}
