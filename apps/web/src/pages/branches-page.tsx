import type { Branch, CreateBranchRequest } from '@retailflow/contracts';
import {
  CheckCircle2,
  CircleCheck,
  CirclePause,
  CirclePlay,
  Clock3,
  LoaderCircle,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Store,
  TriangleAlert,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { Textarea } from '@/components/ui/textarea';
import {
  branchStatusBadgeVariant,
  branchStatusLabel,
  emptyToNull,
  filterBranches,
  formatOperatingHours,
  normalizeBranchCode,
  validateBranchForm,
  validateBranchProfile,
  type BranchFormErrors,
  type BranchProfileFormValues,
  type BranchStatusFilter,
} from '@/features/branches/helpers';
import { useCreateBranch, useUpdateBranch } from '@/features/branches/use-branch-queries';
import { useSession } from '@/features/auth/use-session';
import { useBranches } from '@/features/pos/use-pos-queries';
import { formatDate, getErrorMessage } from '@/lib/format';

const selectClassName =
  'h-9 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

const emptyProfile: BranchProfileFormValues = {
  address: '',
  phone: '',
  email: '',
  opensAt: '',
  closesAt: '',
};

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) {
    return null;
  }

  return (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  );
}

function BranchProfileFields({
  idPrefix,
  values,
  errors,
  disabled,
  onChange,
}: {
  idPrefix: string;
  values: BranchProfileFormValues;
  errors: BranchFormErrors;
  disabled: boolean;
  onChange: (field: keyof BranchProfileFormValues, value: string) => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-border bg-muted/25 p-4">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold">
          <MapPin className="size-4 text-muted-foreground" aria-hidden="true" />
          Contact details
          <span className="text-xs font-normal text-muted-foreground">Optional</span>
        </p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Help the team identify the store and reach the right people.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-branch-phone`}>Phone</Label>
          <Input
            id={`${idPrefix}-branch-phone`}
            value={values.phone}
            onChange={(event) => onChange('phone', event.target.value)}
            placeholder="+91 44 4000 2000"
            autoComplete="off"
            disabled={disabled}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? `${idPrefix}-branch-phone-error` : undefined}
          />
          <FieldError id={`${idPrefix}-branch-phone-error`} message={errors.phone} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-branch-email`}>Email</Label>
          <Input
            id={`${idPrefix}-branch-email`}
            type="email"
            value={values.email}
            onChange={(event) => onChange('email', event.target.value)}
            placeholder="adyar@example.test"
            autoComplete="off"
            disabled={disabled}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? `${idPrefix}-branch-email-error` : undefined}
          />
          <FieldError id={`${idPrefix}-branch-email-error`} message={errors.email} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-branch-address`}>Address</Label>
        <Textarea
          id={`${idPrefix}-branch-address`}
          value={values.address}
          onChange={(event) => onChange('address', event.target.value)}
          placeholder="45 Sardar Patel Road, Adyar, Chennai, Tamil Nadu 600020"
          rows={2}
          maxLength={500}
          disabled={disabled}
        />
      </div>

      <div className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Clock3 className="size-4 text-muted-foreground" aria-hidden="true" />
          Operating hours
          <span className="text-xs font-normal text-muted-foreground">Optional</span>
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-branch-opens-at`}>Opens</Label>
            <Input
              id={`${idPrefix}-branch-opens-at`}
              type="time"
              value={values.opensAt}
              onChange={(event) => onChange('opensAt', event.target.value)}
              disabled={disabled}
              aria-invalid={Boolean(errors.opensAt)}
              aria-describedby={errors.opensAt ? `${idPrefix}-branch-opens-error` : undefined}
            />
            <FieldError id={`${idPrefix}-branch-opens-error`} message={errors.opensAt} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-branch-closes-at`}>Closes</Label>
            <Input
              id={`${idPrefix}-branch-closes-at`}
              type="time"
              value={values.closesAt}
              onChange={(event) => onChange('closesAt', event.target.value)}
              disabled={disabled}
              aria-invalid={Boolean(errors.closesAt)}
              aria-describedby={errors.closesAt ? `${idPrefix}-branch-closes-error` : undefined}
            />
            <FieldError id={`${idPrefix}-branch-closes-error`} message={errors.closesAt} />
          </div>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          24-hour time. Overnight hours such as 22:00 to 02:00 are allowed.
        </p>
      </div>
    </div>
  );
}

function AddBranchDialog({
  organizationId,
  onClose,
  onAdded,
}: {
  organizationId: string;
  onClose: () => void;
  onAdded: (branch: Branch) => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [profile, setProfile] = useState<BranchProfileFormValues>(emptyProfile);
  const [errors, setErrors] = useState<BranchFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useCreateBranch(organizationId);

  function handleProfileChange(field: keyof BranchProfileFormValues, value: string): void {
    setProfile((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({
      ...current,
      [field]: undefined,
      ...(field === 'opensAt' || field === 'closesAt'
        ? { opensAt: undefined, closesAt: undefined }
        : {}),
    }));
    setFormError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const nextErrors = {
      ...validateBranchForm({ name, code }),
      ...validateBranchProfile(profile),
    };
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setFormError(null);
    const input: CreateBranchRequest = {
      name: name.trim(),
      code,
      address: emptyToNull(profile.address),
      phone: emptyToNull(profile.phone),
      email: emptyToNull(profile.email),
      opensAt: emptyToNull(profile.opensAt),
      closesAt: emptyToNull(profile.closesAt),
    };

    mutation.mutate(input, {
      onSuccess: onAdded,
      onError: (error) => setFormError(getErrorMessage(error)),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Add a branch"
      description="New branches are active immediately and get inventory levels for every product. Contact details can be added now or later."
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="add-branch-form" disabled={mutation.isPending}>
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Plus aria-hidden="true" />
            )}
            Add branch
          </Button>
        </div>
      }
    >
      <form id="add-branch-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
        {formError ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
          >
            {formError}
          </p>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="branch-name">Branch name</Label>
          <Input
            id="branch-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({ ...current, name: undefined }));
              setFormError(null);
            }}
            placeholder="Adyar"
            autoComplete="off"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'branch-name-error' : undefined}
            autoFocus
          />
          <FieldError id="branch-name-error" message={errors.name} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="branch-code">Branch code</Label>
          <Input
            id="branch-code"
            value={code}
            onChange={(event) => {
              setCode(normalizeBranchCode(event.target.value));
              setErrors((current) => ({ ...current, code: undefined }));
              setFormError(null);
            }}
            placeholder="NORTH"
            autoComplete="off"
            spellCheck={false}
            maxLength={16}
            className="font-mono uppercase"
            aria-invalid={Boolean(errors.code)}
            aria-describedby={errors.code ? 'branch-code-error' : 'branch-code-hint'}
          />
          {errors.code ? (
            <FieldError id="branch-code-error" message={errors.code} />
          ) : (
            <p id="branch-code-hint" className="text-xs leading-5 text-muted-foreground">
              Two to sixteen letters or numbers. Codes appear on transfers, counts, and reports.
            </p>
          )}
        </div>

        <BranchProfileFields
          idPrefix="add"
          values={profile}
          errors={errors}
          disabled={mutation.isPending}
          onChange={handleProfileChange}
        />

        <p className="rounded-xl border border-warning/25 bg-warning/10 px-3.5 py-2.5 text-xs leading-5 text-warning">
          A branch cannot be deactivated while it is the last active branch in the organization.
        </p>
      </form>
    </Modal>
  );
}

function EditBranchDialog({
  organizationId,
  branch,
  onClose,
  onSaved,
}: {
  organizationId: string;
  branch: Branch;
  onClose: () => void;
  onSaved: (branch: Branch) => void;
}) {
  const [name, setName] = useState(branch.name);
  const [profile, setProfile] = useState<BranchProfileFormValues>({
    address: branch.address ?? '',
    phone: branch.phone ?? '',
    email: branch.email ?? '',
    opensAt: branch.opensAt ?? '',
    closesAt: branch.closesAt ?? '',
  });
  const [errors, setErrors] = useState<BranchFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useUpdateBranch(organizationId);

  function handleProfileChange(field: keyof BranchProfileFormValues, value: string): void {
    setProfile((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({
      ...current,
      [field]: undefined,
      ...(field === 'opensAt' || field === 'closesAt'
        ? { opensAt: undefined, closesAt: undefined }
        : {}),
    }));
    setFormError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const nextErrors = {
      ...validateBranchForm({ name, code: branch.code }),
      ...validateBranchProfile(profile),
    };
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setFormError(null);
    mutation.mutate(
      {
        branchId: branch.id,
        input: {
          name: name.trim(),
          address: emptyToNull(profile.address),
          phone: emptyToNull(profile.phone),
          email: emptyToNull(profile.email),
          opensAt: emptyToNull(profile.opensAt),
          closesAt: emptyToNull(profile.closesAt),
        },
      },
      {
        onSuccess: onSaved,
        onError: (error) => setFormError(getErrorMessage(error)),
      },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${branch.name}`}
      description={`Branch code ${branch.code} is permanent and appears on transfers, counts, and reports.`}
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="edit-branch-form" disabled={mutation.isPending}>
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Pencil aria-hidden="true" />
            )}
            Save changes
          </Button>
        </div>
      }
    >
      <form id="edit-branch-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
        {formError ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
          >
            {formError}
          </p>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="edit-branch-name">Branch name</Label>
          <Input
            id="edit-branch-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({ ...current, name: undefined }));
              setFormError(null);
            }}
            autoComplete="off"
            disabled={mutation.isPending}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'edit-branch-name-error' : undefined}
            autoFocus
          />
          <FieldError id="edit-branch-name-error" message={errors.name} />
        </div>

        <BranchProfileFields
          idPrefix="edit"
          values={profile}
          errors={errors}
          disabled={mutation.isPending}
          onChange={handleProfileChange}
        />
      </form>
    </Modal>
  );
}

function ToggleBranchDialog({
  organizationId,
  branch,
  onClose,
  onUpdated,
}: {
  organizationId: string;
  branch: Branch;
  onClose: () => void;
  onUpdated: (branch: Branch) => void;
}) {
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useUpdateBranch(organizationId);
  const deactivating = branch.isActive;
  const actionLabel = deactivating ? 'Deactivate' : 'Reactivate';

  function handleSubmit(): void {
    setFormError(null);
    mutation.mutate(
      { branchId: branch.id, input: { isActive: !branch.isActive } },
      {
        onSuccess: onUpdated,
        onError: (error) => setFormError(getErrorMessage(error)),
      },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${actionLabel} ${branch.name}?`}
      description={
        deactivating
          ? 'The branch and its history are kept. Only new activity is blocked.'
          : 'The branch will be available for new activity again.'
      }
      size="sm"
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Keep branch
          </Button>
          <Button
            type="button"
            variant={deactivating ? 'destructive' : 'default'}
            onClick={handleSubmit}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : deactivating ? (
              <CirclePause aria-hidden="true" />
            ) : (
              <CirclePlay aria-hidden="true" />
            )}
            {actionLabel} branch
          </Button>
        </div>
      }
    >
      {formError ? (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
        >
          {formError}
        </p>
      ) : null}
      <p className="text-sm leading-6 text-muted-foreground">
        {deactivating ? (
          <>
            <span className="font-semibold text-foreground">{branch.name}</span> will stop appearing
            in new sales, stock counts, transfers, and purchase orders. Existing sales, stock
            movements, and reports stay intact. At least one branch must remain active.
          </>
        ) : (
          <>
            <span className="font-semibold text-foreground">{branch.name}</span> will appear again
            in sales, stock counts, transfers, and purchase orders.
          </>
        )}
      </p>
    </Modal>
  );
}

export function BranchesPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const canRead = organization?.permissions.includes('branch:read') ?? false;
  const canManage = organization?.permissions.includes('branch:manage') ?? false;
  const branchesQuery = useBranches(canRead ? organization?.id : undefined);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<BranchStatusFilter>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [togglingBranch, setTogglingBranch] = useState<Branch | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!organization) {
    return null;
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Administration"
          title="Branches"
          description="Manage the stores that sell, hold stock, and appear in reports."
        />
        <EmptyState
          icon={ShieldCheck}
          title="You do not have access to branches"
          description="Ask an owner or administrator if you need to see the branch list."
        />
      </div>
    );
  }

  const branches = branchesQuery.data ?? [];
  const filteredBranches = filterBranches(branches, query, statusFilter);
  const activeCount = branches.filter((branch) => branch.isActive).length;
  const inactiveCount = branches.length - activeCount;

  function clearFilters(): void {
    setQuery('');
    setStatusFilter('all');
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Branches"
        description="Manage the stores that sell, hold stock, and appear in reports."
        actions={
          canManage ? (
            <Button
              type="button"
              onClick={() => {
                setNotice(null);
                setAddOpen(true);
              }}
            >
              <Plus aria-hidden="true" />
              Add branch
            </Button>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Branches" value={String(branches.length)} icon={Store} />
        <StatCard
          label="Active"
          value={String(activeCount)}
          icon={CircleCheck}
          tone="sage"
          hint="Available for new sales and stock operations."
        />
        <StatCard
          label="Inactive"
          value={String(inactiveCount)}
          icon={CirclePause}
          tone="neutral"
          hint="History is preserved but new activity is blocked."
        />
      </div>

      {notice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          {notice}
        </div>
      ) : null}

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>Branch directory</CardTitle>
            <CardDescription>
              {canManage
                ? 'Edit contact details, operating hours, or availability. Codes are permanent.'
                : 'You have read-only access to the branch directory.'}
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, code, or contact"
                aria-label="Search branches"
                className="h-9 w-full pl-9 sm:w-60"
              />
            </div>
            <select
              aria-label="Filter by status"
              className={`${selectClassName} h-9 w-full sm:w-36`}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as BranchStatusFilter)}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        {branchesQuery.isError ? (
          <div className="space-y-3 px-5 py-8 text-center">
            <TriangleAlert className="mx-auto size-5 text-destructive" aria-hidden="true" />
            <p className="text-sm font-semibold">Could not load the branch directory.</p>
            <p className="text-xs text-muted-foreground">{getErrorMessage(branchesQuery.error)}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void branchesQuery.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : branchesQuery.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading branches">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-4">
                <Skeleton className="size-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-40" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-6 w-16" />
              </div>
            ))}
          </div>
        ) : filteredBranches.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Store}
              title={branches.length === 0 ? 'No branches yet' : 'No branches match these filters'}
              description={
                branches.length === 0
                  ? 'Add the first store to start selling and tracking stock.'
                  : 'Try a different name, code, or status.'
              }
              action={
                branches.length > 0 ? (
                  <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : canManage ? (
                  <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
                    <Plus aria-hidden="true" />
                    Add branch
                  </Button>
                ) : null
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <caption className="sr-only">
                Branches with contact details, operating hours, status, opened date, and actions
              </caption>
              <thead className="bg-muted/45 text-[0.6875rem] tracking-[0.1em] text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    Branch
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Contact
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Hours
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredBranches.map((branch) => (
                  <tr key={branch.id} className="align-middle">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div
                          className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground"
                          aria-hidden="true"
                        >
                          <Store className="size-4.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{branch.name}</p>
                          <code className="mt-0.5 inline-block rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground">
                            {branch.code}
                          </code>
                          {branch.address ? (
                            <p
                              className="mt-1 max-w-60 truncate text-xs text-muted-foreground"
                              title={branch.address}
                            >
                              {branch.address}
                            </p>
                          ) : null}
                          <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                            Opened {formatDate(branch.createdAt, organization.timezone)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      {branch.phone || branch.email ? (
                        <div className="space-y-1 text-xs text-muted-foreground">
                          {branch.phone ? (
                            <p className="flex items-center gap-1.5 whitespace-nowrap">
                              <Phone className="size-3.5 shrink-0" aria-hidden="true" />
                              {branch.phone}
                            </p>
                          ) : null}
                          {branch.email ? (
                            <p className="flex items-center gap-1.5">
                              <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                              <span className="max-w-52 truncate">{branch.email}</span>
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs whitespace-nowrap text-muted-foreground">
                      {formatOperatingHours(branch.opensAt, branch.closesAt) ?? '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={branchStatusBadgeVariant(branch.isActive)}>
                        {branchStatusLabel(branch.isActive)}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canManage ? (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            aria-label={`Edit ${branch.name}`}
                            title={`Edit ${branch.name}`}
                            onClick={() => {
                              setNotice(null);
                              setEditingBranch(branch);
                            }}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className={
                              branch.isActive
                                ? 'size-8 text-muted-foreground hover:text-destructive'
                                : 'size-8 text-muted-foreground hover:text-success'
                            }
                            aria-label={`${branch.isActive ? 'Deactivate' : 'Reactivate'} ${branch.name}`}
                            title={`${branch.isActive ? 'Deactivate' : 'Reactivate'} ${branch.name}`}
                            onClick={() => {
                              setNotice(null);
                              setTogglingBranch(branch);
                            }}
                          >
                            {branch.isActive ? (
                              <CirclePause aria-hidden="true" />
                            ) : (
                              <CirclePlay aria-hidden="true" />
                            )}
                          </Button>
                        </div>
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

        <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
          <p>
            Showing {filteredBranches.length} of {branches.length}{' '}
            {branches.length === 1 ? 'branch' : 'branches'}
          </p>
          <p>Branches are deactivated, never deleted.</p>
        </div>
      </Card>

      {addOpen ? (
        <AddBranchDialog
          organizationId={organization.id}
          onClose={() => setAddOpen(false)}
          onAdded={(branch) => {
            setAddOpen(false);
            setNotice(`${branch.name} was added as an active branch.`);
          }}
        />
      ) : null}

      {editingBranch ? (
        <EditBranchDialog
          organizationId={organization.id}
          branch={editingBranch}
          onClose={() => setEditingBranch(null)}
          onSaved={(branch) => {
            setEditingBranch(null);
            setNotice(`${branch.name} was updated.`);
          }}
        />
      ) : null}

      {togglingBranch ? (
        <ToggleBranchDialog
          organizationId={organization.id}
          branch={togglingBranch}
          onClose={() => setTogglingBranch(null)}
          onUpdated={(branch) => {
            setTogglingBranch(null);
            setNotice(
              branch.isActive
                ? `${branch.name} is active again.`
                : `${branch.name} was deactivated. Its history is preserved.`,
            );
          }}
        />
      ) : null}
    </div>
  );
}
