import type { Sale } from '@retailflow/contracts';
import { CheckCircle2, Printer, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Portal } from '@/components/ui/portal';
import { formatCurrency, formatDateTime, formatPaymentMethod, formatQuantity } from '@/lib/format';
import { taxBreakdown } from './gst-breakdown';

interface ReceiptDialogProps {
  sale: Sale;
  onClose: () => void;
  onReturn?: () => void;
}

export function ReceiptDialog({ sale, onClose, onReturn }: ReceiptDialogProps) {
  const invoice = sale.invoice;

  if (!invoice) {
    return null;
  }

  const snapshot = invoice.snapshot;
  const breakdown = taxBreakdown(snapshot.items, snapshot.gstScheme);

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-title"
      >
        <div className="w-full max-w-md space-y-3">
          <div className="no-print flex items-center justify-between gap-2 rounded-xl bg-background/95 p-2 shadow-lg">
            <div className="flex items-center gap-2 px-1 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              Sale completed
            </div>
            <div className="flex items-center gap-2">
              {onReturn ? (
                <Button variant="outline" size="sm" onClick={onReturn}>
                  <RotateCcw aria-hidden="true" />
                  Return items
                </Button>
              ) : null}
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
            id="receipt-title"
            className="receipt-sheet mx-auto w-[80mm] max-w-full bg-white p-4 font-mono text-[11px] leading-5 text-black shadow-2xl"
          >
            <header className="text-center">
              <p className="text-sm font-bold tracking-wide uppercase">
                {snapshot.seller.legalName ?? 'RetailFlow'}
              </p>
              {snapshot.seller.address ? <p>{snapshot.seller.address}</p> : null}
              {snapshot.seller.gstin ? <p>GSTIN: {snapshot.seller.gstin}</p> : null}
              <p className="mt-2 text-xs font-semibold">TAX INVOICE</p>
              <p>{snapshot.invoiceNumber}</p>
              <p>{formatDateTime(snapshot.issuedAt, snapshot.timezone)}</p>
            </header>

            <div className="my-3 border-t border-dashed border-black" />

            <section className="space-y-0.5">
              <div className="flex justify-between gap-2">
                <span>Cashier</span>
                <span className="text-right">{sale.createdBy.displayName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Branch</span>
                <span className="text-right">
                  {sale.branch.name} ({sale.branch.code})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Customer</span>
                <span className="text-right">{snapshot.customer?.name ?? 'Walk-in'}</span>
              </div>
              {snapshot.customer?.phone ? (
                <div className="flex justify-between gap-2">
                  <span>Phone</span>
                  <span className="text-right">{snapshot.customer.phone}</span>
                </div>
              ) : null}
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
                        {formatQuantity(item.quantity)} {item.unit} ×{' '}
                        {formatCurrency(item.unitPrice, snapshot.currency)}
                      </span>
                      {Number(item.discountAmount) > 0 ? (
                        <span className="block text-[10px] text-neutral-600">
                          Discount −{formatCurrency(item.discountAmount, snapshot.currency)}
                        </span>
                      ) : null}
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
                <span>Total</span>
                <span>{formatCurrency(snapshot.total, snapshot.currency)}</span>
              </div>
            </section>

            <div className="my-3 border-t border-dashed border-black" />

            <section className="space-y-0.5">
              {snapshot.payments.map((payment, index) => (
                <div key={`${payment.method}-${index}`} className="flex justify-between gap-2">
                  <span>
                    {formatPaymentMethod(payment.method)}
                    {payment.reference ? ` · ${payment.reference}` : ''}
                  </span>
                  <span>{formatCurrency(payment.amount, snapshot.currency)}</span>
                </div>
              ))}
              <div className="flex justify-between gap-2 font-semibold">
                <span>Paid</span>
                <span>{formatCurrency(snapshot.amountPaid, snapshot.currency)}</span>
              </div>
              {Number(snapshot.changeDue) > 0 ? (
                <div className="flex justify-between gap-2">
                  <span>Change</span>
                  <span>{formatCurrency(snapshot.changeDue, snapshot.currency)}</span>
                </div>
              ) : null}
            </section>

            {snapshot.notes ? (
              <>
                <div className="my-3 border-t border-dashed border-black" />
                <p className="text-[10px]">Note: {snapshot.notes}</p>
              </>
            ) : null}

            <div className="my-3 border-t border-dashed border-black" />

            <footer className="text-center text-[10px]">
              <p className="font-semibold">Thank you for shopping with us.</p>
              <p>
                Prices in {snapshot.currency}.{' '}
                {snapshot.pricesIncludeTax ? 'Prices include GST.' : 'GST added at checkout.'}
              </p>
              <p>Keep this invoice for returns.</p>
              <p className="mt-2">{snapshot.invoiceNumber}</p>
            </footer>
          </article>
        </div>
      </div>
    </Portal>
  );
}
