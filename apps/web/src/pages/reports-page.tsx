import type { DayCloseSummary, DayReport } from '@retailflow/contracts';
import Decimal from 'decimal.js';
import {
  ArrowLeftRight,
  Ban,
  CalendarDays,
  CircleCheck,
  Download,
  IndianRupee,
  Landmark,
  LoaderCircle,
  LockKeyhole,
  ReceiptText,
  RotateCcw,
  ShieldAlert,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { useSession } from '@/features/auth/use-session';
import { useBranches } from '@/features/pos/use-pos-queries';
import { downloadReportCsv } from '@/features/reports/api';
import {
  formatBusinessDate,
  gstSchemeLabel,
  sumTax,
  sumTenderNet,
  tenderLabels,
  todayKey,
  varianceState,
} from '@/features/reports/helpers';
import {
  useCreateDayClose,
  useDayCloses,
  useDayReport,
} from '@/features/reports/use-report-queries';
import { formatCurrency, formatDateTime, formatQuantity, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

const moneyInputPattern = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,4})?$/;

function varianceClassName(value: string): string {
  const state = varianceState(value);

  if (state === 'over') {
    return 'text-success';
  }

  if (state === 'short') {
    return 'text-destructive';
  }

  return 'text-muted-foreground';
}

function TenderTable({ report, currency }: { report: DayReport; currency: string }) {
  const totalNet = sumTenderNet(report.tenders);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[30rem] text-sm">
        <thead>
          <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">Tender</th>
            <th className="px-3 py-2.5 text-right font-bold">Captured</th>
            <th className="px-3 py-2.5 text-right font-bold">Refunded</th>
            <th className="px-3 py-2.5 text-right font-bold">Net</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {report.tenders.map((tender) => (
            <tr key={tender.method} className="transition-colors hover:bg-secondary/35">
              <td className="px-3 py-3 font-medium">{tenderLabels[tender.method]}</td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(tender.captured, currency)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(tender.refunded, currency)}
              </td>
              <td
                className={cn(
                  'px-3 py-3 text-right font-semibold tabular-nums',
                  varianceClassName(tender.net),
                )}
              >
                {formatCurrency(tender.net, currency)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border text-sm">
            <td className="px-3 py-3 font-semibold">Net collections</td>
            <td className="px-3 py-3 text-right text-muted-foreground tabular-nums">—</td>
            <td className="px-3 py-3 text-right text-muted-foreground tabular-nums">—</td>
            <td className="px-3 py-3 text-right font-bold tabular-nums">
              {formatCurrency(totalNet.toFixed(4), currency)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function GstTable({ report, currency }: { report: DayReport; currency: string }) {
  if (report.taxes.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-xs text-muted-foreground">
        No taxable sales were recorded on this business day.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">GST rate</th>
            <th className="px-3 py-2.5 font-bold">Scheme</th>
            <th className="px-3 py-2.5 text-right font-bold">Taxable value</th>
            <th className="px-3 py-2.5 text-right font-bold">CGST</th>
            <th className="px-3 py-2.5 text-right font-bold">SGST</th>
            <th className="px-3 py-2.5 text-right font-bold">IGST</th>
            <th className="px-3 py-2.5 text-right font-bold">Tax</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {report.taxes.map((row) => (
            <tr
              key={`${row.taxRateBps}:${row.scheme}`}
              className="transition-colors hover:bg-secondary/35"
            >
              <td className="px-3 py-3 font-medium tabular-nums">
                {(row.taxRateBps / 100).toFixed(2)}%
              </td>
              <td className="px-3 py-3">
                <Badge variant={row.scheme === 'INTER_STATE' ? 'warning' : 'secondary'}>
                  {gstSchemeLabel(row.scheme)}
                </Badge>
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(row.taxableAmount, currency)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(row.cgst, currency)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(row.sgst, currency)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(row.igst, currency)}
              </td>
              <td className="px-3 py-3 text-right font-semibold tabular-nums">
                {formatCurrency(row.taxAmount, currency)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border text-sm">
            <td className="px-3 py-3 font-semibold" colSpan={2}>
              Net GST
            </td>
            <td className="px-3 py-3 text-right font-semibold tabular-nums">
              {formatCurrency(
                report.taxes
                  .reduce((total, row) => total.plus(row.taxableAmount), new Decimal(0))
                  .toFixed(4),
                currency,
              )}
            </td>
            <td className="px-3 py-3" colSpan={3} />
            <td className="px-3 py-3 text-right font-bold tabular-nums">
              {formatCurrency(sumTax(report.taxes).toFixed(4), currency)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function AfterSalesPanel({ report, currency }: { report: DayReport; currency: string }) {
  const refunded = new Decimal(report.returns.refundTotal).plus(report.voids.refundTotal);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <RotateCcw className="size-4 text-primary" aria-hidden="true" />
            After-sales activity
          </CardTitle>
          <CardDescription>
            Returns, voids and exchanges reconciled against this business day
          </CardDescription>
        </div>
        {report.pendingReturnCount > 0 ? (
          <Badge variant="warning" className="shrink-0">
            {report.pendingReturnCount} awaiting approval
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-border bg-card/70 p-4">
            <p className="flex items-center gap-1.5 text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Returns
            </p>
            <p className="mt-2 font-display text-xl font-semibold tabular-nums">
              {formatCurrency(report.returns.total, currency)}
            </p>
            <p className="mt-1 text-[0.6875rem] text-muted-foreground">
              {report.returns.count} {report.returns.count === 1 ? 'return' : 'returns'} ·{' '}
              {formatCurrency(report.returns.refundTotal, currency)} refunded
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card/70 p-4">
            <p className="flex items-center gap-1.5 text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              <Ban className="size-3.5" aria-hidden="true" />
              Voids
            </p>
            <p className="mt-2 font-display text-xl font-semibold tabular-nums">
              {formatCurrency(report.voids.total, currency)}
            </p>
            <p className="mt-1 text-[0.6875rem] text-muted-foreground">
              {report.voids.count} {report.voids.count === 1 ? 'void' : 'voids'} ·{' '}
              {formatCurrency(report.voids.refundTotal, currency)} refunded
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card/70 p-4">
            <p className="flex items-center gap-1.5 text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              <ArrowLeftRight className="size-3.5" aria-hidden="true" />
              Exchanges
            </p>
            <p className="mt-2 font-display text-xl font-semibold tabular-nums">
              {report.exchanges.count}
            </p>
            <p className="mt-1 text-[0.6875rem] text-muted-foreground">
              {formatCurrency(report.exchanges.returnTotal, currency)} returned ·{' '}
              {formatCurrency(report.exchanges.replacementTotal, currency)} replaced
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card/70 p-4">
            <p className="flex items-center gap-1.5 text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              <ReceiptText className="size-3.5" aria-hidden="true" />
              Operating expenses
            </p>
            <p className="mt-2 font-display text-xl font-semibold tabular-nums">
              {formatCurrency(report.expenses?.total ?? '0', currency)}
            </p>
            <p className="mt-1 text-[0.6875rem] text-muted-foreground">
              {report.expenses?.count ?? 0} recorded ·{' '}
              {formatCurrency(report.expenses?.cashTotal ?? '0', currency)} cash
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
          <span className="text-muted-foreground">
            Refunds issued from this day’s returns and voids
          </span>
          <span className="font-semibold tabular-nums">
            {formatCurrency(refunded.toFixed(4), currency)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function DayClosePanel({
  organizationId,
  branchId,
  branchName,
  date,
  expectedCash,
  currency,
  timeZone,
  existingClose,
  isLoading,
}: {
  organizationId: string;
  branchId: string;
  branchName: string;
  date: string;
  expectedCash: string;
  currency: string;
  timeZone: string;
  existingClose: DayCloseSummary | undefined;
  isLoading: boolean;
}) {
  const closeMutation = useCreateDayClose(organizationId);
  const [countedCash, setCountedCash] = useState('');
  const [notes, setNotes] = useState('');
  const [attempt, setAttempt] = useState<{ key: string; signature: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const trimmedCounted = countedCash.trim();
  const countedValid = moneyInputPattern.test(trimmedCounted);
  const expected = new Decimal(expectedCash);
  const counted = countedValid ? new Decimal(trimmedCounted) : null;
  const variance = counted ? counted.minus(expected) : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (!countedValid) {
      setError('Enter a non-negative cash amount with up to 4 decimal places.');
      return;
    }

    const input = {
      branchId,
      businessDate: date,
      countedCash: trimmedCounted,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    const signature = JSON.stringify(input);
    const key = attempt?.signature === signature ? attempt.key : `day-close-${crypto.randomUUID()}`;

    setAttempt({ key, signature });
    setError(null);
    setNotice(null);
    closeMutation.mutate(
      { idempotencyKey: key, input },
      {
        onSuccess: (dayClose) => {
          setAttempt(null);
          setCountedCash('');
          setNotes('');
          setNotice(
            `${dayClose.closeNumber} posted. Variance ${formatCurrency(dayClose.cashVariance, currency)}.`,
          );
        },
        onError: (mutationError) => {
          setError(getErrorMessage(mutationError));
        },
      },
    );
  }

  if (isLoading) {
    return <Skeleton className="h-40 w-full" />;
  }

  if (existingClose) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">
            <CircleCheck aria-hidden="true" />
            Closed
          </Badge>
          <span className="font-mono text-sm font-semibold">{existingClose.closeNumber}</span>
          <span className="text-xs text-muted-foreground">
            by {existingClose.closedBy.displayName} at{' '}
            {formatDateTime(existingClose.closedAt, timeZone)}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Expected cash
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums">
              {formatCurrency(existingClose.expectedCash, currency)}
            </p>
          </div>
          <div>
            <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Counted cash
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums">
              {formatCurrency(existingClose.countedCash, currency)}
            </p>
          </div>
          <div>
            <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Variance
            </p>
            <p
              className={cn(
                'mt-1 text-sm font-semibold tabular-nums',
                varianceClassName(existingClose.cashVariance),
              )}
            >
              {formatCurrency(existingClose.cashVariance, currency)}
            </p>
          </div>
        </div>
        {existingClose.notes ? (
          <p className="rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-xs leading-5 text-muted-foreground">
            {existingClose.notes}
          </p>
        ) : null}
        <p className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
          <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
          Day closes are append-only. This snapshot cannot be edited or reopened.
        </p>
      </div>
    );
  }

  if (notice) {
    return (
      <div className="rounded-xl border border-success/25 bg-success/5 px-4 py-3 text-sm text-success">
        {notice}
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
            Expected cash
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums">
            {formatCurrency(expectedCash, currency)}
          </p>
          <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
            Cash taken minus cash refunds and cash expenses
          </p>
        </div>
        <div className="sm:col-span-1">
          <Label htmlFor="counted-cash">Counted cash</Label>
          <Input
            id="counted-cash"
            inputMode="decimal"
            className="mt-1.5"
            placeholder={expected.toFixed(2)}
            value={countedCash}
            onChange={(event) => {
              setCountedCash(event.target.value);
              setNotice(null);
              setError(null);
            }}
            aria-invalid={countedCash.length > 0 && !countedValid}
          />
        </div>
        <div>
          <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
            Variance
          </p>
          <p
            className={cn(
              'mt-1 text-sm font-semibold tabular-nums',
              variance ? varianceClassName(variance.toFixed(4)) : 'text-muted-foreground',
            )}
          >
            {variance ? formatCurrency(variance.toFixed(4), currency) : '—'}
          </p>
          <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">Counted minus expected</p>
        </div>
      </div>

      <div>
        <Label htmlFor="day-close-notes">Notes (optional)</Label>
        <Input
          id="day-close-notes"
          className="mt-1.5"
          maxLength={500}
          placeholder="Handover notes, denomination details, or manager remarks"
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value);
            setError(null);
          }}
        />
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-[0.6875rem] text-muted-foreground">
          Closing {formatBusinessDate(date)} for {branchName}. One close is allowed per branch and
          business date.
        </p>
        <Button type="submit" disabled={!countedValid || closeMutation.isPending}>
          {closeMutation.isPending ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <LockKeyhole aria-hidden="true" />
          )}
          Close day
        </Button>
      </div>
    </form>
  );
}

function CloseHistory({
  closes,
  currency,
  timeZone,
  isLoading,
}: {
  closes: DayCloseSummary[];
  currency: string;
  timeZone: string;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (closes.length === 0) {
    return (
      <EmptyState
        icon={LockKeyhole}
        title="No day closes yet"
        description="Close a branch day to freeze its sales, tax, and cash snapshot here."
        className="border-0 bg-transparent py-8"
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[46rem] text-sm">
        <thead>
          <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">Close</th>
            <th className="px-3 py-2.5 font-bold">Branch</th>
            <th className="px-3 py-2.5 font-bold">Business date</th>
            <th className="px-3 py-2.5 text-right font-bold">Net sales</th>
            <th className="px-3 py-2.5 text-right font-bold">Expected</th>
            <th className="px-3 py-2.5 text-right font-bold">Counted</th>
            <th className="px-3 py-2.5 text-right font-bold">Variance</th>
            <th className="px-3 py-2.5 font-bold">Closed</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {closes.map((close) => (
            <tr key={close.id} className="transition-colors hover:bg-secondary/35">
              <td className="px-3 py-3 font-mono text-xs font-semibold">{close.closeNumber}</td>
              <td className="px-3 py-3">
                <span className="font-medium">{close.branch.name}</span>
                <span className="ml-1.5 font-mono text-[0.625rem] text-muted-foreground">
                  {close.branch.code}
                </span>
              </td>
              <td className="px-3 py-3 text-xs text-muted-foreground">
                {formatBusinessDate(close.businessDate)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(close.netSales, currency)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(close.expectedCash, currency)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(close.countedCash, currency)}
              </td>
              <td
                className={cn(
                  'px-3 py-3 text-right font-semibold tabular-nums',
                  varianceClassName(close.cashVariance),
                )}
              >
                {formatCurrency(close.cashVariance, currency)}
              </td>
              <td className="px-3 py-3 text-xs text-muted-foreground">
                <span className="block">{close.closedBy.displayName}</span>
                <span>{formatDateTime(close.closedAt, timeZone)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ReportsPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const currency = organization?.currency ?? 'INR';
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const canRead = organization?.permissions.includes('report:read') ?? false;

  const [date, setDate] = useState('');
  const [branchId, setBranchId] = useState('');
  const [exporting, setExporting] = useState<'sales' | 'gst' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const today = todayKey(timeZone);
  const selectedDate = date || today;
  const branches = useBranches(canRead ? organizationId : undefined);
  const report = useDayReport(
    canRead ? organizationId : undefined,
    selectedDate,
    branchId || undefined,
  );
  const currentClose = useDayCloses(
    organizationId,
    {
      ...(branchId ? { branchId } : {}),
      from: selectedDate,
      to: selectedDate,
      limit: 1,
    },
    Boolean(canRead && branchId),
  );
  const history = useDayCloses(
    organizationId,
    { ...(branchId ? { branchId } : {}), limit: 12 },
    canRead,
  );

  const selectedBranch = branches.data?.find((branch) => branch.id === branchId);
  const cashNet = new Decimal(
    report.data?.tenders.find((tender) => tender.method === 'CASH')?.net ?? '0.0000',
  );
  const cashExpenses = new Decimal(report.data?.expenses?.cashTotal ?? '0.0000');
  const expectedCash = cashNet.minus(cashExpenses).toFixed(4);
  const gstTotal = report.data ? sumTax(report.data.taxes) : new Decimal(0);
  const salesError = report.error ?? branches.error ?? history.error;

  async function handleExport(kind: 'sales' | 'gst'): Promise<void> {
    if (!organizationId) {
      return;
    }

    setExporting(kind);
    setActionError(null);
    setNotice(null);

    try {
      const filename = await downloadReportCsv(organizationId, kind, {
        from: selectedDate,
        to: selectedDate,
        ...(branchId ? { branchId } : {}),
      });
      setNotice(`Downloaded ${filename}.`);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setExporting(null);
    }
  }

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Reporting"
          title="Day reports"
          description="Reconcile sales, GST, tenders, and cash before closing the trading day."
        />
        <EmptyState
          icon={ShieldAlert}
          title="Reports access required"
          description="Ask an owner, admin, or manager for the report:read permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Reporting"
        title="Day reports & reconciliation"
        description="A server-computed end-of-day view of sales, GST, tenders, after-sales, and cash."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExport('sales')}
              disabled={exporting !== null || report.isPending}
            >
              {exporting === 'sales' ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              Sales CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExport('gst')}
              disabled={exporting !== null || report.isPending}
            >
              {exporting === 'gst' ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              GST CSV
            </Button>
          </>
        }
      />

      <Card className="py-4">
        <CardContent className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="report-date">Business date</Label>
            <Input
              id="report-date"
              type="date"
              className="mt-1.5 w-44"
              max={today}
              value={selectedDate}
              onChange={(event) => {
                setDate(event.target.value);
                setNotice(null);
                setActionError(null);
              }}
            />
          </div>
          <div>
            <Label htmlFor="report-branch">Branch</Label>
            <select
              id="report-branch"
              className={cn(selectClassName, 'mt-1.5 w-52')}
              value={branchId}
              onChange={(event) => {
                setBranchId(event.target.value);
                setNotice(null);
                setActionError(null);
              }}
              disabled={branches.isPending}
            >
              <option value="">All branches</option>
              {(branches.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </select>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2 pb-0.5">
            <Badge variant="outline" className="border-gold/40 bg-gold/10 text-warning">
              <CalendarDays aria-hidden="true" />
              {formatBusinessDate(selectedDate)}
            </Badge>
            {report.data ? (
              <span className="text-[0.6875rem] text-muted-foreground">
                Updated {formatDateTime(report.data.generatedAt, timeZone)}
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {salesError ? (
        <div className="rounded-lg border border-warning/25 bg-warning/10 px-4 py-3 text-sm text-warning">
          Some report data could not be loaded: {getErrorMessage(salesError)}
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          {actionError}
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-lg border border-success/25 bg-success/5 px-4 py-3 text-sm text-success">
          {notice}
        </div>
      ) : null}

      {report.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-36 w-full" />
          ))}
        </div>
      ) : report.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Net sales"
            value={formatCurrency(report.data.netSales, currency)}
            icon={IndianRupee}
            tone="bronze"
            hint="Sales less returns and voids"
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Gross sales</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(report.data.sales.total, currency)}
                </span>
              </span>
            }
          />
          <StatCard
            label="Bills & items"
            value={String(report.data.sales.billCount)}
            icon={ReceiptText}
            tone="sage"
            hint="Settled sales counted for the day, including voided bills"
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Items billed</span>
                <span className="font-semibold tabular-nums">
                  {formatQuantity(report.data.sales.itemCount)}
                </span>
              </span>
            }
          />
          <StatCard
            label="Net GST"
            value={formatCurrency(gstTotal.toFixed(4), currency)}
            icon={Landmark}
            tone="gold"
            hint="Net GST after returns and voids"
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Rate slabs</span>
                <span className="font-semibold tabular-nums">{report.data.taxes.length}</span>
              </span>
            }
          />
          <StatCard
            label="Expected cash"
            value={formatCurrency(expectedCash, currency)}
            icon={Wallet}
            tone="neutral"
            hint={`Cash captured minus refunds and ${formatCurrency(cashExpenses.toFixed(4), currency)} cash expenses`}
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Pending returns</span>
                <span className="font-semibold tabular-nums">{report.data.pendingReturnCount}</span>
              </span>
            }
          />
        </div>
      ) : null}

      {report.data ? (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wallet className="size-4 text-primary" aria-hidden="true" />
                  Tender reconciliation
                </CardTitle>
                <CardDescription>
                  Captured payments and refunds for this business day
                </CardDescription>
              </CardHeader>
              <CardContent>
                <TenderTable report={report.data} currency={currency} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Landmark className="size-4 text-primary" aria-hidden="true" />
                  GST summary
                </CardTitle>
                <CardDescription>
                  Grouped by rate and place of supply, net of returns and voids
                </CardDescription>
              </CardHeader>
              <CardContent>
                <GstTable report={report.data} currency={currency} />
              </CardContent>
            </Card>
          </div>

          <AfterSalesPanel report={report.data} currency={currency} />

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <LockKeyhole className="size-4 text-primary" aria-hidden="true" />
                  Day close
                </CardTitle>
                <CardDescription>
                  Lock this branch’s trading day with a counted cash snapshot
                </CardDescription>
              </CardHeader>
              <CardContent>
                {branchId && selectedBranch ? (
                  <DayClosePanel
                    key={`${branchId}:${selectedDate}`}
                    organizationId={organizationId ?? ''}
                    branchId={branchId}
                    branchName={selectedBranch.name}
                    date={selectedDate}
                    expectedCash={expectedCash}
                    currency={currency}
                    timeZone={timeZone}
                    existingClose={currentClose.data?.[0]}
                    isLoading={currentClose.isPending}
                  />
                ) : (
                  <div className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center">
                    <TriangleAlert className="mx-auto size-5 text-warning" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold">Choose a branch to close</p>
                    <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
                      Day closes are stored per branch and business date so every drawer is
                      reconciled separately. Pick a branch in the filter above.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays className="size-4 text-primary" aria-hidden="true" />
                  Close history
                </CardTitle>
                <CardDescription>
                  The latest append-only day-close snapshots for this branch filter
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CloseHistory
                  closes={history.data ?? []}
                  currency={currency}
                  timeZone={timeZone}
                  isLoading={history.isPending}
                />
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
