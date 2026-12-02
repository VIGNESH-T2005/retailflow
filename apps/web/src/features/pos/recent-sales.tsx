import type { Sale } from '@retailflow/contracts';
import { ChevronRight, LoaderCircle, ReceiptText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatCurrency, formatDateTime } from '@/lib/format';

interface RecentSalesProps {
  sales: Sale[] | undefined;
  loading: boolean;
  error: Error | null;
  onView: (sale: Sale) => void;
}

export function RecentSales({ sales, loading, error, onView }: RecentSalesProps) {
  return (
    <section className="space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5">
      <div>
        <h2 className="text-base font-semibold tracking-tight">Recent sales</h2>
        <p className="text-xs text-muted-foreground">
          Open a completed sale to review or reprint its original invoice.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Loading sales…
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error.message}
        </p>
      ) : null}

      {!loading && sales?.length === 0 ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-border/80 px-4 py-10 text-center">
          <ReceiptText className="size-7 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium">No sales yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Completed checkouts will appear here with their invoices.
          </p>
        </div>
      ) : null}

      {sales && sales.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {sales.map((sale) => (
            <li key={sale.id}>
              <button
                type="button"
                onClick={() => onView(sale)}
                disabled={!sale.invoice}
                className="flex w-full items-center gap-3 py-3 text-left transition-colors first:pt-0 last:pb-0 hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border/70 bg-muted/40 text-muted-foreground">
                  <ReceiptText className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">
                      {sale.invoice?.invoiceNumber ?? 'No invoice'}
                    </span>
                    <Badge variant="muted" className="text-[0.625rem]">
                      {sale.payments.map((payment) => payment.method).join(' + ') || 'Unpaid'}
                    </Badge>
                  </span>
                  <span className="mt-0.5 block truncate text-[0.6875rem] text-muted-foreground">
                    {sale.customer?.name ?? 'Walk-in customer'} · {formatDateTime(sale.completedAt)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold">
                    {formatCurrency(sale.total, sale.currency)}
                  </span>
                  <span className="block text-[0.625rem] text-muted-foreground">
                    {sale.items.length} item{sale.items.length === 1 ? '' : 's'}
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
