import { Building2, LoaderCircle, ReceiptText, RefreshCw, RotateCcw, Truck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Mandala, PageOrnament } from '@/components/ui/mandala';
import { PageHeader } from '@/components/ui/page-header';
import { useSession } from '@/features/auth/use-session';
import {
  usePurchaseReturns,
  useSupplierInvoices,
  useSuppliers,
} from '@/features/purchasing/use-purchasing-queries';
import {
  DEFAULT_CURRENCY,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatQuantity,
  getErrorMessage,
} from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

function documentTotals(invoices: Array<{ total: string }>): number {
  return invoices.reduce((total, invoice) => total + Number(invoice.total), 0);
}

function documentUnits(items: Array<{ quantity: string }>): string {
  return formatQuantity(items.reduce((total, item) => total + Number(item.quantity), 0));
}

export function PurchaseHistoryPage() {
  const session = useSession();
  const [organizationId, setOrganizationId] = useState<string | undefined>();
  const [supplierId, setSupplierId] = useState('');
  const organizations = session.data?.organizations ?? [];
  const organization =
    organizations.find((entry) => entry.id === organizationId) ?? organizations[0];
  const canRead = organization?.permissions.includes('purchase:read') ?? false;
  const readableOrganizationId = canRead ? organization?.id : undefined;

  const suppliers = useSuppliers(readableOrganizationId, '');
  const invoices = useSupplierInvoices(readableOrganizationId, supplierId || undefined);
  const returns = usePurchaseReturns(readableOrganizationId, supplierId || undefined);
  const currency = organization?.currency ?? DEFAULT_CURRENCY;
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const organizationInvoices = (invoices.data ?? []).filter(
    (invoice) => invoice.currency === currency,
  );

  function switchOrganization(nextOrganizationId: string): void {
    setOrganizationId(nextOrganizationId);
    setSupplierId('');
  }

  if (!session.data) {
    return null;
  }

  if (organizations.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization yet"
        description="Ask an owner to add you to an organization before reviewing purchase history."
      />
    );
  }

  if (!canRead) {
    return (
      <EmptyState
        icon={ReceiptText}
        title="Purchase history is restricted"
        description="Your role does not include the purchase:read permission."
      />
    );
  }

  return (
    <div className="relative isolate space-y-5">
      <PageOrnament />

      <PageHeader
        eyebrow="Purchase history"
        title="Supplier documents"
        description="Every recorded supplier invoice and purchase return, newest first."
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/80 p-3 shadow-[var(--elevation-soft)] sm:flex-row sm:flex-wrap sm:items-end">
        <div className="space-y-1">
          <label
            htmlFor="history-organization"
            className="block text-[0.6875rem] font-medium text-muted-foreground"
          >
            Organization
          </label>
          <select
            id="history-organization"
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

        <div className="space-y-1">
          <label
            htmlFor="history-supplier"
            className="block text-[0.6875rem] font-medium text-muted-foreground"
          >
            Supplier
          </label>
          <select
            id="history-supplier"
            className={cn(selectClassName, 'w-full sm:w-56')}
            value={supplierId}
            onChange={(event) => setSupplierId(event.target.value)}
          >
            <option value="">All suppliers</option>
            {(suppliers.data ?? []).map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryTile
          tone="sand"
          label="Supplier invoices"
          value={String(invoices.data?.length ?? 0)}
          hint="Recorded documents"
          icon={<ReceiptText className="size-4" aria-hidden="true" />}
        />
        <SummaryTile
          tone="leaf"
          label="Invoiced value"
          value={formatCurrency(documentTotals(organizationInvoices), currency)}
          hint={
            organizationInvoices.length === (invoices.data?.length ?? 0)
              ? 'All filtered invoices'
              : `${organizationInvoices.length} of ${invoices.data?.length ?? 0} invoices in ${currency}`
          }
          icon={<Truck className="size-4" aria-hidden="true" />}
        />
        <SummaryTile
          tone="clay"
          label="Purchase returns"
          value={String(returns.data?.length ?? 0)}
          hint="Stock sent back"
          icon={<RotateCcw className="size-4" aria-hidden="true" />}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="relative isolate overflow-hidden">
          <Mandala className="pointer-events-none absolute -top-24 -right-20 size-64 text-gold opacity-[0.045]" />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-gold to-success"
          />
          <CardHeader>
            <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
              Vendor bills
            </p>
            <CardTitle className="flex items-center gap-2 font-display text-xl">
              <ReceiptText className="size-4" aria-hidden="true" />
              Supplier invoices
            </CardTitle>
            <CardDescription>
              Invoices are matched against received purchase order quantities.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <DocumentError error={invoices.error} retry={() => void invoices.refetch()} />
            {invoices.isPending ? <DocumentLoading label="Loading invoices…" /> : null}
            {!invoices.isPending && (invoices.data?.length ?? 0) === 0 ? (
              <EmptyDocument
                title="No supplier invoices"
                description="Record an invoice from a received purchase order."
              />
            ) : null}
            {invoices.data?.map((invoice) => (
              <div
                key={invoice.id}
                className="rounded-xl border border-border/60 bg-card/60 px-3 py-2.5 transition-colors hover:bg-secondary/30"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-medium">{invoice.supplierInvoiceNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {invoice.supplier.name} · {formatDate(invoice.invoiceDate, timeZone)} · due{' '}
                      {invoice.dueDate ? formatDate(invoice.dueDate, timeZone) : '—'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">
                      {formatCurrency(invoice.total, invoice.currency)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {documentUnits(invoice.items)} units
                    </p>
                  </div>
                </div>
                {invoice.notes ? (
                  <p className="mt-1 text-xs text-muted-foreground">{invoice.notes}</p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="relative isolate overflow-hidden">
          <Mandala className="pointer-events-none absolute -bottom-24 -left-20 size-64 text-primary opacity-[0.04]" />
          <CardHeader>
            <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
              Goods sent back
            </p>
            <CardTitle className="flex items-center gap-2 font-display text-xl">
              <RotateCcw className="size-4" aria-hidden="true" />
              Purchase returns
            </CardTitle>
            <CardDescription>
              Returns reduce stock through the append-only inventory ledger.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <DocumentError error={returns.error} retry={() => void returns.refetch()} />
            {returns.isPending ? <DocumentLoading label="Loading returns…" /> : null}
            {!returns.isPending && (returns.data?.length ?? 0) === 0 ? (
              <EmptyDocument
                title="No purchase returns"
                description="Return damaged or excess goods from a received order."
              />
            ) : null}
            {returns.data?.map((purchaseReturn) => (
              <div
                key={purchaseReturn.id}
                className="rounded-xl border border-border/60 bg-card/60 px-3 py-2.5 transition-colors hover:bg-secondary/30"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-medium">{purchaseReturn.returnNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {purchaseReturn.supplier.name} · {purchaseReturn.reason.replace('_', ' ')} ·{' '}
                      {formatDateTime(purchaseReturn.returnedAt, timeZone)}
                    </p>
                  </div>
                  <Badge variant="outline">{documentUnits(purchaseReturn.items)} units</Badge>
                </div>
                {purchaseReturn.note ? (
                  <p className="mt-1 text-xs text-muted-foreground">{purchaseReturn.note}</p>
                ) : null}
                <p className="mt-1 text-xs text-muted-foreground">
                  By {purchaseReturn.createdBy.displayName}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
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

function DocumentLoading({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}

function DocumentError({ error, retry }: { error: unknown; retry: () => void }) {
  if (!error) {
    return null;
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      <span>{getErrorMessage(error)}</span>
      <Button variant="outline" size="sm" onClick={retry}>
        <RefreshCw aria-hidden="true" />
        Retry
      </Button>
    </div>
  );
}

function EmptyDocument({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{description}</p>
    </div>
  );
}
