import type { CreateSupplierRequest, Supplier } from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, LoaderCircle, Plus, Power, RefreshCw, Search, Truck, X } from 'lucide-react';
import { useDeferredValue, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSession } from '@/features/auth/use-session';
import { registerSupplier, updateSupplier } from '@/features/purchasing/api';
import { useSuppliers } from '@/features/purchasing/use-purchasing-queries';
import { getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-9 min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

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
      <Card>
        <CardContent className="grid place-items-center px-6 py-12 text-center">
          <Building2 className="size-7 text-muted-foreground" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-semibold tracking-tight">No organization yet</h1>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Ask an owner to add you to an organization before managing suppliers.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!canRead) {
    return (
      <Card>
        <CardContent className="grid place-items-center px-6 py-12 text-center">
          <Truck className="size-7 text-muted-foreground" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-semibold tracking-tight">
            Supplier access is restricted
          </h1>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Your role does not include the <code className="font-mono">supplier:read</code>{' '}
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
              <Truck aria-hidden="true" />
              Suppliers
            </Badge>
            <Badge variant="muted">{organization?.slug}</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Supplier directory</h1>
          <p className="text-sm text-muted-foreground">
            Register vendors, keep contact details current, and control who can be purchased from.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <label
              htmlFor="supplier-organization"
              className="text-[0.6875rem] font-medium text-muted-foreground"
            >
              Organization
            </label>
            <div className="relative">
              <Building2
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <select
                id="supplier-organization"
                className={cn(selectClassName, 'w-full pl-8 sm:w-56')}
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
        </div>
      </div>

      {formOpen && canManage ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Register a supplier</CardTitle>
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
                    placeholder="Hudson Valley Produce"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-contact">Contact name</Label>
                  <Input
                    id="supplier-contact"
                    value={form.contactName}
                    onChange={(event) => setForm({ ...form, contactName: event.target.value })}
                    placeholder="Dana Whitfield"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="supplier-phone">Phone</Label>
                  <Input
                    id="supplier-phone"
                    value={form.phone}
                    onChange={(event) => setForm({ ...form, phone: event.target.value })}
                    placeholder="5550102001"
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
                    placeholder="27AAPFU0939F1ZV"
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
                    placeholder="42 Orchard Lane, Kingston"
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
                <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Suppliers</CardTitle>
          <CardDescription>
            {suppliers.data?.length ?? 0} supplier{(suppliers.data?.length ?? 0) === 1 ? '' : 's'}{' '}
            in this organization.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="pl-9"
              placeholder="Search by name, contact, phone, email, or GSTIN"
              aria-label="Search suppliers"
            />
          </div>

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
            <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {getErrorMessage(statusMutation.error)}
            </p>
          ) : null}

          {suppliers.isPending ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Loading suppliers…
            </div>
          ) : null}

          {!suppliers.isPending && (suppliers.data?.length ?? 0) === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center">
              <Truck className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium">No suppliers found</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {query.trim()
                  ? 'Try a different search term.'
                  : 'Register the first supplier to start purchasing.'}
              </p>
            </div>
          ) : null}

          {(suppliers.data?.length ?? 0) > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[54rem] text-left text-sm">
                <thead className="border-b border-border text-[0.6875rem] tracking-wider text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Supplier</th>
                    <th className="px-3 py-2 font-semibold">Contact</th>
                    <th className="px-3 py-2 font-semibold">GSTIN</th>
                    <th className="px-3 py-2 font-semibold">Terms</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                    <th className="px-3 py-2 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.data?.map((supplier) => (
                    <tr key={supplier.id} className="border-b border-border/60 last:border-0">
                      <td className="px-3 py-3">
                        <p className="font-medium">{supplier.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {supplier.address ?? 'No address'}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p>{supplier.contactName ?? '—'}</p>
                        <p className="text-xs text-muted-foreground">
                          {supplier.phone ?? supplier.email ?? '—'}
                        </p>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs">{supplier.gstin ?? '—'}</td>
                      <td className="px-3 py-3">{supplier.paymentTermsDays} days</td>
                      <td className="px-3 py-3">{statusBadge(supplier.status)}</td>
                      <td className="px-3 py-3 text-right">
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
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
