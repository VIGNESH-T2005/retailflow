import type { Customer } from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Plus, Search, UserRound, X } from 'lucide-react';
import { type FormEvent, useDeferredValue, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/lib/format';
import { ApiRequestError } from '@/lib/api-client';
import { createCustomerRequest } from './api';
import { useCustomers } from './use-pos-queries';

interface CustomerPickerProps {
  organizationId: string;
  currency: string;
  selected: Customer | null;
  onSelect: (customer: Customer | null) => void;
  disabled?: boolean;
}

interface CustomerForm {
  name: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
}

const emptyForm: CustomerForm = {
  name: '',
  phone: '',
  email: '',
  gstin: '',
  address: '',
};

export function CustomerPicker({
  organizationId,
  currency,
  selected,
  onSelect,
  disabled = false,
}: CustomerPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const deferredQuery = useDeferredValue(query);
  const queryClient = useQueryClient();
  const customers = useCustomers(organizationId, deferredQuery, open);
  const create = useMutation({
    mutationFn: () => {
      const input = {
        name: form.name.trim(),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        ...(form.gstin.trim() ? { gstin: form.gstin.trim() } : {}),
        ...(form.address.trim() ? { address: form.address.trim() } : {}),
      };
      return createCustomerRequest(organizationId, input);
    },
    onSuccess: (customer) => {
      void queryClient.invalidateQueries({
        queryKey: ['pos', 'customers', organizationId],
      });
      onSelect(customer);
      setOpen(false);
      setCreating(false);
      setForm(emptyForm);
      setQuery('');
    },
  });

  function selectCustomer(customer: Customer | null): void {
    onSelect(customer);
    setOpen(false);
    setCreating(false);
    setQuery('');
  }

  function handleCreate(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    create.mutate();
  }

  const createError =
    create.error instanceof ApiRequestError
      ? (create.error.details?.[0]?.message ?? create.error.message)
      : create.error instanceof Error
        ? create.error.message
        : undefined;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">Customer</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2"
          onClick={() => setOpen((value) => !value)}
          disabled={disabled}
          aria-expanded={open}
        >
          {selected ? 'Change' : 'Select'}
          <ChevronDown
            className={cn('transition-transform', open ? 'rotate-180' : '')}
            aria-hidden="true"
          />
        </Button>
      </div>

      {selected ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{selected.name}</p>
            <p className="truncate text-[0.6875rem] text-muted-foreground">
              {selected.phone ?? selected.email ?? 'No contact details'}
            </p>
            {Number(selected.creditBalance) > 0 ? (
              <p className="text-[0.6875rem] font-medium text-success">
                Store credit {formatCurrency(selected.creditBalance, currency)}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            onClick={() => selectCustomer(null)}
            aria-label="Clear customer"
            disabled={disabled}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-border/80 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          <UserRound className="size-3.5" aria-hidden="true" />
          Walk-in customer
        </div>
      )}

      {open ? (
        <div className="space-y-3 rounded-xl border border-border/80 bg-card p-3 shadow-sm">
          {creating ? (
            <form className="space-y-3" onSubmit={handleCreate}>
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold">New customer</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  onClick={() => setCreating(false)}
                  aria-label="Cancel new customer"
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="customer-name">Name</Label>
                <Input
                  id="customer-name"
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, name: event.target.value }))
                  }
                  required
                  minLength={2}
                  maxLength={120}
                  autoFocus
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="customer-phone">Phone</Label>
                  <Input
                    id="customer-phone"
                    value={form.phone}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, phone: event.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="customer-email">Email</Label>
                  <Input
                    id="customer-email"
                    type="email"
                    value={form.email}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, email: event.target.value }))
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="customer-gstin">GSTIN</Label>
                <Input
                  id="customer-gstin"
                  value={form.gstin}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, gstin: event.target.value }))
                  }
                  maxLength={32}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="customer-address">Address</Label>
                <Input
                  id="customer-address"
                  value={form.address}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, address: event.target.value }))
                  }
                  maxLength={500}
                />
              </div>
              {createError ? (
                <p className="text-xs leading-5 text-destructive">{createError}</p>
              ) : null}
              <Button type="submit" size="sm" className="w-full" disabled={create.isPending}>
                {create.isPending ? 'Saving…' : 'Save customer'}
              </Button>
            </form>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search name, phone, GSTIN…"
                    className="h-8 pl-8 text-xs"
                    autoFocus
                  />
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setCreating(true)}>
                  <Plus aria-hidden="true" />
                  New
                </Button>
              </div>

              <button
                type="button"
                onClick={() => selectCustomer(null)}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-2.5 py-2 text-left text-xs hover:bg-accent"
              >
                <span className="flex items-center gap-2">
                  <UserRound className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  Walk-in customer
                </span>
                {selected === null ? <Check className="size-3.5 text-primary" /> : null}
              </button>

              <div className="max-h-64 space-y-1 overflow-y-auto">
                {customers.isPending ? (
                  <p className="px-1 py-2 text-xs text-muted-foreground">Searching customers…</p>
                ) : null}
                {customers.isError ? (
                  <p className="px-1 py-2 text-xs text-destructive">{customers.error.message}</p>
                ) : null}
                {customers.data?.map((customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => selectCustomer(customer)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-accent"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium">{customer.name}</span>
                      <span className="block truncate text-[0.6875rem] text-muted-foreground">
                        {[customer.phone, customer.gstin].filter(Boolean).join(' · ') ||
                          'No contact details'}
                      </span>
                      {Number(customer.creditBalance) > 0 ? (
                        <span className="block text-[0.6875rem] font-medium text-success">
                          Store credit {formatCurrency(customer.creditBalance, currency)}
                        </span>
                      ) : null}
                    </span>
                    {selected?.id === customer.id ? (
                      <Check className="size-3.5 shrink-0 text-primary" />
                    ) : null}
                  </button>
                ))}
                {customers.data?.length === 0 ? (
                  <p className="px-1 py-2 text-xs text-muted-foreground">
                    No customers match this search.
                  </p>
                ) : null}
              </div>
              <Badge variant="muted" className="text-[0.625rem]">
                GSTIN is stored on the invoice snapshot
              </Badge>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
