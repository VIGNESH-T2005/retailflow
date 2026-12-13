import type {
  Payable,
  PayableFilter,
  RecordSupplierPaymentRequest,
  SupplierPayment,
  SupplierPaymentMethod,
} from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  HandCoins,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mandala, PageOrnament } from '@/components/ui/mandala';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { TablePagination } from '@/components/ui/table-pagination';
import { Textarea } from '@/components/ui/textarea';
import { useSession } from '@/features/auth/use-session';
import { recordSupplierPayment, voidSupplierPayment } from '@/features/payables/api';
import {
  usePayables,
  useSupplierOutstandingPayables,
  useSupplierPayments,
} from '@/features/payables/use-payables-queries';
import { useSuppliers } from '@/features/purchasing/use-purchasing-queries';
import {
  DEFAULT_CURRENCY,
  formatCurrency,
  formatDate,
  formatDateTime,
  getErrorMessage,
} from '@/lib/format';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 10;
const PAYMENT_PAGE_SIZE = 8;

const selectClassName =
  'h-10 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

const paymentMethodLabels: Record<SupplierPaymentMethod, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
  CARD: 'Card',
};

function todayInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function payableStatusBadge(status: Payable['status']): ReactNode {
  if (status === 'PAID') {
    return <Badge variant="success">Paid</Badge>;
  }
  if (status === 'OVERDUE') {
    return <Badge variant="destructive">Overdue</Badge>;
  }
  if (status === 'PARTIALLY_PAID') {
    return <Badge variant="warning">Partially paid</Badge>;
  }

  return <Badge variant="outline">Open</Badge>;
}

function amountValue(value: string | undefined): number {
  const parsed = Number.parseFloat(value ?? '0');
  return Number.isFinite(parsed) ? parsed : 0;
}

export function PayablesPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const canRead = organization?.permissions.includes('purchase:read') ?? false;
  const canPay = organization?.permissions.includes('supplier:pay') ?? false;
  const currency = organization?.currency ?? DEFAULT_CURRENCY;
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<PayableFilter | ''>('');
  const [supplierId, setSupplierId] = useState('');
  const [query, setQuery] = useState('');
  const [paymentTarget, setPaymentTarget] = useState<Payable | null>(null);
  const [voidTarget, setVoidTarget] = useState<SupplierPayment | null>(null);

  const search = query.trim();
  const readableOrganizationId = canRead ? organizationId : undefined;
  const payables = usePayables(readableOrganizationId, {
    page,
    pageSize: PAGE_SIZE,
    ...(status ? { status } : {}),
    ...(supplierId ? { supplierId } : {}),
    ...(search ? { q: search } : {}),
  });
  const suppliers = useSuppliers(readableOrganizationId, '');
  const payments = useSupplierPayments(readableOrganizationId, {
    page: 1,
    pageSize: PAYMENT_PAGE_SIZE,
    ...(supplierId ? { supplierId } : {}),
  });

  const summary = payables.data?.summary;
  const total = payables.data?.meta.total ?? 0;
  const supplierRows = payables.data?.data ?? [];

  function resetFilters(): void {
    setStatus('');
    setSupplierId('');
    setQuery('');
    setPage(1);
  }

  function refreshAll(): void {
    void payables.refetch();
    void payments.refetch();
    void suppliers.refetch();
  }

  function handleRecorded(): void {
    setPaymentTarget(null);
    void queryClient.invalidateQueries({ queryKey: ['payables'] });
  }

  function handleVoided(): void {
    setVoidTarget(null);
    void queryClient.invalidateQueries({ queryKey: ['payables'] });
  }

  if (!session.data) {
    return null;
  }

  if (!organization) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization yet"
        description="Ask an owner to add you to an organization before reviewing payables."
      />
    );
  }

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Payables"
          title="Supplier payables"
          description="Track supplier invoice balances, due dates, and payment history."
        />
        <EmptyState
          icon={ShieldCheck}
          title="Payables access required"
          description="Your role does not include the purchase:read permission."
        />
      </div>
    );
  }

  return (
    <div className="relative isolate space-y-5">
      <PageOrnament />

      <PageHeader
        eyebrow="Payables"
        title="Supplier payables"
        description="Outstanding supplier invoices, due dates, and append-only payment history."
        actions={
          <Button variant="outline" onClick={refreshAll} disabled={payables.isFetching}>
            <RefreshCw
              className={payables.isFetching ? 'animate-spin' : undefined}
              aria-hidden="true"
            />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/80 p-3 shadow-[var(--elevation-soft)] sm:flex-row sm:flex-wrap sm:items-end">
        <div className="min-w-0 flex-1 space-y-1">
          <Label htmlFor="payables-search">Search</Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="payables-search"
              className="pl-9"
              placeholder="Invoice number or supplier"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="payables-status">Status</Label>
          <select
            id="payables-status"
            className={cn(selectClassName, 'w-full sm:w-44')}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as PayableFilter | '');
              setPage(1);
            }}
          >
            <option value="">All invoices</option>
            <option value="OUTSTANDING">Outstanding</option>
            <option value="OVERDUE">Overdue</option>
            <option value="PAID">Paid</option>
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="payables-supplier">Supplier</Label>
          <select
            id="payables-supplier"
            className={cn(selectClassName, 'w-full sm:w-56')}
            value={supplierId}
            onChange={(event) => {
              setSupplierId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All suppliers</option>
            {(suppliers.data ?? []).map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </select>
        </div>

        <Button type="button" variant="ghost" onClick={resetFilters}>
          Clear filters
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryTile
          tone="sand"
          label="Outstanding"
          value={summary ? formatCurrency(summary.outstanding, currency) : '—'}
          hint={summary ? `${summary.invoiceCount} invoices await payment` : 'Across all suppliers'}
          icon={<Wallet className="size-4" aria-hidden="true" />}
        />
        <SummaryTile
          tone="clay"
          label="Overdue"
          value={summary ? formatCurrency(summary.overdue, currency) : '—'}
          hint={summary ? `${summary.overdueCount} past due date` : 'Past the agreed due date'}
          icon={<AlertTriangle className="size-4" aria-hidden="true" />}
        />
        <SummaryTile
          tone="leaf"
          label="Paid to suppliers"
          value={summary ? formatCurrency(summary.paid, currency) : '—'}
          hint="Active allocations, net of voids"
          icon={<CheckCircle2 className="size-4" aria-hidden="true" />}
        />
      </div>

      <Card className="relative isolate gap-0 overflow-hidden py-0">
        <Mandala className="pointer-events-none absolute -top-24 -right-20 size-64 text-gold opacity-[0.045]" />
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-gold to-success"
        />
        <CardHeader className="px-5 pt-5">
          <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
            Vendor balances
          </p>
          <CardTitle className="flex items-center gap-2 font-display text-xl">
            <CircleDollarSign className="size-4" aria-hidden="true" />
            Payable invoices
          </CardTitle>
          <CardDescription>
            Balances are derived from each invoice total minus non-voided payment allocations.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <PaymentError error={payables.error} retry={() => void payables.refetch()} />
          {payables.isPending ? <TableLoading label="Loading payables…" /> : null}
          {!payables.isPending && supplierRows.length === 0 ? (
            <div className="px-5 pb-5">
              <EmptyState
                icon={Wallet}
                title="No payables match these filters"
                description="Record a supplier invoice from a received purchase order to create a payable."
              />
            </div>
          ) : null}
          {supplierRows.length > 0 ? (
            <div
              className="overflow-x-auto"
              role="region"
              aria-label="Supplier payable invoices"
              tabIndex={0}
            >
              <table className="w-full min-w-[62rem] text-sm">
                <thead>
                  <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                    <th scope="col" className="px-5 py-2.5 font-bold">
                      Invoice
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-bold">
                      Supplier
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-bold">
                      Invoice date
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-bold">
                      Due date
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-bold">
                      Total
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-bold">
                      Paid
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-right font-bold">
                      Balance
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-bold">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {supplierRows.map((payable) => (
                    <tr key={payable.supplierInvoiceId} className="hover:bg-secondary/25">
                      <td className="px-5 py-3">
                        <p className="font-mono text-sm font-medium">
                          {payable.supplierInvoiceNumber}
                        </p>
                        <p className="text-[0.6875rem] text-muted-foreground">
                          Recorded {formatDateTime(payable.createdAt, timeZone)}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium">{payable.supplier.name}</p>
                        <p className="text-[0.6875rem] text-muted-foreground">{payable.currency}</p>
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap text-muted-foreground">
                        {formatDate(payable.invoiceDate, timeZone)}
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap">
                        {payable.dueDate ? (
                          <>
                            <span className="text-muted-foreground">
                              {formatDate(payable.dueDate, timeZone)}
                            </span>
                            {payable.status === 'OVERDUE' ? (
                              <span className="block font-medium text-destructive">
                                {payable.daysOverdue} day
                                {payable.daysOverdue === 1 ? '' : 's'} overdue
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-muted-foreground">No due date</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                        {formatCurrency(payable.total, payable.currency)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-muted-foreground tabular-nums">
                        {formatCurrency(payable.amountPaid, payable.currency)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-semibold tabular-nums">
                        {formatCurrency(payable.balanceDue, payable.currency)}
                      </td>
                      <td className="px-3 py-3">{payableStatusBadge(payable.status)}</td>
                      <td className="px-5 py-3 text-right">
                        {canPay && payable.status !== 'PAID' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setPaymentTarget(payable)}
                          >
                            <HandCoins aria-hidden="true" />
                            Record payment
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
        <TablePagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onPageChange={setPage}
          isFetching={payables.isFetching}
          itemLabel="payable invoices"
        />
      </Card>

      <Card className="relative isolate overflow-hidden">
        <Mandala className="pointer-events-none absolute -bottom-24 -left-20 size-64 text-primary opacity-[0.04]" />
        <CardHeader>
          <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
            Payment ledger
          </p>
          <CardTitle className="flex items-center gap-2 font-display text-xl">
            <Banknote className="size-4" aria-hidden="true" />
            Recent supplier payments
          </CardTitle>
          <CardDescription>
            Payments are append-only. Voiding keeps the original row and restores the invoice
            balance.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <PaymentError error={payments.error} retry={() => void payments.refetch()} />
          {payments.isPending ? <TableLoading label="Loading payments…" /> : null}
          {!payments.isPending && (payments.data?.data.length ?? 0) === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <p className="text-sm font-medium">No supplier payments yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Record a payment against an outstanding invoice above.
              </p>
            </div>
          ) : null}
          {payments.data?.data.map((payment) => (
            <div
              key={payment.id}
              className="flex flex-col gap-3 rounded-xl border border-border/60 bg-card/60 px-3.5 py-3 transition-colors hover:bg-secondary/30 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono text-sm font-semibold">{payment.paymentNumber}</p>
                  <Badge variant={payment.status === 'VOIDED' ? 'destructive' : 'success'}>
                    {payment.status === 'VOIDED' ? 'Voided' : 'Recorded'}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {paymentMethodLabels[payment.method]}
                    {payment.reference ? ` · ${payment.reference}` : ''}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {payment.supplier.name} · {formatDate(payment.paymentDate, timeZone)} ·{' '}
                  {payment.allocations.length} invoice
                  {payment.allocations.length === 1 ? '' : 's'} · by {payment.createdBy.displayName}
                </p>
                {payment.void ? (
                  <p className="mt-0.5 text-xs text-destructive">
                    Voided {formatDateTime(payment.void.voidedAt, timeZone)} by{' '}
                    {payment.void.voidedBy.displayName} · {payment.void.reason}
                  </p>
                ) : null}
                {payment.notes ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">{payment.notes}</p>
                ) : null}
              </div>
              <div className="flex items-center gap-3 sm:shrink-0">
                <span className="font-display text-lg font-semibold tabular-nums">
                  {formatCurrency(payment.amount, payment.currency)}
                </span>
                {canPay && payment.status === 'RECORDED' ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setVoidTarget(payment)}
                  >
                    <XCircle aria-hidden="true" />
                    Void
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
          {payments.data && payments.data.meta.total > payments.data.data.length ? (
            <p className="text-xs text-muted-foreground">
              Showing {payments.data.data.length} of {payments.data.meta.total} payments.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {paymentTarget ? (
        <RecordPaymentDialog
          organizationId={organization.id}
          payable={paymentTarget}
          timeZone={timeZone}
          onClose={() => setPaymentTarget(null)}
          onRecorded={handleRecorded}
        />
      ) : null}

      {voidTarget ? (
        <VoidPaymentDialog
          organizationId={organization.id}
          payment={voidTarget}
          timeZone={timeZone}
          onClose={() => setVoidTarget(null)}
          onVoided={handleVoided}
        />
      ) : null}
    </div>
  );
}

function SummaryTile({
  tone,
  label,
  value,
  hint,
  icon,
}: {
  tone: 'sand' | 'leaf' | 'clay';
  label: string;
  value: string;
  hint: string;
  icon: ReactNode;
}) {
  const toneClass = tone === 'sand' ? 'tone-sand' : tone === 'leaf' ? 'tone-leaf' : 'tone-clay';

  return (
    <div className={cn('rounded-2xl border border-border/70 px-4 py-3', toneClass)}>
      <div className="flex items-center gap-2 text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
        {icon}
        {label}
      </div>
      <p className="mt-1 font-display text-2xl font-semibold tracking-tight tabular-nums">
        {value}
      </p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function TableLoading({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 px-5 py-8 text-sm text-muted-foreground">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}

function PaymentError({ error, retry }: { error: unknown; retry: () => void }) {
  if (!error) {
    return null;
  }

  return (
    <div className="mx-5 flex flex-col gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
      <span>{getErrorMessage(error)}</span>
      <Button variant="outline" size="sm" onClick={retry}>
        <RefreshCw aria-hidden="true" />
        Retry
      </Button>
    </div>
  );
}

function RecordPaymentDialog({
  organizationId,
  payable,
  timeZone,
  onClose,
  onRecorded,
}: {
  organizationId: string;
  payable: Payable;
  timeZone: string;
  onClose: () => void;
  onRecorded: () => void;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [paymentDate, setPaymentDate] = useState(() => todayInTimeZone(timeZone));
  const [method, setMethod] = useState<SupplierPaymentMethod>('BANK_TRANSFER');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>(() => ({
    [payable.supplierInvoiceId]: payable.balanceDue,
  }));
  const [error, setError] = useState<string | null>(null);

  const outstanding = useSupplierOutstandingPayables(organizationId, payable.supplier.id);
  const invoices = (outstanding.data?.data ?? []).filter(
    (invoice) => invoice.currency === payable.currency,
  );
  const total = invoices.reduce(
    (sum, invoice) => sum + amountValue(amounts[invoice.supplierInvoiceId]),
    0,
  );

  const mutation = useMutation({
    mutationFn: (input: RecordSupplierPaymentRequest) =>
      recordSupplierPayment(organizationId, idempotencyKey, input),
    onSuccess: onRecorded,
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    const allocations: RecordSupplierPaymentRequest['allocations'] = [];
    for (const invoice of invoices) {
      const raw = amounts[invoice.supplierInvoiceId]?.trim() ?? '';
      if (!raw) {
        continue;
      }
      if (!/^\d+(?:\.\d{1,4})?$/.test(raw)) {
        setError(
          `Enter a valid amount for ${invoice.supplierInvoiceNumber} with up to 4 decimal places.`,
        );
        return;
      }
      const value = Number(raw);
      if (value <= 0) {
        continue;
      }
      if (value > Number(invoice.balanceDue) + 0.00005) {
        setError(
          `The amount for ${invoice.supplierInvoiceNumber} exceeds its ${formatCurrency(
            invoice.balanceDue,
            invoice.currency,
          )} balance.`,
        );
        return;
      }
      allocations.push({
        supplierInvoiceId: invoice.supplierInvoiceId,
        amount: raw,
      });
    }

    if (allocations.length === 0) {
      setError('Enter a payment amount for at least one invoice.');
      return;
    }

    mutation.mutate({
      supplierId: payable.supplier.id,
      paymentDate,
      method,
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      allocations,
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Record payment · ${payable.supplier.name}`}
      description="Allocate the amount across one or more outstanding invoices. The payment total is the sum of allocations."
      size="lg"
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="record-supplier-payment" disabled={mutation.isPending}>
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : null}
            Record {formatCurrency(total, payable.currency)}
          </Button>
        </div>
      }
    >
      <form id="record-supplier-payment" className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="supplier-payment-date">Payment date</Label>
            <Input
              id="supplier-payment-date"
              type="date"
              value={paymentDate}
              max={todayInTimeZone(timeZone)}
              onChange={(event) => setPaymentDate(event.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="supplier-payment-method">Method</Label>
            <select
              id="supplier-payment-method"
              className={cn(selectClassName, 'w-full')}
              value={method}
              onChange={(event) => setMethod(event.target.value as SupplierPaymentMethod)}
            >
              {(Object.keys(paymentMethodLabels) as SupplierPaymentMethod[]).map((value) => (
                <option key={value} value={value}>
                  {paymentMethodLabels[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="supplier-payment-reference">Reference</Label>
            <Input
              id="supplier-payment-reference"
              placeholder="UTR, cheque number, or receipt reference"
              value={reference}
              maxLength={120}
              onChange={(event) => setReference(event.target.value)}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="supplier-payment-notes">Notes</Label>
            <Textarea
              id="supplier-payment-notes"
              placeholder="Optional note for the payment ledger"
              value={notes}
              maxLength={500}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-[0.1em] text-muted-foreground uppercase">
              Invoice allocations
            </p>
            <span className="text-xs text-muted-foreground">Payment total</span>
          </div>

          {outstanding.isPending ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Loading outstanding invoices…
            </div>
          ) : null}
          {outstanding.error ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {getErrorMessage(outstanding.error)}
            </p>
          ) : null}
          {!outstanding.isPending && invoices.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">
              No outstanding invoices remain for this supplier.
            </p>
          ) : null}
          {invoices.map((invoice) => (
            <div
              key={invoice.supplierInvoiceId}
              className="flex flex-col gap-2 rounded-lg border border-border/60 bg-card px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-mono text-sm font-medium">{invoice.supplierInvoiceNumber}</p>
                <p className="text-xs text-muted-foreground">
                  Balance {formatCurrency(invoice.balanceDue, invoice.currency)}
                  {invoice.dueDate ? ` · due ${formatDate(invoice.dueDate, timeZone)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor={`allocation-${invoice.supplierInvoiceId}`} className="sr-only">
                  Amount for {invoice.supplierInvoiceNumber}
                </Label>
                <Input
                  id={`allocation-${invoice.supplierInvoiceId}`}
                  className="h-9 w-36 text-right font-mono tabular-nums"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amounts[invoice.supplierInvoiceId] ?? ''}
                  onChange={(event) =>
                    setAmounts((current) => ({
                      ...current,
                      [invoice.supplierInvoiceId]: event.target.value,
                    }))
                  }
                />
              </div>
            </div>
          ))}

          <div className="flex items-center justify-between border-t border-border/60 pt-2 text-sm">
            <span className="text-muted-foreground">Total payment</span>
            <span className="font-display text-lg font-semibold tabular-nums">
              {formatCurrency(total, payable.currency)}
            </span>
          </div>
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function VoidPaymentDialog({
  organizationId,
  payment,
  timeZone,
  onClose,
  onVoided,
}: {
  organizationId: string;
  payment: SupplierPayment;
  timeZone: string;
  onClose: () => void;
  onVoided: () => void;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (voidReason: string) =>
      voidSupplierPayment(organizationId, payment.id, idempotencyKey, { reason: voidReason }),
    onSuccess: onVoided,
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError('Provide a reason of at least 3 characters for voiding this payment.');
      return;
    }

    mutation.mutate(trimmed);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Void ${payment.paymentNumber}`}
      description="Voiding keeps the payment and its allocations in history and restores the invoice balances."
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="void-supplier-payment"
            variant="destructive"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : null}
            Void payment
          </Button>
        </div>
      }
    >
      <form id="void-supplier-payment" className="space-y-4" onSubmit={handleSubmit}>
        <div className="space-y-1 rounded-xl border border-border/70 bg-muted/20 px-3.5 py-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Supplier</span>
            <span className="font-medium">{payment.supplier.name}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Payment date</span>
            <span>{formatDate(payment.paymentDate, timeZone)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Amount</span>
            <span className="font-mono font-semibold tabular-nums">
              {formatCurrency(payment.amount, payment.currency)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Invoices</span>
            <span className="text-right text-xs">
              {payment.allocations.map((allocation) => allocation.supplierInvoiceNumber).join(', ')}
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="void-supplier-payment-reason">Reason</Label>
          <Textarea
            id="void-supplier-payment-reason"
            placeholder="Why is this payment being voided?"
            value={reason}
            minLength={3}
            maxLength={500}
            required
            onChange={(event) => setReason(event.target.value)}
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
