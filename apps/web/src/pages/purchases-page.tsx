import type { PurchaseOrderStatus } from '@retailflow/contracts';
import {
  ArrowLeft,
  Building2,
  ClipboardList,
  LoaderCircle,
  Plus,
  RefreshCw,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Mandala, PageOrnament } from '@/components/ui/mandala';
import { PageHeader } from '@/components/ui/page-header';
import { useSession } from '@/features/auth/use-session';
import { useBranches } from '@/features/pos/use-pos-queries';
import { PurchaseOrderDetail } from '@/features/purchasing/purchase-order-detail';
import { PurchaseOrderForm } from '@/features/purchasing/purchase-order-form';
import {
  usePurchaseOrder,
  usePurchaseOrders,
  useSuppliers,
} from '@/features/purchasing/use-purchasing-queries';
import { formatCurrency, formatDateTime, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

function statusBadge(status: PurchaseOrderStatus) {
  if (status === 'RECEIVED') {
    return <Badge variant="success">Received</Badge>;
  }
  if (status === 'PARTIALLY_RECEIVED') {
    return <Badge variant="warning">Partially received</Badge>;
  }
  if (status === 'ORDERED') {
    return <Badge variant="default">Ordered</Badge>;
  }
  if (status === 'CANCELLED') {
    return <Badge variant="destructive">Cancelled</Badge>;
  }
  return <Badge variant="muted">Draft</Badge>;
}

export function PurchasesPage() {
  const session = useSession();
  const [organizationId, setOrganizationId] = useState<string | undefined>();
  const [branchId, setBranchId] = useState<string | undefined>();
  const [selectedOrderId, setSelectedOrderId] = useState<string | undefined>();
  const [formOpen, setFormOpen] = useState(false);

  const organizations = session.data?.organizations ?? [];
  const organization =
    organizations.find((entry) => entry.id === organizationId) ?? organizations[0];
  const canRead = organization?.permissions.includes('purchase:read') ?? false;
  const canManage = organization?.permissions.includes('purchase:manage') ?? false;
  const canReturn = organization?.permissions.includes('purchase:return') ?? false;
  const readableOrganizationId = canRead ? organization?.id : undefined;

  const branches = useBranches(readableOrganizationId);
  const suppliers = useSuppliers(readableOrganizationId, '');
  const orders = usePurchaseOrders(readableOrganizationId);
  const detail = usePurchaseOrder(readableOrganizationId, selectedOrderId);

  const activeBranch =
    branches.data?.find((branch) => branch.id === branchId && branch.isActive) ??
    branches.data?.find((branch) => branch.isActive) ??
    branches.data?.[0];
  const activeSuppliers = suppliers.data?.filter((supplier) => supplier.status === 'ACTIVE') ?? [];

  function switchOrganization(nextOrganizationId: string): void {
    setOrganizationId(nextOrganizationId);
    setBranchId(undefined);
    setSelectedOrderId(undefined);
    setFormOpen(false);
  }

  if (!session.data) {
    return null;
  }

  if (organizations.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization yet"
        description="Ask an owner to add you to an organization before managing purchase orders."
      />
    );
  }

  if (!canRead) {
    return (
      <EmptyState
        icon={ShoppingCart}
        title="Purchasing access is restricted"
        description="Your role does not include the purchase:read permission."
      />
    );
  }

  return (
    <div className="relative isolate space-y-5">
      <PageOrnament />

      <PageHeader
        eyebrow="Purchasing"
        title="Purchase orders"
        description="Draft orders, receive stock, record supplier invoices, and return goods to vendors."
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/80 p-3 shadow-[var(--elevation-soft)] sm:flex-row sm:flex-wrap sm:items-end">
        <div className="space-y-1">
          <label
            htmlFor="purchase-organization"
            className="block text-[0.6875rem] font-medium text-muted-foreground"
          >
            Organization
          </label>
          <select
            id="purchase-organization"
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
            htmlFor="purchase-branch"
            className="block text-[0.6875rem] font-medium text-muted-foreground"
          >
            Receiving branch
          </label>
          <select
            id="purchase-branch"
            className={cn(selectClassName, 'w-full sm:w-44')}
            value={activeBranch?.id ?? ''}
            onChange={(event) => setBranchId(event.target.value)}
            disabled={!branches.data || branches.data.length < 2}
          >
            {(branches.data ?? []).map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} ({branch.code})
              </option>
            ))}
          </select>
        </div>

        {canManage ? (
          <Button
            className="sm:ml-auto"
            onClick={() => {
              setSelectedOrderId(undefined);
              setFormOpen((open) => !open);
            }}
          >
            {formOpen ? <X aria-hidden="true" /> : <Plus aria-hidden="true" />}
            {formOpen ? 'Close form' : 'New purchase order'}
          </Button>
        ) : null}
      </div>

      {formOpen && canManage && organization && activeBranch ? (
        <PurchaseOrderForm
          organizationId={organization.id}
          branchId={activeBranch.id}
          suppliers={activeSuppliers}
          onCreated={(order) => {
            setFormOpen(false);
            setSelectedOrderId(order.id);
          }}
          onCancel={() => setFormOpen(false)}
        />
      ) : null}

      {formOpen && canManage && !activeBranch && branches.isSuccess ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Create an active branch before raising purchase orders.
          </CardContent>
        </Card>
      ) : null}

      {selectedOrderId ? (
        <div className="space-y-3">
          <Button variant="ghost" size="sm" onClick={() => setSelectedOrderId(undefined)}>
            <ArrowLeft aria-hidden="true" />
            Back to purchase orders
          </Button>

          {detail.isPending ? (
            <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-card px-4 py-10 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Loading purchase order…
            </div>
          ) : null}

          {detail.isError ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <span>{getErrorMessage(detail.error)}</span>
              <Button variant="outline" size="sm" onClick={() => void detail.refetch()}>
                <RefreshCw aria-hidden="true" />
                Retry
              </Button>
            </div>
          ) : null}

          {detail.data && organization ? (
            <PurchaseOrderDetail
              organizationId={organization.id}
              order={detail.data}
              canManage={canManage}
              canReturn={canReturn}
            />
          ) : null}
        </div>
      ) : (
        <Card className="relative isolate overflow-hidden">
          <Mandala className="pointer-events-none absolute -top-24 -right-20 size-64 text-gold opacity-[0.045]" />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-gold to-success"
          />
          <CardHeader>
            <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
              Order book
            </p>
            <CardTitle className="font-display text-xl">Purchase orders</CardTitle>
            <CardDescription>
              {orders.data?.length ?? 0} order{(orders.data?.length ?? 0) === 1 ? '' : 's'} in this
              organization.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {orders.isError ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <span>{getErrorMessage(orders.error)}</span>
                <Button variant="outline" size="sm" onClick={() => void orders.refetch()}>
                  <RefreshCw aria-hidden="true" />
                  Retry
                </Button>
              </div>
            ) : null}

            {orders.isPending ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Loading purchase orders…
              </div>
            ) : null}

            {!orders.isPending && (orders.data?.length ?? 0) === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No purchase orders yet"
                description={
                  canManage
                    ? 'Create a draft order, then mark it ordered when it is sent to the supplier.'
                    : 'Orders raised by your team will appear here.'
                }
                action={
                  canManage ? (
                    <Button onClick={() => setFormOpen(true)}>
                      <Plus aria-hidden="true" />
                      New purchase order
                    </Button>
                  ) : undefined
                }
                className="border-0 bg-transparent py-6"
              />
            ) : null}

            {(orders.data?.length ?? 0) > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[54rem] text-left text-sm">
                  <thead className="border-y border-border/70 bg-muted/35 text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Order</th>
                      <th className="px-3 py-2 font-semibold">Supplier</th>
                      <th className="px-3 py-2 font-semibold">Branch</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Expected</th>
                      <th className="px-3 py-2 text-right font-semibold">Total</th>
                      <th className="px-3 py-2 font-semibold">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.data?.map((order) => (
                      <tr
                        key={order.id}
                        className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40"
                        onClick={() => {
                          setSelectedOrderId(order.id);
                          setFormOpen(false);
                        }}
                      >
                        <td className="px-3 py-3 font-medium">{order.orderNumber}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <Truck className="size-3.5 text-muted-foreground" aria-hidden="true" />
                            {order.supplier.name}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          {order.branch.name} ({order.branch.code})
                        </td>
                        <td className="px-3 py-3">{statusBadge(order.status)}</td>
                        <td className="px-3 py-3 text-muted-foreground">
                          {order.expectedDate ?? '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-medium">
                          {formatCurrency(order.total, order.currency)}
                        </td>
                        <td className="px-3 py-3 text-xs text-muted-foreground">
                          {formatDateTime(order.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
