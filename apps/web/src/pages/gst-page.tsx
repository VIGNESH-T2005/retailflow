import type {
  GstAmountSummary,
  GstCreditNoteSummary,
  GstHsnRow,
  GstPartySummary,
  GstRateRow,
  GstReturnPreview,
  GstReturnSummary,
} from '@retailflow/contracts';
import Decimal from 'decimal.js';
import {
  CalendarDays,
  CircleCheck,
  Download,
  IndianRupee,
  Landmark,
  LoaderCircle,
  LockKeyhole,
  Package,
  ReceiptText,
  ShieldAlert,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { useSession } from '@/features/auth/use-session';
import {
  currentGstPeriod,
  formatGstPeriod,
  hsnLabel,
  isNegativeAmount,
} from '@/features/gst/helpers';
import { downloadGstSummaryCsv } from '@/features/gst/api';
import { useFileGstReturn, useGstPreview, useGstReturns } from '@/features/gst/use-gst-queries';
import { useBranches } from '@/features/pos/use-pos-queries';
import { formatBusinessDate } from '@/features/reports/helpers';
import { formatCurrency, formatDateTime, formatQuantity, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

function amountClassName(value: string): string {
  return isNegativeAmount(value) ? 'text-destructive' : '';
}

function PartySplitTable({ preview, currency }: { preview: GstReturnPreview; currency: string }) {
  const rows: Array<{
    key: string;
    label: string;
    invoiceCount: number | null;
    creditNoteCount: number;
    amounts: GstAmountSummary;
    adjustment?: boolean;
  }> = [
    {
      key: 'b2b',
      label: 'B2B (registered GSTIN)',
      invoiceCount: preview.b2b.invoiceCount,
      creditNoteCount: preview.b2b.creditNoteCount,
      amounts: preview.b2b satisfies GstPartySummary,
    },
    {
      key: 'b2c',
      label: 'B2C (walk-in / unregistered)',
      invoiceCount: preview.b2c.invoiceCount,
      creditNoteCount: preview.b2c.creditNoteCount,
      amounts: preview.b2c satisfies GstPartySummary,
    },
    {
      key: 'credit-notes',
      label: 'Credit-note adjustments',
      invoiceCount: null,
      creditNoteCount: preview.creditNotes.count,
      amounts: preview.creditNotes satisfies GstCreditNoteSummary,
      adjustment: true,
    },
  ];

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[54rem] text-sm">
        <thead>
          <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">Category</th>
            <th className="px-3 py-2.5 text-right font-bold">Invoices</th>
            <th className="px-3 py-2.5 text-right font-bold">Credit notes</th>
            <th className="px-3 py-2.5 text-right font-bold">Taxable value</th>
            <th className="px-3 py-2.5 text-right font-bold">CGST</th>
            <th className="px-3 py-2.5 text-right font-bold">SGST</th>
            <th className="px-3 py-2.5 text-right font-bold">IGST</th>
            <th className="px-3 py-2.5 text-right font-bold">Tax</th>
            <th className="px-3 py-2.5 text-right font-bold">Invoice value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {rows.map((row) => (
            <tr key={row.key} className="transition-colors hover:bg-secondary/35">
              <td className="px-3 py-3 font-medium">{row.label}</td>
              <td className="px-3 py-3 text-right tabular-nums">{row.invoiceCount ?? '—'}</td>
              <td className="px-3 py-3 text-right tabular-nums">{row.creditNoteCount}</td>
              <td
                className={cn(
                  'px-3 py-3 text-right tabular-nums',
                  amountClassName(row.amounts.taxableAmount),
                )}
              >
                {formatCurrency(row.amounts.taxableAmount, currency)}
              </td>
              <td
                className={cn(
                  'px-3 py-3 text-right tabular-nums',
                  amountClassName(row.amounts.cgst),
                )}
              >
                {formatCurrency(row.amounts.cgst, currency)}
              </td>
              <td
                className={cn(
                  'px-3 py-3 text-right tabular-nums',
                  amountClassName(row.amounts.sgst),
                )}
              >
                {formatCurrency(row.amounts.sgst, currency)}
              </td>
              <td
                className={cn(
                  'px-3 py-3 text-right tabular-nums',
                  amountClassName(row.amounts.igst),
                )}
              >
                {formatCurrency(row.amounts.igst, currency)}
              </td>
              <td
                className={cn(
                  'px-3 py-3 text-right font-semibold tabular-nums',
                  amountClassName(row.amounts.taxAmount),
                )}
              >
                {formatCurrency(row.amounts.taxAmount, currency)}
              </td>
              <td
                className={cn(
                  'px-3 py-3 text-right tabular-nums',
                  amountClassName(row.amounts.invoiceValue),
                )}
              >
                {formatCurrency(row.amounts.invoiceValue, currency)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border text-sm">
            <td className="px-3 py-3 font-semibold">Net GST summary</td>
            <td className="px-3 py-3 text-right tabular-nums">{preview.invoiceCount}</td>
            <td className="px-3 py-3 text-right tabular-nums">{preview.creditNoteCount}</td>
            <td className="px-3 py-3 text-right font-semibold tabular-nums">
              {formatCurrency(preview.totals.taxableAmount, currency)}
            </td>
            <td className="px-3 py-3 text-right font-semibold tabular-nums">
              {formatCurrency(preview.totals.cgst, currency)}
            </td>
            <td className="px-3 py-3 text-right font-semibold tabular-nums">
              {formatCurrency(preview.totals.sgst, currency)}
            </td>
            <td className="px-3 py-3 text-right font-semibold tabular-nums">
              {formatCurrency(preview.totals.igst, currency)}
            </td>
            <td className="px-3 py-3 text-right font-bold tabular-nums">
              {formatCurrency(preview.totals.taxAmount, currency)}
            </td>
            <td className="px-3 py-3 text-right font-bold tabular-nums">
              {formatCurrency(preview.totals.invoiceValue, currency)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function RateTable({ rates, currency }: { rates: GstRateRow[]; currency: string }) {
  if (rates.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-xs text-muted-foreground">
        No issued invoices or credit notes were recorded in this GST period.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">GST rate</th>
            <th className="px-3 py-2.5 text-right font-bold">Taxable value</th>
            <th className="px-3 py-2.5 text-right font-bold">CGST</th>
            <th className="px-3 py-2.5 text-right font-bold">SGST</th>
            <th className="px-3 py-2.5 text-right font-bold">IGST</th>
            <th className="px-3 py-2.5 text-right font-bold">Tax</th>
            <th className="px-3 py-2.5 text-right font-bold">Invoice value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {rates.map((row) => {
            const invoiceValue = new Decimal(row.taxableAmount).plus(row.taxAmount).toFixed(4);

            return (
              <tr key={row.taxRateBps} className="transition-colors hover:bg-secondary/35">
                <td className="px-3 py-3 font-medium tabular-nums">
                  {(row.taxRateBps / 100).toFixed(2)}%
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
                <td className="px-3 py-3 text-right tabular-nums">
                  {formatCurrency(invoiceValue, currency)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function HsnTable({ rows, currency }: { rows: GstHsnRow[]; currency: string }) {
  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-xs text-muted-foreground">
        No HSN-wise supplies were recorded in this GST period.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[48rem] text-sm">
        <thead>
          <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">HSN code</th>
            <th className="px-3 py-2.5 text-right font-bold">Quantity</th>
            <th className="px-3 py-2.5 text-right font-bold">Taxable value</th>
            <th className="px-3 py-2.5 text-right font-bold">CGST</th>
            <th className="px-3 py-2.5 text-right font-bold">SGST</th>
            <th className="px-3 py-2.5 text-right font-bold">IGST</th>
            <th className="px-3 py-2.5 text-right font-bold">Tax</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {rows.map((row) => (
            <tr
              key={row.hsnCode ?? 'unclassified'}
              className="transition-colors hover:bg-secondary/35"
            >
              <td className="px-3 py-3">
                {row.hsnCode ? (
                  <span className="font-mono text-xs font-semibold">{row.hsnCode}</span>
                ) : (
                  <Badge variant="muted">{hsnLabel(row.hsnCode)}</Badge>
                )}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">{formatQuantity(row.quantity)}</td>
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
      </table>
    </div>
  );
}

function FileReturnModal({
  organizationId,
  period,
  branchId,
  branchLabel,
  preview,
  currency,
  timeZone,
  onClose,
  onFiled,
}: {
  organizationId: string;
  period: string;
  branchId?: string;
  branchLabel: string;
  preview: GstReturnPreview;
  currency: string;
  timeZone: string;
  onClose: () => void;
  onFiled: (returnNumber: string) => void;
}) {
  const fileMutation = useFileGstReturn(organizationId);
  const [idempotencyKey] = useState(() => `gst-return-${crypto.randomUUID()}`);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    fileMutation.mutate(
      {
        idempotencyKey,
        input: { period, ...(branchId ? { branchId } : {}) },
      },
      {
        onSuccess: (gstReturn) => onFiled(gstReturn.returnNumber),
        onError: (mutationError) => setError(getErrorMessage(mutationError)),
      },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`File GST return for ${formatGstPeriod(period)}?`}
      description={`${branchLabel} · ${formatBusinessDate(preview.periodStart)} to ${formatBusinessDate(preview.periodEnd)}`}
      size="md"
      closeDisabled={fileMutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={fileMutation.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" form="file-gst-return-form" disabled={fileMutation.isPending}>
            {fileMutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <LockKeyhole aria-hidden="true" />
            )}
            File GST return
          </Button>
        </div>
      }
    >
      <form id="file-gst-return-form" className="space-y-4" onSubmit={handleSubmit}>
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/25 p-3.5 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Invoices
            </dt>
            <dd className="mt-1 font-semibold tabular-nums">{preview.invoiceCount}</dd>
          </div>
          <div>
            <dt className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Credit notes
            </dt>
            <dd className="mt-1 font-semibold tabular-nums">{preview.creditNoteCount}</dd>
          </div>
          <div>
            <dt className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Taxable value
            </dt>
            <dd className="mt-1 font-semibold tabular-nums">
              {formatCurrency(preview.totals.taxableAmount, currency)}
            </dd>
          </div>
          <div>
            <dt className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              CGST
            </dt>
            <dd className="mt-1 tabular-nums">{formatCurrency(preview.totals.cgst, currency)}</dd>
          </div>
          <div>
            <dt className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              SGST
            </dt>
            <dd className="mt-1 tabular-nums">{formatCurrency(preview.totals.sgst, currency)}</dd>
          </div>
          <div>
            <dt className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              IGST
            </dt>
            <dd className="mt-1 tabular-nums">{formatCurrency(preview.totals.igst, currency)}</dd>
          </div>
          <div className="col-span-2 border-t border-border pt-3 sm:col-span-1 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
            <dt className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Total GST
            </dt>
            <dd className="mt-1 font-bold tabular-nums">
              {formatCurrency(preview.totals.taxAmount, currency)}
            </dd>
          </div>
          <div className="col-span-2 border-t border-border pt-3 sm:col-span-2">
            <dt className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Invoice value
            </dt>
            <dd className="mt-1 font-bold tabular-nums">
              {formatCurrency(preview.totals.invoiceValue, currency)}
            </dd>
          </div>
        </dl>

        <div className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning/10 px-3.5 py-3 text-xs leading-5 text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Filing freezes these figures as an append-only GST return snapshot. Later sales, credit
            notes, or product edits will not change the filed return.
          </p>
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
          >
            {error}
          </p>
        ) : null}

        <p className="text-[0.6875rem] text-muted-foreground">
          Prepared {formatDateTime(preview.generatedAt, timeZone)}. Only the current month or an
          earlier period can be filed.
        </p>
      </form>
    </Modal>
  );
}

function FilingPanel({
  preview,
  currency,
  timeZone,
  branchLabel,
  canFile,
  onOpenFile,
}: {
  preview: GstReturnPreview;
  currency: string;
  timeZone: string;
  branchLabel: string;
  canFile: boolean;
  onOpenFile: () => void;
}) {
  const filed = preview.filedReturn;

  if (filed) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">
            <CircleCheck aria-hidden="true" />
            Filed
          </Badge>
          <span className="font-mono text-sm font-semibold">{filed.returnNumber}</span>
          <span className="text-xs text-muted-foreground">
            by {filed.filedBy.displayName} at {formatDateTime(filed.filedAt, timeZone)}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Taxable value
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums">
              {formatCurrency(filed.taxableTotal, currency)}
            </p>
          </div>
          <div>
            <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Total GST
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums">
              {formatCurrency(filed.taxTotal, currency)}
            </p>
          </div>
          <div>
            <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Invoice value
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums">
              {formatCurrency(filed.invoiceValue, currency)}
            </p>
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
          <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
          Filed GST returns are append-only snapshots and cannot be edited or refiled.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="warning">Not filed</Badge>
        <span className="text-xs text-muted-foreground">
          {preview.invoiceCount} {preview.invoiceCount === 1 ? 'invoice' : 'invoices'} ·{' '}
          {preview.creditNoteCount} {preview.creditNoteCount === 1 ? 'credit note' : 'credit notes'}
        </span>
      </div>
      {canFile ? (
        <>
          <p className="text-xs leading-5 text-muted-foreground">
            Review the B2B/B2C, rate, and HSN breakdowns for {branchLabel}, then file a one-time
            snapshot for {formatGstPeriod(preview.period)}.
          </p>
          <Button type="button" onClick={onOpenFile}>
            <LockKeyhole aria-hidden="true" />
            File GST return
          </Button>
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-4 text-xs leading-5 text-muted-foreground">
          Your role can view GST summaries but does not include the gst:file permission needed to
          file returns.
        </p>
      )}
    </div>
  );
}

function FilingHistory({
  returns,
  currency,
  timeZone,
  isLoading,
}: {
  returns: GstReturnSummary[];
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

  if (returns.length === 0) {
    return (
      <EmptyState
        icon={LockKeyhole}
        title="No GST returns filed yet"
        description="File a monthly return to freeze its summary here as an append-only snapshot."
        className="border-0 bg-transparent py-8"
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] text-sm">
        <thead>
          <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
            <th className="px-3 py-2.5 font-bold">Return</th>
            <th className="px-3 py-2.5 font-bold">Period</th>
            <th className="px-3 py-2.5 font-bold">Branch</th>
            <th className="px-3 py-2.5 text-right font-bold">Invoices</th>
            <th className="px-3 py-2.5 text-right font-bold">Credit notes</th>
            <th className="px-3 py-2.5 text-right font-bold">Taxable</th>
            <th className="px-3 py-2.5 text-right font-bold">Tax</th>
            <th className="px-3 py-2.5 text-right font-bold">Invoice value</th>
            <th className="px-3 py-2.5 font-bold">Filed</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {returns.map((entry) => (
            <tr key={entry.id} className="transition-colors hover:bg-secondary/35">
              <td className="px-3 py-3 font-mono text-xs font-semibold">{entry.returnNumber}</td>
              <td className="px-3 py-3 text-xs">{formatGstPeriod(entry.period)}</td>
              <td className="px-3 py-3 text-xs">
                {entry.branch ? (
                  <>
                    <span className="font-medium">{entry.branch.name}</span>
                    <span className="ml-1.5 font-mono text-[0.625rem] text-muted-foreground">
                      {entry.branch.code}
                    </span>
                  </>
                ) : (
                  <Badge variant="outline">All branches</Badge>
                )}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">{entry.invoiceCount}</td>
              <td className="px-3 py-3 text-right tabular-nums">{entry.creditNoteCount}</td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(entry.taxableTotal, currency)}
              </td>
              <td className="px-3 py-3 text-right font-semibold tabular-nums">
                {formatCurrency(entry.taxTotal, currency)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrency(entry.invoiceValue, currency)}
              </td>
              <td className="px-3 py-3 text-xs text-muted-foreground">
                <span className="block">{entry.filedBy.displayName}</span>
                <span>{formatDateTime(entry.filedAt, timeZone)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GstPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const currency = organization?.currency ?? 'INR';
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const canRead = organization?.permissions.includes('gst:read') ?? false;
  const canFile = organization?.permissions.includes('gst:file') ?? false;

  const [period, setPeriod] = useState('');
  const [branchId, setBranchId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fileModalOpen, setFileModalOpen] = useState(false);

  const currentPeriod = currentGstPeriod(timeZone);
  const selectedPeriod = period || currentPeriod;
  const branches = useBranches(canRead ? organizationId : undefined);
  const preview = useGstPreview(
    canRead ? organizationId : undefined,
    selectedPeriod,
    branchId || undefined,
    canRead,
  );
  const history = useGstReturns(
    organizationId,
    { limit: 24, ...(branchId ? { branchId } : {}) },
    canRead,
  );

  const selectedBranch = branches.data?.find((branch) => branch.id === branchId);
  const branchLabel = selectedBranch
    ? `${selectedBranch.name} (${selectedBranch.code})`
    : 'All branches';
  const loadError = preview.error ?? branches.error ?? history.error;
  const filedReturn = preview.data?.filedReturn ?? null;

  async function handleExport(): Promise<void> {
    if (!organizationId) {
      return;
    }

    setExporting(true);
    setActionError(null);
    setNotice(null);

    try {
      const filename = await downloadGstSummaryCsv(organizationId, {
        period: selectedPeriod,
        ...(branchId ? { branchId } : {}),
      });
      setNotice(`Downloaded ${filename}.`);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Compliance"
          title="GST returns"
          description="Monthly GST summaries, HSN classification, and append-only filing history."
        />
        <EmptyState
          icon={ShieldAlert}
          title="GST access required"
          description="Ask an owner, admin, or manager for the gst:read permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Compliance"
        title="GST returns & HSN summary"
        description="Monthly GST liability from issued invoices and credit notes with B2B/B2C, rate-wise, and HSN breakdowns."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExport()}
              disabled={exporting || preview.isPending || !preview.data}
            >
              {exporting ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              Summary CSV
            </Button>
            {canFile ? (
              <Button
                size="sm"
                onClick={() => setFileModalOpen(true)}
                disabled={preview.isPending || !preview.data || Boolean(filedReturn)}
              >
                <LockKeyhole aria-hidden="true" />
                {filedReturn ? 'Return filed' : 'File GST return'}
              </Button>
            ) : null}
          </>
        }
      />

      <Card className="py-4">
        <CardContent className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="gst-period">GST period</Label>
            <Input
              id="gst-period"
              type="month"
              className="mt-1.5 w-44"
              max={currentPeriod}
              value={selectedPeriod}
              onChange={(event) => {
                if (event.target.value) {
                  setPeriod(event.target.value);
                }
                setNotice(null);
                setActionError(null);
              }}
            />
          </div>
          <div>
            <Label htmlFor="gst-branch">Branch</Label>
            <select
              id="gst-branch"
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
              {formatGstPeriod(selectedPeriod)}
            </Badge>
            {preview.data ? (
              <span className="text-[0.6875rem] text-muted-foreground">
                Updated {formatDateTime(preview.data.generatedAt, timeZone)}
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {loadError ? (
        <div className="rounded-lg border border-warning/25 bg-warning/10 px-4 py-3 text-sm text-warning">
          Some GST data could not be loaded: {getErrorMessage(loadError)}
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

      {preview.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-36 w-full" />
          ))}
        </div>
      ) : preview.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Net taxable value"
            value={formatCurrency(preview.data.totals.taxableAmount, currency)}
            icon={IndianRupee}
            tone="bronze"
            hint="Issued invoices less issued credit notes"
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Invoice value</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(preview.data.totals.invoiceValue, currency)}
                </span>
              </span>
            }
          />
          <StatCard
            label="Net GST payable"
            value={formatCurrency(preview.data.totals.taxAmount, currency)}
            icon={Landmark}
            tone="gold"
            hint="CGST + SGST + IGST after credit-note adjustments"
            footer={
              <span className="flex items-center justify-between gap-2 text-[0.6875rem]">
                <span className="tabular-nums">
                  CGST {formatCurrency(preview.data.totals.cgst, currency)}
                </span>
                <span className="tabular-nums">
                  SGST {formatCurrency(preview.data.totals.sgst, currency)}
                </span>
                <span className="tabular-nums">
                  IGST {formatCurrency(preview.data.totals.igst, currency)}
                </span>
              </span>
            }
          />
          <StatCard
            label="Invoices & credit notes"
            value={String(preview.data.invoiceCount)}
            icon={ReceiptText}
            tone="sage"
            hint={`${preview.data.creditNoteCount} issued ${
              preview.data.creditNoteCount === 1 ? 'credit note' : 'credit notes'
            } in this period`}
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Credit-note adjustment</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(preview.data.creditNotes.invoiceValue, currency)}
                </span>
              </span>
            }
          />
          <StatCard
            label="Filing status"
            value={filedReturn ? filedReturn.returnNumber : 'Not filed'}
            icon={filedReturn ? CircleCheck : LockKeyhole}
            tone={filedReturn ? 'sage' : 'neutral'}
            hint={
              filedReturn
                ? `Filed by ${filedReturn.filedBy.displayName}`
                : 'Review the breakdowns, then file an append-only snapshot'
            }
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{filedReturn ? 'Filed at' : 'Scope'}</span>
                <span className="font-semibold">
                  {filedReturn ? formatDateTime(filedReturn.filedAt, timeZone) : branchLabel}
                </span>
              </span>
            }
          />
        </div>
      ) : null}

      {preview.data ? (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UsersRound className="size-4 text-primary" aria-hidden="true" />
                  B2B and B2C supplies
                </CardTitle>
                <CardDescription>
                  Party classification from customer GSTIN snapshots, net of credit notes
                </CardDescription>
              </CardHeader>
              <CardContent>
                <PartySplitTable preview={preview.data} currency={currency} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Landmark className="size-4 text-primary" aria-hidden="true" />
                  Rate-wise GST
                </CardTitle>
                <CardDescription>
                  CGST, SGST, and IGST grouped by the tax rate stored on each document line
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RateTable rates={preview.data.rates} currency={currency} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="size-4 text-primary" aria-hidden="true" />
                HSN-wise supplies
              </CardTitle>
              <CardDescription>
                HSN codes snapshotted at sale time, net of credit notes. Older lines without an HSN
                appear as Unclassified.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <HsnTable rows={preview.data.hsn} currency={currency} />
            </CardContent>
          </Card>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.6fr)]">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <LockKeyhole className="size-4 text-primary" aria-hidden="true" />
                  Monthly filing
                </CardTitle>
                <CardDescription>
                  Freeze this period’s summary into an append-only GST return snapshot
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FilingPanel
                  preview={preview.data}
                  currency={currency}
                  timeZone={timeZone}
                  branchLabel={branchLabel}
                  canFile={canFile}
                  onOpenFile={() => setFileModalOpen(true)}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays className="size-4 text-primary" aria-hidden="true" />
                  Filing history
                </CardTitle>
                <CardDescription>
                  Append-only GST return snapshots for this branch filter
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FilingHistory
                  returns={history.data ?? []}
                  currency={currency}
                  timeZone={timeZone}
                  isLoading={history.isPending}
                />
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      {fileModalOpen && preview.data && !preview.data.filedReturn ? (
        <FileReturnModal
          key={`${selectedPeriod}:${branchId || 'all'}`}
          organizationId={organizationId ?? ''}
          period={selectedPeriod}
          {...(branchId ? { branchId } : {})}
          branchLabel={branchLabel}
          preview={preview.data}
          currency={currency}
          timeZone={timeZone}
          onClose={() => setFileModalOpen(false)}
          onFiled={(returnNumber) => {
            setFileModalOpen(false);
            setActionError(null);
            setNotice(`${returnNumber} filed. The GST return snapshot is now append-only.`);
          }}
        />
      ) : null}
    </div>
  );
}
