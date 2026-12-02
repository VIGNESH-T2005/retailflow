import { Building2, LoaderCircle, ReceiptText, RefreshCw, RotateCcw, Truck } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSession } from '@/features/auth/use-session';
import {
  usePurchaseReturns,
  useSupplierInvoices,
  useSuppliers,
} from '@/features/purchasing/use-purchasing-queries';
import { formatCurrency, formatDateTime, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-9 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

function documentTotals(invoices: Array<{ total: string }>): number {
  return invoices.reduce((total, invoice) => total + Number(invoice.total), 0);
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
  const currency = invoices.data?.[0]?.currency ?? 'USD';

  function switchOrganization(nextOrganizationId: string): void {
    setOrganizationId(nextOrganizationId);
    setSupplierId('');
  }

  if (!session.data) {
    return null;
  }

  if (organizations.length === 0) {
    return (
      <Card>
        <CardContent className="grid place-items-center px-6 py-12 text-center">
          <Building2 className="size-7 text-muted-foreground" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-semibold tracking-tight">No organization yet</h1>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Ask an owner to add you to an organization before reviewing purchase history.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!canRead) {
    return (
      <Card>
        <CardContent className="grid place-items-center px-6 py-12 text-center">
          <ReceiptText className="size-7 text-muted-foreground" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-semibold tracking-tight">
            Purchase history is restricted
          </h1>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Your role does not include the <code className="font-mono">purchase:read</code>{' '}
            permission.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary">
              <ReceiptText aria-hidden="true" />
              Purchase history
            </Badge>
            <Badge variant="muted">{organization?.slug}</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Supplier documents</h1>
          <p className="text-sm text-muted-foreground">
            Every recorded supplier invoice and purchase return, newest first.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <label
              htmlFor="history-organization"
              className="text-[0.6875rem] font-medium text-muted-foreground"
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
              className="text-[0.6875rem] font-medium text-muted-foreground"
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
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryTile
          label="Supplier invoices"
          value={String(invoices.data?.length ?? 0)}
          hint="Recorded documents"
          icon={<ReceiptText className="size-4" aria-hidden="true" />}
        />
        <SummaryTile
          label="Invoiced value"
          value={formatCurrency(documentTotals(invoices.data ?? []), currency)}
          hint="All filtered invoices"
          icon={<Truck className="size-4" aria-hidden="true" />}
        />
        <SummaryTile
          label="Purchase returns"
          value={String(returns.data?.length ?? 0)}
          hint="Stock sent back"
          icon={<RotateCcw className="size-4" aria-hidden="true" />}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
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
              <div key={invoice.id} className="rounded-xl border border-border/60 px-3 py-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{invoice.supplierInvoiceNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {invoice.supplier.name} · {invoice.invoiceDate} · due {invoice.dueDate ?? '—'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold">
                      {formatCurrency(invoice.total, invoice.currency)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {invoice.items
                        .reduce((total, item) => total + Number(item.quantity), 0)
                        .toFixed(3)}{' '}
                      units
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

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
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
                className="rounded-xl border border-border/60 px-3 py-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{purchaseReturn.returnNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {purchaseReturn.supplier.name} · {purchaseReturn.reason.replace('_', ' ')} ·{' '}
                      {formatDateTime(purchaseReturn.returnedAt)}
                    </p>
                  </div>
                  <Badge variant="outline">
                    {purchaseReturn.items
                      .reduce((total, item) => total + Number(item.quantity), 0)
                      .toFixed(3)}{' '}
                    units
                  </Badge>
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
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="space-y-1">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          {icon}
          {label}
        </div>
        <p className="text-2xl font-semibold tracking-tight">{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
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
    <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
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
    <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{description}</p>
    </div>
  );
}
