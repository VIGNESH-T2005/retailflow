import type {
  Branch,
  CreateExpenseCategoryRequest,
  CreateExpenseRequest,
  Expense,
  ExpenseCategory,
  ExpensePaymentMethod,
  ExpenseStatus,
} from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Building2,
  CalendarDays,
  IndianRupee,
  LoaderCircle,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mandala, PageOrnament } from '@/components/ui/mandala';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { TablePagination } from '@/components/ui/table-pagination';
import { Textarea } from '@/components/ui/textarea';
import { useSession } from '@/features/auth/use-session';
import {
  createExpenseCategory,
  recordExpense,
  updateExpenseCategory,
  voidExpense,
} from '@/features/expenses/api';
import { useExpenseCategories, useExpenses } from '@/features/expenses/use-expense-queries';
import { useBranches } from '@/features/pos/use-pos-queries';
import { DEFAULT_CURRENCY, formatCurrency, formatDate, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 12;

const selectClassName =
  'h-10 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

const methodLabels: Record<ExpensePaymentMethod, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
};

function todayInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function statusBadge(status: ExpenseStatus): ReactNode {
  return status === 'RECORDED' ? (
    <Badge variant="success">Recorded</Badge>
  ) : (
    <Badge variant="muted">Voided</Badge>
  );
}

function ExpenseDialog({
  organizationId,
  branches,
  categories,
  timeZone,
  onClose,
  onRecorded,
}: {
  organizationId: string;
  branches: Branch[];
  categories: ExpenseCategory[];
  timeZone: string;
  onClose: () => void;
  onRecorded: () => void;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const today = todayInTimeZone(timeZone);
  const [branchId, setBranchId] = useState(() => branches[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState(
    () => categories.find((category) => category.isActive)?.id ?? '',
  );
  const [businessDate, setBusinessDate] = useState(today);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<ExpensePaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: CreateExpenseRequest) =>
      recordExpense(organizationId, idempotencyKey, input),
    onSuccess: onRecorded,
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  const noOptions = branches.length === 0 || categories.length === 0;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    if (!branchId) {
      setError('Choose the branch that paid this expense.');
      return;
    }
    if (!categoryId) {
      setError('Choose an active expense category.');
      return;
    }
    if (businessDate > today) {
      setError('The expense date cannot be in the future.');
      return;
    }
    if (description.trim().length < 3) {
      setError('Describe the expense with at least 3 characters.');
      return;
    }
    if (!/^\d+(?:\.\d{1,4})?$/.test(amount.trim()) || Number(amount) <= 0) {
      setError('Enter an expense amount greater than zero with up to 4 decimal places.');
      return;
    }

    mutation.mutate({
      branchId,
      categoryId,
      businessDate,
      description: description.trim(),
      amount: amount.trim(),
      method,
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Record operating expense"
      description="Post an expense against a branch and category. Entries are append-only and can be voided later with a reason."
      size="lg"
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="record-expense" disabled={mutation.isPending || noOptions}>
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Plus aria-hidden="true" />
            )}
            Record expense
          </Button>
        </div>
      }
    >
      <form id="record-expense" className="space-y-4" onSubmit={handleSubmit}>
        {noOptions ? (
          <p className="rounded-xl border border-warning/25 bg-warning/10 px-3 py-2 text-sm text-warning">
            Add an active expense category and a branch before recording an expense.
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="expense-branch">Branch</Label>
            <select
              id="expense-branch"
              className={cn(selectClassName, 'w-full')}
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              required
            >
              <option value="">Select branch</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="expense-category">Category</Label>
            <select
              id="expense-category"
              className={cn(selectClassName, 'w-full')}
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              required
            >
              <option value="">Select category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="expense-date">Business date</Label>
            <Input
              id="expense-date"
              type="date"
              max={today}
              value={businessDate}
              onChange={(event) => setBusinessDate(event.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="expense-method">Paid by</Label>
            <select
              id="expense-method"
              className={cn(selectClassName, 'w-full')}
              value={method}
              onChange={(event) => setMethod(event.target.value as ExpensePaymentMethod)}
            >
              {(Object.keys(methodLabels) as ExpensePaymentMethod[]).map((value) => (
                <option key={value} value={value}>
                  {methodLabels[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="expense-amount">Amount</Label>
            <Input
              id="expense-amount"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="expense-reference">Reference</Label>
            <Input
              id="expense-reference"
              placeholder="Bill number, UTR, or voucher"
              maxLength={120}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="expense-description">Description</Label>
            <Input
              id="expense-description"
              placeholder="December shop rent, vegetable transport, electricity bill…"
              maxLength={200}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="expense-notes">Notes</Label>
            <Textarea
              id="expense-notes"
              placeholder="Optional note for the expense ledger"
              maxLength={500}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function VoidExpenseDialog({
  organizationId,
  expense,
  currency,
  timeZone,
  onClose,
  onVoided,
}: {
  organizationId: string;
  expense: Expense;
  currency: string;
  timeZone: string;
  onClose: () => void;
  onVoided: () => void;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (voidReason: string) =>
      voidExpense(organizationId, expense.id, idempotencyKey, { reason: voidReason }),
    onSuccess: onVoided,
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError('Provide a reason of at least 3 characters for voiding this expense.');
      return;
    }

    mutation.mutate(trimmed);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Void ${expense.expenseNumber}`}
      description="Voiding keeps the original expense in history and excludes it from spend totals, payouts, and the day report."
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="void-expense"
            variant="destructive"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Ban aria-hidden="true" />
            )}
            Void expense
          </Button>
        </div>
      }
    >
      <form id="void-expense" className="space-y-4" onSubmit={handleSubmit}>
        <div className="rounded-xl border border-border/70 bg-muted/25 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {expense.category.name} · {expense.description}
            </span>
            <span className="font-display font-semibold tabular-nums">
              {formatCurrency(expense.amount, currency)}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatDate(expense.businessDate, timeZone)} · {expense.branch.name} ·{' '}
            {methodLabels[expense.method]} · recorded by {expense.createdBy.displayName}
          </p>
        </div>

        <div className="space-y-1">
          <Label htmlFor="expense-void-reason">Reason</Label>
          <Textarea
            id="expense-void-reason"
            placeholder="Duplicate entry, wrong amount, posted to the wrong branch…"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function CategoryManager({
  organizationId,
  categories,
  onClose,
}: {
  organizationId: string;
  categories: ExpenseCategory[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [editing, setEditing] = useState<{
    id: string;
    name: string;
    description: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function refresh(): void {
    void queryClient.invalidateQueries({ queryKey: ['expenses'] });
  }

  const createMutation = useMutation({
    mutationFn: (input: CreateExpenseCategoryRequest) =>
      createExpenseCategory(organizationId, input),
    onSuccess: () => {
      setNewName('');
      setNewDescription('');
      setError(null);
      refresh();
    },
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  const updateMutation = useMutation({
    mutationFn: (variables: {
      categoryId: string;
      input: { name?: string; description?: string | null; isActive?: boolean };
    }) => updateExpenseCategory(organizationId, variables.categoryId, variables.input),
    onSuccess: () => {
      setEditing(null);
      setError(null);
      refresh();
    },
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  function handleCreate(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    if (newName.trim().length < 2) {
      setError('Enter a category name with at least 2 characters.');
      return;
    }

    createMutation.mutate({
      name: newName.trim(),
      ...(newDescription.trim() ? { description: newDescription.trim() } : {}),
    });
  }

  function handleSave(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!editing) {
      return;
    }
    setError(null);

    if (editing.name.trim().length < 2) {
      setError('Enter a category name with at least 2 characters.');
      return;
    }

    updateMutation.mutate({
      categoryId: editing.id,
      input: {
        name: editing.name.trim(),
        description: editing.description.trim() ? editing.description.trim() : null,
      },
    });
  }

  const busy = createMutation.isPending || updateMutation.isPending;

  return (
    <Modal
      open
      onClose={onClose}
      title="Expense categories"
      description="Deactivate a category to hide it from new expenses. Historical entries keep the category name they were recorded under."
      size="lg"
      closeDisabled={busy}
      footer={
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Close
          </Button>
        </div>
      }
    >
      <form
        className="grid gap-3 rounded-xl border border-border/70 bg-muted/25 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end"
        onSubmit={handleCreate}
      >
        <div className="space-y-1">
          <Label htmlFor="new-expense-category">New category</Label>
          <Input
            id="new-expense-category"
            placeholder="Rent, utilities, packaging…"
            maxLength={80}
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="new-expense-category-description">Description</Label>
          <Input
            id="new-expense-category-description"
            placeholder="Optional description"
            maxLength={200}
            value={newDescription}
            onChange={(event) => setNewDescription(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Plus aria-hidden="true" />
          )}
          Add
        </Button>
      </form>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <div className="max-h-[26rem] overflow-y-auto rounded-xl border border-border/70">
        {categories.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            No expense categories yet.
          </p>
        ) : (
          <ul className="divide-y divide-border/70">
            {categories.map((category) => {
              const isEditing = editing?.id === category.id;

              return (
                <li key={category.id} className="px-3 py-3">
                  {isEditing && editing ? (
                    <form className="space-y-2" onSubmit={handleSave}>
                      <Input
                        aria-label={`Name for ${category.name}`}
                        value={editing.name}
                        maxLength={80}
                        onChange={(event) =>
                          setEditing((current) =>
                            current ? { ...current, name: event.target.value } : current,
                          )
                        }
                        required
                      />
                      <Input
                        aria-label={`Description for ${category.name}`}
                        value={editing.description}
                        maxLength={200}
                        placeholder="Optional description"
                        onChange={(event) =>
                          setEditing((current) =>
                            current ? { ...current, description: event.target.value } : current,
                          )
                        }
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditing(null)}
                          disabled={updateMutation.isPending}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" size="sm" disabled={updateMutation.isPending}>
                          {updateMutation.isPending ? (
                            <LoaderCircle className="animate-spin" aria-hidden="true" />
                          ) : null}
                          Save
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{category.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {category.description ?? 'No description'}
                        </p>
                      </div>
                      <Badge variant={category.isActive ? 'success' : 'muted'}>
                        {category.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setEditing({
                            id: category.id,
                            name: category.name,
                            description: category.description ?? '',
                          })
                        }
                        disabled={busy}
                      >
                        <Pencil aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          updateMutation.mutate({
                            categoryId: category.id,
                            input: { isActive: !category.isActive },
                          })
                        }
                        disabled={busy}
                      >
                        {category.isActive ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}

export function ExpensesPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const canRead = organization?.permissions.includes('expense:read') ?? false;
  const canManage = organization?.permissions.includes('expense:manage') ?? false;
  const currency = organization?.currency ?? DEFAULT_CURRENCY;
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';

  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [branchId, setBranchId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [method, setMethod] = useState<ExpensePaymentMethod | ''>('');
  const [status, setStatus] = useState<ExpenseStatus | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [recordOpen, setRecordOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<Expense | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  const search = query.trim();
  const organizationForRead = canRead ? organizationId : undefined;
  const expenses = useExpenses(organizationForRead, {
    page,
    pageSize: PAGE_SIZE,
    ...(branchId ? { branchId } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(method ? { method } : {}),
    ...(status ? { status } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(search ? { q: search } : {}),
  });
  const categories = useExpenseCategories(organizationForRead);
  const branches = useBranches(organizationForRead);

  const rows = expenses.data?.data ?? [];
  const summary = expenses.data?.summary;
  const total = expenses.data?.meta.total ?? 0;
  const activeCategories = (categories.data?.data ?? []).filter((category) => category.isActive);
  const branchOptions = branches.data ?? [];

  function resetFilters(): void {
    setQuery('');
    setBranchId('');
    setCategoryId('');
    setMethod('');
    setStatus('');
    setFrom('');
    setTo('');
    setPage(1);
  }

  function refreshAll(): void {
    void expenses.refetch();
    void categories.refetch();
    void branches.refetch();
  }

  function afterMutation(): void {
    setRecordOpen(false);
    setVoidTarget(null);
    void queryClient.invalidateQueries({ queryKey: ['expenses'] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
  }

  if (!session.data) {
    return null;
  }

  if (!organization) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization yet"
        description="Ask an owner to add you to an organization before recording expenses."
      />
    );
  }

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Expenses"
          title="Operating expenses"
          description="Record and review non-supplier operating costs by branch and category."
        />
        <EmptyState
          icon={ShieldCheck}
          title="Expense access required"
          description="Your role does not include the expense:read permission."
        />
      </div>
    );
  }

  return (
    <div className="relative isolate space-y-5">
      <PageOrnament />

      <PageHeader
        eyebrow="Expenses"
        title="Operating expenses"
        description="Append-only expense entries for rent, utilities, salaries, transport, and other store costs."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={refreshAll} disabled={expenses.isFetching}>
              <RefreshCw
                className={expenses.isFetching ? 'animate-spin' : undefined}
                aria-hidden="true"
              />
              Refresh
            </Button>
            {canManage ? (
              <>
                <Button variant="outline" onClick={() => setCategoriesOpen(true)}>
                  <Pencil aria-hidden="true" />
                  Categories
                </Button>
                <Button onClick={() => setRecordOpen(true)}>
                  <Plus aria-hidden="true" />
                  Record expense
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Recorded spend"
          value={formatCurrency(summary?.total ?? '0', currency)}
          icon={IndianRupee}
          tone="bronze"
          hint="Non-voided expenses in the current filters"
          footer={
            <span className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Entries</span>
              <span className="font-semibold tabular-nums">{summary?.count ?? 0}</span>
            </span>
          }
        />
        <StatCard
          label="Cash paid out"
          value={formatCurrency(summary?.cashTotal ?? '0', currency)}
          icon={Wallet}
          tone="sage"
          hint="Cash expenses reduce the day-close expected cash"
          footer={
            <span className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Currency</span>
              <span className="font-semibold">{currency}</span>
            </span>
          }
        />
        <StatCard
          label="Categories"
          value={String(activeCategories.length)}
          icon={ReceiptText}
          tone="gold"
          hint="Active categories available for new expenses"
          footer={
            <span className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">All categories</span>
              <span className="font-semibold tabular-nums">
                {categories.data?.data.length ?? 0}
              </span>
            </span>
          }
        />
        <StatCard
          label="Voided"
          value={formatCurrency(summary?.voidedTotal ?? '0', currency)}
          icon={Ban}
          tone="neutral"
          hint="Kept in history but excluded from spend"
          footer={
            <span className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Void entries</span>
              <span className="font-semibold tabular-nums">{summary?.voidedCount ?? 0}</span>
            </span>
          }
        />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/80 p-3 shadow-[var(--elevation-soft)] lg:flex-row lg:flex-wrap lg:items-end">
        <div className="min-w-0 flex-1 space-y-1">
          <Label htmlFor="expenses-search">Search</Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="expenses-search"
              className="pl-9"
              placeholder="Expense number, description, category, or reference"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="expenses-category">Category</Label>
          <select
            id="expenses-category"
            className={cn(selectClassName, 'w-full lg:w-44')}
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {(categories.data?.data ?? []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
                {category.isActive ? '' : ' (inactive)'}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="expenses-branch">Branch</Label>
          <select
            id="expenses-branch"
            className={cn(selectClassName, 'w-full lg:w-48')}
            value={branchId}
            onChange={(event) => {
              setBranchId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All branches</option>
            {branchOptions.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} ({branch.code})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="expenses-method">Paid by</Label>
          <select
            id="expenses-method"
            className={cn(selectClassName, 'w-full lg:w-36')}
            value={method}
            onChange={(event) => {
              setMethod(event.target.value as ExpensePaymentMethod | '');
              setPage(1);
            }}
          >
            <option value="">All methods</option>
            {(Object.keys(methodLabels) as ExpensePaymentMethod[]).map((value) => (
              <option key={value} value={value}>
                {methodLabels[value]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="expenses-status">Status</Label>
          <select
            id="expenses-status"
            className={cn(selectClassName, 'w-full lg:w-32')}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ExpenseStatus | '');
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="RECORDED">Recorded</option>
            <option value="VOIDED">Voided</option>
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="expenses-from">From</Label>
          <Input
            id="expenses-from"
            type="date"
            className="w-full lg:w-40"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="expenses-to">To</Label>
          <Input
            id="expenses-to"
            type="date"
            className="w-full lg:w-40"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
          />
        </div>

        <Button type="button" variant="ghost" onClick={resetFilters}>
          Clear
        </Button>
      </div>

      {expenses.isError ? (
        <div className="flex flex-col gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
          <span>{getErrorMessage(expenses.error)}</span>
          <Button variant="outline" size="sm" onClick={() => void expenses.refetch()}>
            <RefreshCw aria-hidden="true" />
            Retry
          </Button>
        </div>
      ) : null}

      <Card className="overflow-hidden py-0">
        <CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border/70 py-4">
          <div>
            <CardTitle>Expense ledger</CardTitle>
            <CardDescription>
              Newest business dates first. Voiding never deletes the original entry.
            </CardDescription>
          </div>
          <Badge variant="outline">{total} entries</Badge>
        </CardHeader>

        {expenses.isPending ? (
          <div className="flex items-center gap-2 px-5 py-10 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            Loading expenses…
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="No expenses match"
            description="Adjust the filters or record the first operating expense for this period."
            className="border-0 bg-transparent py-12"
            action={
              canManage ? (
                <Button onClick={() => setRecordOpen(true)}>
                  <Plus aria-hidden="true" />
                  Record expense
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[64rem] text-sm">
              <thead>
                <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                  <th className="px-3 py-2.5 font-bold">Expense</th>
                  <th className="px-3 py-2.5 font-bold">Date</th>
                  <th className="px-3 py-2.5 font-bold">Category & description</th>
                  <th className="px-3 py-2.5 font-bold">Branch</th>
                  <th className="px-3 py-2.5 font-bold">Paid by</th>
                  <th className="px-3 py-2.5 text-right font-bold">Amount</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                  <th className="px-3 py-2.5 text-right font-bold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {rows.map((expense) => (
                  <tr key={expense.id} className="transition-colors hover:bg-secondary/35">
                    <td className="px-3 py-3">
                      <span className="font-mono text-xs font-semibold">
                        {expense.expenseNumber}
                      </span>
                      {expense.reference ? (
                        <span className="mt-0.5 block truncate text-[0.6875rem] text-muted-foreground">
                          Ref {expense.reference}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      {formatDate(expense.businessDate, timeZone)}
                    </td>
                    <td className="max-w-72 px-3 py-3">
                      <p className="font-medium">{expense.category.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {expense.description}
                      </p>
                      {expense.notes ? (
                        <p className="truncate text-[0.6875rem] text-muted-foreground/80">
                          {expense.notes}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-medium">{expense.branch.name}</span>
                      <span className="ml-1.5 font-mono text-[0.625rem] text-muted-foreground">
                        {expense.branch.code}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      {methodLabels[expense.method]}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">
                      {formatCurrency(expense.amount, currency)}
                    </td>
                    <td className="px-3 py-3">
                      {statusBadge(expense.status)}
                      {expense.void ? (
                        <p className="mt-1 max-w-44 truncate text-[0.6875rem] text-muted-foreground">
                          {expense.void.reason}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {expense.status === 'RECORDED' && canManage ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => setVoidTarget(expense)}
                        >
                          <Ban aria-hidden="true" />
                          Void
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <TablePagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onPageChange={setPage}
          isFetching={expenses.isFetching}
          itemLabel="expenses"
        />
      </Card>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="size-3.5" aria-hidden="true" />
          Business dates use {timeZone.replace('_', ' ')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Mandala className="size-3.5" aria-hidden="true" />
          Expenses are append-only financial history
        </span>
      </div>

      {recordOpen && canManage ? (
        <ExpenseDialog
          organizationId={organization.id}
          branches={branchOptions}
          categories={activeCategories}
          timeZone={timeZone}
          onClose={() => setRecordOpen(false)}
          onRecorded={afterMutation}
        />
      ) : null}

      {voidTarget ? (
        <VoidExpenseDialog
          organizationId={organization.id}
          expense={voidTarget}
          currency={currency}
          timeZone={timeZone}
          onClose={() => setVoidTarget(null)}
          onVoided={afterMutation}
        />
      ) : null}

      {categoriesOpen && canManage ? (
        <CategoryManager
          organizationId={organization.id}
          categories={categories.data?.data ?? []}
          onClose={() => setCategoriesOpen(false)}
        />
      ) : null}
    </div>
  );
}
