import type { Branch, CreateBranchRequest } from '@retailflow/contracts';
import {
  CheckCircle2,
  CircleCheck,
  CirclePause,
  CirclePlay,
  LoaderCircle,
  Pencil,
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
import {
  branchStatusBadgeVariant,
  branchStatusLabel,
  filterBranches,
  normalizeBranchCode,
  validateBranchForm,
  type BranchFormErrors,
  type BranchStatusFilter,
} from '@/features/branches/helpers';
import { useCreateBranch, useUpdateBranch } from '@/features/branches/use-branch-queries';
import { useSession } from '@/features/auth/use-session';
import { useBranches } from '@/features/pos/use-pos-queries';
import { formatDate, getErrorMessage } from '@/lib/format';

const selectClassName =
  'h-9 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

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
  const [errors, setErrors] = useState<BranchFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useCreateBranch(organizationId);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const nextErrors = validateBranchForm({ name, code });
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setFormError(null);
    const input: CreateBranchRequest = { name: name.trim(), code };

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
      description="New branches are active immediately and get inventory levels for every product."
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

        <p className="rounded-xl border border-warning/25 bg-warning/10 px-3.5 py-2.5 text-xs leading-5 text-warning">
          A branch cannot be deactivated while it is the last active branch in the organization.
        </p>
      </form>
    </Modal>
  );
}

function RenameBranchDialog({
  organizationId,
  branch,
  onClose,
  onRenamed,
}: {
  organizationId: string;
  branch: Branch;
  onClose: () => void;
  onRenamed: (branch: Branch) => void;
}) {
  const [name, setName] = useState(branch.name);
  const [nameError, setNameError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useUpdateBranch(organizationId);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmedName = name.trim();

    if (trimmedName.length < 2) {
      setNameError('Enter a branch name with at least 2 characters.');
      return;
    }

    setNameError(undefined);
    setFormError(null);
    mutation.mutate(
      { branchId: branch.id, input: { name: trimmedName } },
      {
        onSuccess: onRenamed,
        onError: (error) => setFormError(getErrorMessage(error)),
      },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Rename ${branch.name}`}
      description={`Branch code ${branch.code} stays the same, so existing references keep working.`}
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="rename-branch-form" disabled={mutation.isPending}>
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Pencil aria-hidden="true" />
            )}
            Save name
          </Button>
        </div>
      }
    >
      <form id="rename-branch-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
        {formError ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
          >
            {formError}
          </p>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="rename-branch-name">Branch name</Label>
          <Input
            id="rename-branch-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(undefined);
              setFormError(null);
            }}
            autoComplete="off"
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? 'rename-branch-name-error' : undefined}
            autoFocus
          />
          <FieldError id="rename-branch-name-error" message={nameError} />
        </div>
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
  const [renamingBranch, setRenamingBranch] = useState<Branch | null>(null);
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
                ? 'Rename branches or change their availability. Codes are permanent.'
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
                placeholder="Search name or code"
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
            <table className="w-full min-w-[720px] text-left text-sm">
              <caption className="sr-only">
                Branches with name, code, status, opened date, and actions
              </caption>
              <thead className="bg-muted/45 text-[0.6875rem] tracking-[0.1em] text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    Branch
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Opened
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
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={branchStatusBadgeVariant(branch.isActive)}>
                        {branchStatusLabel(branch.isActive)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-xs whitespace-nowrap text-muted-foreground">
                      {formatDate(branch.createdAt, organization.timezone)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canManage ? (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            aria-label={`Rename ${branch.name}`}
                            title={`Rename ${branch.name}`}
                            onClick={() => {
                              setNotice(null);
                              setRenamingBranch(branch);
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

      {renamingBranch ? (
        <RenameBranchDialog
          organizationId={organization.id}
          branch={renamingBranch}
          onClose={() => setRenamingBranch(null)}
          onRenamed={(branch) => {
            setRenamingBranch(null);
            setNotice(`${branch.name} was renamed.`);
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
