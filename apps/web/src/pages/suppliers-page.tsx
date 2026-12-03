import type { CreateSupplierRequest, Supplier } from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  Plus,
  Power,
  RefreshCw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { useDeferredValue, useState, type FormEvent, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mandala, PageOrnament } from '@/components/ui/mandala';
import { PageHeader } from '@/components/ui/page-header';
import { useSession } from '@/features/auth/use-session';
import { registerSupplier, updateSupplier } from '@/features/purchasing/api';
import { useSuppliers } from '@/features/purchasing/use-purchasing-queries';
import { getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 min-w-0 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

interface SupplierFormState {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  paymentTermsDays: string;
  notes: string;
}

const emptyForm: SupplierFormState = {
  name: '',
  contactName: '',
  phone: '',
  email: '',
  gstin: '',
  address: '',
  paymentTermsDays: '30',
  notes: '',
};

function statusBadge(status: Supplier['status']) {
  if (status === 'ACTIVE') {
    return <Badge variant="success">Active</Badge>;
  }

  if (status === 'INACTIVE') {
    return <Badge variant="warning">Inactive</Badge>;
  }

  return <Badge variant="muted">Archived</Badge>;
}

function initialsFrom(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function SupplierAvatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-xl bg-secondary text-[0.6875rem] font-bold text-secondary-foreground"
    >
      {initialsFrom(name) || '—'}
    </span>
  );
}

function ContactLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="text-muted-foreground/70">{icon}</span>
      <span className="truncate">{children}</span>
    </span>
  );
}

export function SuppliersPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const [organizationId, setOrganizationId] = useState<string | undefined>();
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<SupplierFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);

  const organizations = session.data?.organizations ?? [];
  const organization =
    organizations.find((entry) => entry.id === organizationId) ?? organizations[0];
  const canRead = organization?.permissions.includes('supplier:read') ?? false;
  const canManage = organization?.permissions.includes('supplier:manage') ?? false;
  const suppliers = useSuppliers(canRead ? organization?.id : undefined, deferredQuery);

  const createMutation = useMutation({
    mutationFn: (input: CreateSupplierRequest) => {
      if (!organization) {
        throw new Error('Choose an organization first.');
      }

      return registerSupplier(organization.id, input);
    },
    onSuccess: () => {
      setForm(emptyForm);
      setFormOpen(false);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['suppliers', organization?.id] });
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: (supplier: Supplier) => {
      if (!organization) {
        throw new Error('Choose an organization first.');
      }

      return updateSupplier(organization.id, supplier.id, {
        status: supplier.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['suppliers', organization?.id] });
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);

    const name = form.name.trim();
    if (name.length < 2) {
      setFormError('Supplier name must be at least 2 characters.');
      return;
    }

    const paymentTermsDays = Number.parseInt(form.paymentTermsDays, 10);
    if (!Number.isFinite(paymentTermsDays) || paymentTermsDays < 0 || paymentTermsDays > 365) {
      setFormError('Payment terms must be between 0 and 365 days.');
      return;
    }

    const optional = (value: string) => {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    };

    createMutation.mutate({
      name,
      paymentTermsDays,
      status: 'ACTIVE',
      ...(optional(form.contactName) ? { contactName: optional(form.contactName) } : {}),
      ...(optional(form.phone) ? { phone: optional(form.phone) } : {}),
      ...(optional(form.email) ? { email: optional(form.email) } : {}),
      ...(optional(form.gstin) ? { gstin: optional(form.gstin) } : {}),
      ...(optional(form.address) ? { address: optional(form.address) } : {}),
      ...(optional(form.notes) ? { notes: optional(form.notes) } : {}),
    });
  }

  if (!session.data) {
    return null;
  }

  if (organizations.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization yet"
        description="Ask an owner to add you to an organization before managing suppliers."
      />
    );
  }

  if (!canRead) {
    return (
      <EmptyState
        icon={Truck}
        title="Supplier access is restricted"
        description="Your role does not include the supplier:read permission."
      />
    );
  }

  const supplierCount = suppliers.data?.length ?? 0;
  const activeCount = (suppliers.data ?? []).filter(
    (supplier) => supplier.status === 'ACTIVE',
  ).length;
  const averageTerms =
    supplierCount === 0
      ? 0
      : Math.round(
          (suppliers.data ?? []).reduce((total, supplier) => total + supplier.paymentTermsDays, 0) /
            supplierCount,
        );

  return (
    <div className="relative isolate space-y-5">
      <PageOrnament />

      <PageHeader
        eyebrow="Supply chain"
        title="Supplier directory"
        description="Register vendors, keep contact details current, and control who can be purchased from."
        actions={
          <>
            <div className="flex items-center gap-2">
              <label htmlFor="supplier-organization" className="sr-only">
                Organization
              </label>
              <div className="relative">
                <Building2
                  className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <select
                  id="supplier-organization"
                  className={cn(selectClassName, 'w-full pl-9 sm:w-56')}
                  value={organization?.id ?? ''}
                  onChange={(event) => setOrganizationId(event.target.value)}
                  disabled={organizations.length < 2}
                >
                  {organizations.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {canManage ? (
              <Button onClick={() => setFormOpen((open) => !open)}>
                {formOpen ? <X aria-hidden="true" /> : <Plus aria-hidden="true" />}
                {formOpen ? 'Close form' : 'Register supplier'}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="tone-sand rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            In the directory
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {suppliers.isPending ? '—' : supplierCount}
          </p>
        </div>
        <div className="tone-leaf rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            Active vendors
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {suppliers.isPending ? '—' : activeCount}
          </p>
        </div>
        <div className="tone-clay rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            Average terms
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {suppliers.isPending ? '—' : `${averageTerms} days`}
          </p>
        </div>
      </div>

      {formOpen && canManage ? (
        <Card className="relative isolate overflow-hidden">
          <Mandala className="pointer-events-none absolute -top-20 -right-16 size-56 text-primary opacity-[0.05]" />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-gold to-success"
          />
          <CardHeader>
            <CardTitle className="font-display text-xl">Register a supplier</CardTitle>
            <CardDescription>
              Only active suppliers can be selected on new purchase orders.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-name">Supplier name</Label>
                  <Input
                    id="supplier-name"
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder="Koyambedu Fresh Produce"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-contact">Contact name</Label>
                  <Input
                    id="supplier-contact"
                    value={form.contactName}
                    onChange={(event) => setForm({ ...form, contactName: event.target.value })}
                    placeholder="S. Ramesh"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-phone">Phone</Label>
                  <Input
                    id="supplier-phone"
                    value={form.phone}
                    onChange={(event) => setForm({ ...form, phone: event.target.value })}
                    placeholder="+91 44 4000 2001"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-email">Email</Label>
                  <Input
                    id="supplier-email"
                    type="email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                    placeholder="orders@supplier.test"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-gstin">GSTIN</Label>
                  <Input
                    id="supplier-gstin"
                    value={form.gstin}
                    onChange={(event) => setForm({ ...form, gstin: event.target.value })}
                    placeholder="Optional"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-terms">Payment terms (days)</Label>
                  <Input
                    id="supplier-terms"
                    type="number"
                    min={0}
                    max={365}
                    value={form.paymentTermsDays}
                    onChange={(event) => setForm({ ...form, paymentTermsDays: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="supplier-address">Address</Label>
                  <Input
                    id="supplier-address"
                    value={form.address}
                    onChange={(event) => setForm({ ...form, address: event.target.value })}
                    placeholder="Koyambedu Wholesale Market, Chennai"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-notes">Notes</Label>
                  <Input
                    id="supplier-notes"
                    value={form.notes}
                    onChange={(event) => setForm({ ...form, notes: event.target.value })}
                    placeholder="Delivery window or special terms"
                  />
                </div>
              </div>

              {formError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {formError}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? (
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus aria-hidden="true" />
                  )}
                  Save supplier
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setForm(emptyForm);
                    setFormError(null);
                  }}
                >
                  Reset
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card className="relative isolate overflow-hidden">
        <Mandala className="pointer-events-none absolute -top-24 -right-20 size-64 text-gold opacity-[0.045]" />
        <CardHeader className="gap-3 sm:flex sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
              Vendor book
            </p>
            <CardTitle className="mt-1 font-display text-xl">Suppliers</CardTitle>
            <CardDescription>
              {query.trim()
                ? supplierCount === 0
                  ? 'No suppliers match this search.'
                  : `${supplierCount} matching supplier${supplierCount === 1 ? '' : 's'}.`
                : `${supplierCount} supplier${supplierCount === 1 ? '' : 's'} in this organization.`}
            </CardDescription>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="pl-9"
              placeholder="Search name, contact, phone, or GSTIN"
              aria-label="Search suppliers"
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {suppliers.isError ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <span>{getErrorMessage(suppliers.error)}</span>
              <Button variant="outline" size="sm" onClick={() => void suppliers.refetch()}>
                <RefreshCw aria-hidden="true" />
                Retry
              </Button>
            </div>
          ) : null}

          {statusMutation.isError ? (
            <p
              role="alert"
              className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {getErrorMessage(statusMutation.error)}
            </p>
          ) : null}

          {suppliers.isPending ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Loading suppliers…
            </div>
          ) : null}

          {!suppliers.isPending && supplierCount === 0 ? (
            <EmptyState
              icon={Truck}
              title="No suppliers found"
              description={
                query.trim()
                  ? 'Try a different search term.'
                  : 'Register the first supplier to start purchasing.'
              }
              action={
                canManage && !query.trim() ? (
                  <Button size="sm" onClick={() => setFormOpen(true)}>
                    <Plus aria-hidden="true" />
                    Register supplier
                  </Button>
                ) : undefined
              }
              className="border-0 bg-transparent py-6"
            />
          ) : null}

          {supplierCount > 0 ? (
            <>
              <div className="space-y-2 sm:hidden">
                {suppliers.data?.map((supplier) => (
                  <article
                    key={supplier.id}
                    className="rounded-xl border border-border bg-card/70 p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <SupplierAvatar name={supplier.name} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{supplier.name}</p>
                          <p className="truncate text-[0.6875rem] text-muted-foreground">
                            {supplier.address ?? 'No address'}
                          </p>
                        </div>
                      </div>
                      {statusBadge(supplier.status)}
                    </div>
                    <div className="mt-2.5 space-y-1 border-t border-border/60 pt-2.5">
                      <ContactLine icon={<Phone className="size-3" aria-hidden="true" />}>
                        {supplier.phone ?? '—'}
                      </ContactLine>
                      <ContactLine icon={<Mail className="size-3" aria-hidden="true" />}>
                        {supplier.email ?? '—'}
                      </ContactLine>
                      <ContactLine icon={<MapPin className="size-3" aria-hidden="true" />}>
                        {supplier.gstin ? `GSTIN ${supplier.gstin}` : 'GSTIN not recorded'}
                      </ContactLine>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                      <span className="text-[0.6875rem] text-muted-foreground">
                        Terms · {supplier.paymentTermsDays} days
                      </span>
                      {canManage ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => statusMutation.mutate(supplier)}
                          disabled={statusMutation.isPending}
                        >
                          <Power aria-hidden="true" />
                          {supplier.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </Button>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>

              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[54rem] text-left text-sm">
                  <caption className="sr-only">Suppliers in this organization</caption>
                  <thead>
                    <tr className="border-y border-border/70 bg-muted/35 text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                      <th scope="col" className="px-3 py-2.5 font-bold">
                        Supplier
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-bold">
                        Contact
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-bold">
                        GSTIN
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-bold">
                        Terms
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-bold">
                        Status
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right font-bold">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {suppliers.data?.map((supplier) => (
                      <tr key={supplier.id} className="transition-colors hover:bg-secondary/35">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2.5">
                            <SupplierAvatar name={supplier.name} />
                            <div className="min-w-0">
                              <p className="truncate font-medium">{supplier.name}</p>
                              <p className="mt-0.5 max-w-64 truncate text-xs text-muted-foreground">
                                {supplier.address ?? 'No address'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <p>{supplier.contactName ?? '—'}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {supplier.phone ?? supplier.email ?? '—'}
                          </p>
                        </td>
                        <td className="py-3 pr-3 font-mono text-xs">{supplier.gstin ?? '—'}</td>
                        <td className="py-3 pr-3 text-xs tabular-nums">
                          {supplier.paymentTermsDays} days
                        </td>
                        <td className="py-3 pr-3">{statusBadge(supplier.status)}</td>
                        <td className="py-3 text-right">
                          {canManage ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => statusMutation.mutate(supplier)}
                              disabled={statusMutation.isPending}
                            >
                              <Power aria-hidden="true" />
                              {supplier.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
