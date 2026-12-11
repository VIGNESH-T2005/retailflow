import type { CreditNote } from '@retailflow/contracts';
import { FileMinus2, Printer, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Portal } from '@/components/ui/portal';
import {
  formatCurrency,
  formatDateTime,
  formatPaymentMethod,
  formatQuantity,
  formatUnit,
} from '@/lib/format';
import { taxBreakdown } from '@/features/pos/gst-breakdown';

interface CreditNoteDialogProps {
  creditNote: CreditNote;
  onClose: () => void;
}

export function CreditNoteDialog({ creditNote, onClose }: CreditNoteDialogProps) {
  const snapshot = creditNote.snapshot;
  const breakdown = taxBreakdown(snapshot.items, snapshot.gstScheme);

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="credit-note-title"
      >
        <div className="w-full max-w-md space-y-3">
          <div className="no-print flex items-center justify-between gap-2 rounded-xl bg-background/95 p-2 shadow-lg">
            <div className="flex items-center gap-2 px-1 text-sm font-medium text-primary">
              <FileMinus2 className="size-4" aria-hidden="true" />
              Credit note {creditNote.creditNoteNumber}
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => window.print()}>
                <Printer aria-hidden="true" />
                Print
              </Button>
              <Button variant="secondary" size="sm" onClick={onClose}>
                <X aria-hidden="true" />
                Close
              </Button>
            </div>
          </div>

          <article
            id="credit-note-title"
            className="receipt-sheet mx-auto w-[80mm] max-w-full bg-white p-4 font-mono text-[11px] leading-5 text-black shadow-2xl"
          >
            <header className="text-center">
              <p className="text-sm font-bold tracking-wide uppercase">
                {snapshot.seller.legalName ?? 'RetailFlow'}
              </p>
              {snapshot.seller.address ? <p>{snapshot.seller.address}</p> : null}
              {snapshot.seller.gstin ? <p>GSTIN: {snapshot.seller.gstin}</p> : null}
              <p className="mt-2 text-xs font-semibold">CREDIT NOTE</p>
              <p>{snapshot.creditNoteNumber}</p>
              <p>{formatDateTime(snapshot.issuedAt, snapshot.timezone)}</p>
            </header>

            <div className="my-3 border-t border-dashed border-black" />

            <section className="space-y-0.5">
              <div className="flex justify-between gap-2">
                <span>Original invoice</span>
                <span className="text-right">{snapshot.invoiceNumber ?? '—'}</span>
              </div>
              {snapshot.invoiceIssuedAt ? (
                <div className="flex justify-between gap-2">
                  <span>Invoice date</span>
                  <span className="text-right">
                    {formatDateTime(snapshot.invoiceIssuedAt, snapshot.timezone)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <span>Return</span>
                <span className="text-right">{snapshot.returnNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Reason</span>
                <span className="text-right">{snapshot.reason.replaceAll('_', ' ')}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Customer</span>
                <span className="text-right">{snapshot.customer?.name ?? 'Walk-in'}</span>
              </div>
              {snapshot.customer?.gstin ? (
                <div className="flex justify-between gap-2">
                  <span>GSTIN</span>
                  <span className="text-right">{snapshot.customer.gstin}</span>
                </div>
              ) : null}
            </section>

            <div className="my-3 border-t border-dashed border-black" />

            <table className="w-full border-collapse">
              <thead>
                <tr className="text-left">
                  <th className="pb-1 font-semibold">Item</th>
                  <th className="pb-1 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.items.map((item, index) => (
                  <tr key={`${item.sku}-${index}`} className="align-top">
                    <td className="pt-1 pr-2">
                      <span className="block">{item.name}</span>
                      <span className="block text-[10px] text-neutral-600">
                        {formatQuantity(item.quantity)} {formatUnit(item.unit)} ×{' '}
                        {formatCurrency(item.unitPrice, snapshot.currency)}
                      </span>
                      <span className="block text-[10px] text-neutral-600">
                        {item.disposition === 'RESTOCK' ? 'Returned to stock' : 'Written off'}
                      </span>
                    </td>
                    <td className="pt-1 text-right align-top whitespace-nowrap">
                      {formatCurrency(item.lineTotal, snapshot.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="my-3 border-t border-dashed border-black" />

            <section className="space-y-0.5">
              <div className="flex justify-between gap-2">
                <span>Subtotal (net)</span>
                <span>{formatCurrency(snapshot.subtotal, snapshot.currency)}</span>
              </div>
              {Number(snapshot.discountTotal) > 0 ? (
                <div className="flex justify-between gap-2">
                  <span>Discounts</span>
                  <span>−{formatCurrency(snapshot.discountTotal, snapshot.currency)}</span>
                </div>
              ) : null}
              {breakdown.map((entry) => (
                <div key={entry.label} className="flex justify-between gap-2">
                  <span>{entry.label}</span>
                  <span>{formatCurrency(entry.amount, snapshot.currency)}</span>
                </div>
              ))}
              <div className="flex justify-between gap-2 border-t border-black pt-1 text-sm font-bold">
                <span>Credit total</span>
                <span>{formatCurrency(snapshot.total, snapshot.currency)}</span>
              </div>
            </section>

            <div className="my-3 border-t border-dashed border-black" />

            <section className="space-y-0.5">
              {snapshot.refunds.length === 0 ? (
                <div className="flex justify-between gap-2">
                  <span>Refund</span>
                  <span>No tender refunded</span>
                </div>
              ) : (
                snapshot.refunds.map((refund, index) => (
                  <div key={`${refund.method}-${index}`} className="flex justify-between gap-2">
                    <span>
                      Refund · {formatPaymentMethod(refund.method)}
                      {refund.reference ? ` · ${refund.reference}` : ''}
                    </span>
                    <span>{formatCurrency(refund.amount, snapshot.currency)}</span>
                  </div>
                ))
              )}
            </section>

            {snapshot.notes ? (
              <>
                <div className="my-3 border-t border-dashed border-black" />
                <p className="text-[10px]">Note: {snapshot.notes}</p>
              </>
            ) : null}

            <div className="my-3 border-t border-dashed border-black" />

            <footer className="text-center text-[10px]">
              <p className="font-semibold">This credit note reduces the original tax invoice.</p>
              <p>
                Prices in {snapshot.currency}.{' '}
                {snapshot.pricesIncludeTax ? 'Prices include GST.' : 'GST credited separately.'}
              </p>
              <p className="mt-2">{snapshot.creditNoteNumber}</p>
            </footer>
          </article>
        </div>
      </div>
    </Portal>
  );
}
