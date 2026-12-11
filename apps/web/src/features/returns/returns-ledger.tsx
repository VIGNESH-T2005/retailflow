import type { SaleReturn } from '@retailflow/contracts';
import { Check, FileMinus2, LoaderCircle, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency, formatDateTime, formatPaymentMethod, formatQuantity } from '@/lib/format';

interface ReturnsLedgerProps {
  returns: SaleReturn[] | undefined;
  loading: boolean;
  error: unknown;
  canApprove: boolean;
  busyReturnId: string | null;
  actionError: string | null;
  onApprove: (saleReturnId: string) => void;
  onReject: (saleReturnId: string, reason: string) => void;
  onViewCreditNote: (saleReturnId: string) => void;
  onRetry: () => void;
}

function statusBadge(status: SaleReturn['status']) {
  if (status === 'COMPLETED') {
    return <Badge variant="success">Completed</Badge>;
  }

  if (status === 'REJECTED') {
    return <Badge variant="destructive">Rejected</Badge>;
  }

  return <Badge variant="warning">Awaiting approval</Badge>;
}

export function ReturnsLedger({
  returns,
  loading,
  error,
  canApprove,
  busyReturnId,
  actionError,
  onApprove,
  onReject,
  onViewCreditNote,
  onRetry,
}: ReturnsLedgerProps) {
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  function submitRejection(saleReturnId: string): void {
    if (rejectionReason.trim().length < 3) {
      return;
    }

    onReject(saleReturnId, rejectionReason.trim());
    setRejectingId(null);
    setRejectionReason('');
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Return history</h2>
          <p className="text-xs text-muted-foreground">
            Pending requests move stock and money only after a manager approves them.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onRetry} disabled={loading}>
          <RefreshCw aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {error ? (
        <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error instanceof Error ? error.message : 'Returns could not be loaded.'}
        </p>
      ) : null}

      {actionError ? (
        <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {actionError}
        </p>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Loading returns…
        </div>
      ) : null}

      {!loading && (returns?.length ?? 0) === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
          <FileMinus2 className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium">No returns recorded yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Choose a completed sale above to start the first return.
          </p>
        </div>
      ) : null}

      <div className="space-y-2">
        {returns?.map((saleReturn) => {
          const busy = busyReturnId === saleReturn.id;

          return (
            <article
              key={saleReturn.id}
              className="rounded-xl border border-border/70 bg-card/60 px-3 py-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-sm font-medium">{saleReturn.returnNumber}</p>
                    {statusBadge(saleReturn.status)}
                    {saleReturn.creditNote ? (
                      <Badge variant="outline">{saleReturn.creditNote.creditNoteNumber}</Badge>
                    ) : null}
                    {saleReturn.refundDestination === 'STORE_CREDIT' ? (
                      <Badge variant="warning">Store credit</Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {saleReturn.invoiceNumber ?? 'No invoice'} ·{' '}
                    {saleReturn.customer?.name ?? 'Walk-in customer'} ·{' '}
                    {saleReturn.reason.replaceAll('_', ' ')} ·{' '}
                    {formatDateTime(saleReturn.createdAt)}
                  </p>
                  <p className="mt-1 text-[0.6875rem] text-muted-foreground">
                    Requested by {saleReturn.requestedBy.displayName}
                    {saleReturn.decidedBy
                      ? ` · decided by ${saleReturn.decidedBy.displayName}`
                      : ''}
                    {' · '}
                    {formatQuantity(
                      saleReturn.items.reduce((total, item) => total + Number(item.quantity), 0),
                    )}{' '}
                    units
                  </p>
                  {saleReturn.rejectionReason ? (
                    <p className="mt-1 text-xs text-destructive">{saleReturn.rejectionReason}</p>
                  ) : null}
                </div>

                <div className="text-right">
                  <p className="text-sm font-semibold tabular-nums">
                    {formatCurrency(saleReturn.total, saleReturn.currency)}
                  </p>
                  <p className="text-[0.625rem] text-muted-foreground">
                    {saleReturn.refunds.length > 0
                      ? saleReturn.refunds
                          .map(
                            (refund) =>
                              `${formatPaymentMethod(refund.method)} ${formatCurrency(refund.amount, saleReturn.currency)}`,
                          )
                          .join(' · ')
                      : saleReturn.status === 'PENDING_APPROVAL'
                        ? 'No refund yet'
                        : 'No tender refunded'}
                  </p>
                </div>
              </div>

              {saleReturn.status === 'PENDING_APPROVAL' && canApprove ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                  {rejectingId === saleReturn.id ? (
                    <>
                      <Input
                        className="h-9 min-w-0 flex-1"
                        value={rejectionReason}
                        maxLength={500}
                        placeholder="Why is this return being rejected?"
                        onChange={(event) => setRejectionReason(event.target.value)}
                      />
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={busy || rejectionReason.trim().length < 3}
                        onClick={() => submitRejection(saleReturn.id)}
                      >
                        <X aria-hidden="true" />
                        Reject return
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setRejectingId(null);
                          setRejectionReason('');
                        }}
                      >
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" disabled={busy} onClick={() => onApprove(saleReturn.id)}>
                        <Check aria-hidden="true" />
                        {busy ? 'Processing…' : 'Approve & refund'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setRejectingId(saleReturn.id);
                          setRejectionReason('');
                        }}
                      >
                        <X aria-hidden="true" />
                        Reject
                      </Button>
                      <span className="text-[0.6875rem] text-muted-foreground">
                        Approval posts refunds, the credit note, and any restock.
                      </span>
                    </>
                  )}
                </div>
              ) : null}

              {saleReturn.status === 'COMPLETED' ? (
                <div className="mt-3 border-t border-border/60 pt-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onViewCreditNote(saleReturn.id)}
                  >
                    <FileMinus2 aria-hidden="true" />
                    View credit note
                  </Button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
