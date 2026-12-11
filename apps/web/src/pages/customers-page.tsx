import type { Customer, CreateCustomerRequest, UpdateCustomerRequest } from '@retailflow/contracts';
import {
  Coins,
  History,
  LoaderCircle,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import { useDeferredValue, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/use-session';
import {
  customerInitials,
  validateCustomerForm,
  type CustomerFormErrors,
  type CustomerFormValues,
} from '@/features/customers/helpers';
import {
  useCreateCustomer,
  useCustomerCredit,
  useCustomerDirectory,
  useUpdateCustomer,
} from '@/features/customers/use-customer-queries';
import { formatCurrency, formatDateTime, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

function initialCustomerForm(customer: Customer | undefined): CustomerFormValues {
  if (!customer) {
    return { name: '', phone: '', email: '', gstin: '', address: '' };
  }

  return {
    name: customer.name,
    phone: customer.phone ?? '',
    email: customer.email ?? '',
    gstin: customer.gstin ?? '',
    address: customer.address ?? '',
  };
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return message ? (
    <p id={id} className="text-xs leading-5 text-destructive">
      {message}
    </p>
  ) : null;
}

function CustomerFormModal({
  organizationId,
  customer,
  onClose,
}: {
  organizationId: string;
  customer?: Customer;
  onClose: () => void;
}) {
  const createMutation = useCreateCustomer(organizationId);
  const updateMutation = useUpdateCustomer(organizationId);
  const [form, setForm] = useState<CustomerFormValues>(() => initialCustomerForm(customer));
  const [fieldErrors, setFieldErrors] = useState<CustomerFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = createMutation.isPending || updateMutation.isPending;

  function update<K extends keyof CustomerFormValues>(key: K, value: CustomerFormValues[K]): void {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) {
        return current;
      }

      const next = { ...current };
      delete next[key];
      return next;
    });
    setFormError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);

    const errors = validateCustomerForm(form);
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      setFormError('Check the highlighted fields before saving.');
      return;
    }

    const name = form.name.trim();
    const phone = form.phone.trim();
    const email = form.email.trim();
    const gstin = form.gstin.trim().toUpperCase();
    const address = form.address.trim();

    if (customer) {
      const input: UpdateCustomerRequest = {
        name,
        phone: phone ? phone : null,
        email: email ? email : null,
        gstin: gstin ? gstin : null,
        address: address ? address : null,
      };

      updateMutation.mutate(
        { customerId: customer.id, input },
        {
          onSuccess: onClose,
          onError: (error) => setFormError(getErrorMessage(error)),
        },
      );
      return;
    }

    const input: CreateCustomerRequest = {
      name,
      ...(phone ? { phone } : {}),
      ...(email ? { email } : {}),
      ...(gstin ? { gstin } : {}),
      ...(address ? { address } : {}),
    };

    createMutation.mutate(input, {
      onSuccess: onClose,
      onError: (error) => setFormError(getErrorMessage(error)),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={customer ? `Edit ${customer.name}` : 'Add a customer'}
      description={
        customer
          ? 'Contact changes apply to future invoices. Past invoices keep their customer snapshot.'
          : 'Customers can be attached to a sale at the register to keep repeat-purchase contact details.'
      }
      size="md"
      closeDisabled={pending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="customer-form" disabled={pending}>
            {pending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : customer ? null : (
              <Plus aria-hidden="true" />
            )}
            {customer ? 'Save changes' : 'Add customer'}
          </Button>
        </div>
      }
    >
      <form id="customer-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
        {formError ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
          >
            {formError}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="customer-name">Customer name</Label>
            <Input
              id="customer-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Meera Krishnan"
              autoFocus
              aria-invalid={Boolean(fieldErrors.name)}
              {...(fieldErrors.name ? { 'aria-describedby': 'customer-name-error' } : {})}
            />
            <FieldError id="customer-name-error" message={fieldErrors.name} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="customer-phone">Phone (optional)</Label>
            <Input
              id="customer-phone"
              type="tel"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              placeholder="+91 98400 12345"
              autoComplete="tel"
              aria-invalid={Boolean(fieldErrors.phone)}
              {...(fieldErrors.phone ? { 'aria-describedby': 'customer-phone-error' } : {})}
            />
            <FieldError id="customer-phone-error" message={fieldErrors.phone} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="customer-email">Email (optional)</Label>
            <Input
              id="customer-email"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              placeholder="meera@example.com"
              autoComplete="email"
              aria-invalid={Boolean(fieldErrors.email)}
              {...(fieldErrors.email ? { 'aria-describedby': 'customer-email-error' } : {})}
            />
            <FieldError id="customer-email-error" message={fieldErrors.email} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="customer-gstin">GSTIN (optional)</Label>
            <Input
              id="customer-gstin"
              value={form.gstin}
              onChange={(event) => update('gstin', event.target.value.toUpperCase())}
              placeholder="33ABCDE1234F1Z5"
              className="font-mono"
              autoCapitalize="characters"
              aria-invalid={Boolean(fieldErrors.gstin)}
              {...(fieldErrors.gstin ? { 'aria-describedby': 'customer-gstin-error' } : {})}
            />
            <FieldError id="customer-gstin-error" message={fieldErrors.gstin} />
            <p className="text-[0.6875rem] text-muted-foreground">
              Add a GSTIN when the customer needs a business invoice.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="customer-address">Billing address (optional)</Label>
            <textarea
              id="customer-address"
              value={form.address}
              onChange={(event) => update('address', event.target.value)}
              placeholder="18 Kasturi Street, Adyar, Chennai 600020"
              rows={3}
              maxLength={500}
              className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25"
              aria-invalid={Boolean(fieldErrors.address)}
              {...(fieldErrors.address ? { 'aria-describedby': 'customer-address-error' } : {})}
            />
            <FieldError id="customer-address-error" message={fieldErrors.address} />
          </div>
        </div>
      </form>
    </Modal>
  );
}

function CustomerCreditModal({
  organizationId,
  customer,
  currency,
  timeZone,
  onClose,
}: {
  organizationId: string;
  customer: Customer;
  currency: string;
  timeZone: string;
  onClose: () => void;
}) {
  const credit = useCustomerCredit(organizationId, customer.id);

  return (
    <Modal
      open
      onClose={onClose}
      title={`Store credit · ${customer.name}`}
      description="Every credit issue, redemption, and void restoration is kept in an append-only ledger."
      size="lg"
      footer={
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {credit.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : credit.isError ? (
        <p className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">
          {getErrorMessage(credit.error)}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-gold/30 bg-gold/10 px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-medium">
              <Coins className="size-4 text-warning" aria-hidden="true" />
              Available balance
            </span>
            <span className="font-display text-xl font-semibold tabular-nums">
              {formatCurrency(credit.data.balance, currency)}
            </span>
          </div>

          {credit.data.entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
              <p className="text-sm font-medium">No store credit activity yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Issue store credit from a return or redeem it at the register.
              </p>
            </div>
          ) : (
            <div
              className="overflow-x-auto"
              role="region"
              aria-label={`Store credit ledger for ${customer.name}`}
              tabIndex={0}
            >
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                    <th scope="col" className="px-2 py-2 font-bold">
                      Date
                    </th>
                    <th scope="col" className="px-2 py-2 font-bold">
                      Activity
                    </th>
                    <th scope="col" className="px-2 py-2 font-bold">
                      Branch
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-bold">
                      Amount
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-bold">
                      Balance
                    </th>
                    <th scope="col" className="px-2 py-2 font-bold">
                      Note
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {credit.data.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-2 py-2.5 text-xs whitespace-nowrap text-muted-foreground">
                        {formatDateTime(entry.createdAt, timeZone)}
                      </td>
                      <td className="px-2 py-2.5">
                        <Badge
                          variant={
                            entry.type === 'ISSUE'
                              ? 'success'
                              : entry.type === 'REDEEM'
                                ? 'warning'
                                : 'outline'
                          }
                        >
                          {entry.type === 'ISSUE'
                            ? 'Issued'
                            : entry.type === 'REDEEM'
                              ? 'Redeemed'
                              : 'Restored'}
                        </Badge>
                      </td>
                      <td className="px-2 py-2.5 text-xs">{entry.branch.name}</td>
                      <td
                        className={cn(
                          'px-2 py-2.5 text-right font-mono text-xs font-medium tabular-nums',
                          entry.type === 'REDEEM' ? 'text-warning' : 'text-success',
                        )}
                      >
                        {entry.type === 'REDEEM' ? '−' : '+'}
                        {formatCurrency(entry.amount, currency)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums">
                        {formatCurrency(entry.balanceAfter, currency)}
                      </td>
                      <td className="px-2 py-2.5 text-xs text-muted-foreground">
                        {entry.note ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function CustomersPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const canRead = organization?.permissions.includes('customer:read') ?? false;
  const canManage = organization?.permissions.includes('customer:manage') ?? false;

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query.trim());
  const [formTarget, setFormTarget] = useState<
    { mode: 'create' } | { mode: 'edit'; customer: Customer } | null
  >(null);
  const [creditTarget, setCreditTarget] = useState<Customer | null>(null);
  const currency = organization?.currency ?? 'INR';

  const customersQuery = useCustomerDirectory(canRead ? organizationId : undefined, deferredQuery);
  const customers = customersQuery.data ?? [];
  const hasQuery = deferredQuery.length > 0;
  const withEmail = customers.filter((customer) => customer.email).length;
  const withGstin = customers.filter((customer) => customer.gstin).length;

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Customers"
          title="Customer directory"
          description="Keep contact details, GSTINs, and billing addresses for repeat customers."
        />
        <EmptyState
          icon={UsersRound}
          title="Customer access required"
          description="Your role does not include the customer:read permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Customers"
        title="Customer directory"
        description="Search the directory, keep GST details current, and edit contact information without touching past invoices."
        actions={
          canManage ? (
            <Button onClick={() => setFormTarget({ mode: 'create' })}>
              <Plus aria-hidden="true" />
              Add customer
            </Button>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="tone-sand rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            {hasQuery ? 'Matching customers' : 'Customers shown'}
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {customersQuery.isPending ? '—' : customers.length}
          </p>
        </div>
        <div className="tone-leaf rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            With email
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {customersQuery.isPending ? '—' : withEmail}
          </p>
        </div>
        <div className="tone-clay rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            With GSTIN
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {customersQuery.isPending ? '—' : withGstin}
          </p>
        </div>
      </div>

      <Card className="py-4">
        <CardContent>
          <Label htmlFor="customer-search">Search customers</Label>
          <div className="relative mt-1.5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="customer-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, phone, email, or GSTIN"
              className="pl-10"
              type="search"
            />
            {query ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute top-1/2 right-1 size-8 -translate-y-1/2"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X aria-hidden="true" />
              </Button>
            ) : null}
          </div>
          <p className="mt-1.5 text-[0.6875rem] text-muted-foreground">
            The directory shows up to 50 matches. Search narrows the list as you type.
          </p>
        </CardContent>
      </Card>

      {customersQuery.error ? (
        <div className="rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {getErrorMessage(customersQuery.error)}
        </div>
      ) : null}

      {customersQuery.isPending ? (
        <Card>
          <CardContent className="space-y-2 py-2">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-11 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : customers.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={hasQuery ? 'No customers match this search' : 'No customers yet'}
          description={
            hasQuery
              ? 'Try a different name, phone number, email, or GSTIN.'
              : canManage
                ? 'Add your first customer to attach contact details and GST information to sales.'
                : 'Ask an owner, administrator, or manager to add customers.'
          }
          action={
            hasQuery ? (
              <Button variant="outline" onClick={() => setQuery('')}>
                Clear search
              </Button>
            ) : canManage ? (
              <Button onClick={() => setFormTarget({ mode: 'create' })}>
                <Plus aria-hidden="true" />
                Add customer
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div
            className="overflow-x-auto"
            role="region"
            aria-label="Customer directory table"
            tabIndex={0}
          >
            <table className="w-full min-w-[56rem] text-sm">
              <caption className="sr-only">
                Customers with contact details, GSTIN, billing address, and last update
              </caption>
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Contact
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    GSTIN
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    Store credit
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Billing address
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Updated
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    {canManage ? 'Edit' : <span className="sr-only">Actions</span>}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {customers.map((customer) => (
                  <tr key={customer.id} className="transition-colors hover:bg-secondary/35">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-[0.6875rem] font-bold text-secondary-foreground"
                          aria-hidden="true"
                        >
                          {customerInitials(customer.name) || (
                            <UserRound className="size-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{customer.name}</p>
                          <p className="text-[0.6875rem] text-muted-foreground">
                            Added {formatDateTime(customer.createdAt, timeZone)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {customer.phone ? (
                        <p className="flex items-center gap-1.5">
                          <Phone
                            className="size-3 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          {customer.phone}
                        </p>
                      ) : null}
                      {customer.email ? (
                        <p className="mt-0.5 flex items-center gap-1.5 text-muted-foreground">
                          <Mail className="size-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{customer.email}</span>
                        </p>
                      ) : null}
                      {!customer.phone && !customer.email ? (
                        <span className="text-muted-foreground">No contact details</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      {customer.gstin ? (
                        <Badge variant="secondary" className="font-mono">
                          {customer.gstin}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Not registered</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={cn(
                            'font-mono text-xs font-medium tabular-nums',
                            Number(customer.creditBalance) > 0
                              ? 'text-success'
                              : 'text-muted-foreground',
                          )}
                        >
                          {formatCurrency(customer.creditBalance, currency)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-[0.6875rem]"
                          onClick={() => setCreditTarget(customer)}
                        >
                          <History aria-hidden="true" />
                          History
                        </Button>
                      </div>
                    </td>
                    <td className="max-w-64 px-4 py-3 text-xs text-muted-foreground">
                      {customer.address ? (
                        <span className="flex items-start gap-1.5">
                          <MapPin className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                          <span className="line-clamp-2" title={customer.address}>
                            {customer.address}
                          </span>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground">
                      {formatDateTime(customer.updatedAt, timeZone)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          onClick={() => setFormTarget({ mode: 'edit', customer })}
                          aria-label={`Edit ${customer.name}`}
                        >
                          <Pencil aria-hidden="true" />
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {creditTarget ? (
        <CustomerCreditModal
          organizationId={organizationId ?? ''}
          customer={creditTarget}
          currency={currency}
          timeZone={timeZone}
          onClose={() => setCreditTarget(null)}
        />
      ) : null}

      {formTarget ? (
        <CustomerFormModal
          key={formTarget.mode === 'edit' ? formTarget.customer.id : 'new-customer'}
          organizationId={organizationId ?? ''}
          {...(formTarget.mode === 'edit' ? { customer: formTarget.customer } : {})}
          onClose={() => setFormTarget(null)}
        />
      ) : null}
    </div>
  );
}
