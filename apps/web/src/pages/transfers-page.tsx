import type { Branch, StockTransfer, StockTransferStatus } from '@retailflow/contracts';
import {
  ArrowLeftRight,
  Ban,
  Building2,
  CheckCircle2,
  LoaderCircle,
  PackageCheck,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useDeferredValue, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { TablePagination } from '@/components/ui/table-pagination';
import { useSession } from '@/features/auth/use-session';
import { productUnitLabels } from '@/features/catalog/helpers';
import { useBranches, useProductSearch } from '@/features/pos/use-pos-queries';
import {
  buildTransferItems,
  stockTransferBadgeVariant,
  stockTransferStatusLabels,
  stockTransferStatusOptions,
  type TransferLineDraft,
} from '@/features/transfers/helpers';
import {
  useCancelTransfer,
  useCreateTransfer,
  useDispatchTransfer,
  useReceiveTransfer,
  useTransfer,
  useTransfers,
} from '@/features/transfers/use-transfer-queries';
import { formatDateTime, formatQuantity, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 w-full rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

const inlineSelectClassName =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

function emptyLine(): TransferLineDraft {
  return {
    key: crypto.randomUUID(),
    productId: '',
    productName: '',
    quantity: '1',
  };
}

function TransferStatusBadge({ status }: { status: StockTransferStatus }) {
  return (
    <Badge variant={stockTransferBadgeVariant(status)}>{stockTransferStatusLabels[status]}</Badge>
  );
}

function CreateTransferDialog({
  organizationId,
  branches,
  onCreated,
  onClose,
}: {
  organizationId: string;
  branches: Branch[];
  onCreated: (transfer: StockTransfer) => void;
  onClose: () => void;
}) {
  const activeBranches = branches.filter((branch) => branch.isActive);
  const [fromBranchId, setFromBranchId] = useState(activeBranches[0]?.id ?? '');
  const [toBranchId, setToBranchId] = useState(
    activeBranches.find((branch) => branch.id !== activeBranches[0]?.id)?.id ?? '',
  );
  const [note, setNote] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [lines, setLines] = useState<TransferLineDraft[]>([emptyLine()]);
  const [error, setError] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(productQuery);
  const products = useProductSearch(organizationId, fromBranchId || undefined, deferredQuery);
  const createMutation = useCreateTransfer(organizationId);

  function updateLine(key: string, patch: Partial<TransferLineDraft>): void {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function handleProductChange(line: TransferLineDraft, productId: string): void {
    const product = products.data?.find((entry) => entry.id === productId);
    updateLine(line.key, {
      productId,
      productName: product?.name ?? line.productName,
    });
  }

  function handleFromBranchChange(nextBranchId: string): void {
    setFromBranchId(nextBranchId);
    setLines([emptyLine()]);
    setError(null);

    if (nextBranchId === toBranchId) {
      setToBranchId(activeBranches.find((branch) => branch.id !== nextBranchId)?.id ?? '');
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    if (!fromBranchId || !toBranchId) {
      setError('Choose a source and destination branch.');
      return;
    }

    if (fromBranchId === toBranchId) {
      setError('Choose two different branches for a transfer.');
      return;
    }

    const result = buildTransferItems(lines);
    if (result.error || !result.items) {
      setError(result.error ?? 'Add at least one product to the transfer.');
      return;
    }

    createMutation.mutate(
      {
        fromBranchId,
        toBranchId,
        ...(note.trim() ? { note: note.trim() } : {}),
        items: result.items,
      },
      {
        onSuccess: (transfer) => onCreated(transfer),
        onError: (mutationError) => setError(getErrorMessage(mutationError)),
      },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New stock transfer"
      description="Draft a movement of stock between two branches. Stock only moves when the transfer is dispatched."
      size="lg"
      closeDisabled={createMutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={createMutation.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" form="create-transfer-form" disabled={createMutation.isPending}>
            {createMutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <ArrowLeftRight aria-hidden="true" />
            )}
            Save draft transfer
          </Button>
        </div>
      }
    >
      <form id="create-transfer-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="transfer-from">From branch</Label>
            <select
              id="transfer-from"
              className={inlineSelectClassName}
              value={fromBranchId}
              onChange={(event) => handleFromBranchChange(event.target.value)}
              required
            >
              <option value="">Choose a source</option>
              {activeBranches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </select>
            <p className="text-[0.6875rem] text-muted-foreground">
              Stock is deducted here on dispatch.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="transfer-to">To branch</Label>
            <select
              id="transfer-to"
              className={inlineSelectClassName}
              value={toBranchId}
              onChange={(event) => {
                setToBranchId(event.target.value);
                setError(null);
              }}
              required
            >
              <option value="">Choose a destination</option>
              {activeBranches
                .filter((branch) => branch.id !== fromBranchId)
                .map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} ({branch.code})
                  </option>
                ))}
            </select>
            <p className="text-[0.6875rem] text-muted-foreground">
              Stock is added here on receipt.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="transfer-note">Note</Label>
          <Input
            id="transfer-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Vehicle, handover contact, or reference"
            maxLength={500}
          />
        </div>

        <div className="space-y-3 rounded-xl border border-border/70 p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">Transfer items</p>
              <p className="text-[0.6875rem] text-muted-foreground">
                Products stocked at the source branch. Quantities accept up to 3 decimals.
              </p>
            </div>
            <div className="relative sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={productQuery}
                onChange={(event) => setProductQuery(event.target.value)}
                className="pl-9"
                placeholder="Find a product by name, SKU, or barcode"
                aria-label="Find a product"
              />
            </div>
          </div>

          <div className="space-y-2">
            {lines.map((line) => {
              const selectedProduct = products.data?.find(
                (product) => product.id === line.productId,
              );

              return (
                <div
                  key={line.key}
                  className="grid gap-2 rounded-lg border border-border/60 bg-muted/20 p-2 sm:grid-cols-[minmax(0,1fr)_7rem_2.5rem]"
                >
                  <div className="min-w-0">
                    <select
                      className={inlineSelectClassName}
                      value={line.productId}
                      onChange={(event) => handleProductChange(line, event.target.value)}
                      aria-label="Product"
                    >
                      <option value="">Choose a product</option>
                      {line.productId && !selectedProduct ? (
                        <option value={line.productId}>{line.productName}</option>
                      ) : null}
                      {products.data?.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} · {product.sku}
                        </option>
                      ))}
                    </select>
                    {selectedProduct ? (
                      <p className="mt-1 px-1 text-[0.6875rem] text-muted-foreground">
                        On hand {formatQuantity(selectedProduct.availableQuantity)}{' '}
                        {productUnitLabels[selectedProduct.unit]}
                      </p>
                    ) : null}
                  </div>
                  <Input
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={line.quantity}
                    onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                    aria-label="Quantity"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove item"
                    onClick={() =>
                      setLines((current) =>
                        current.length === 1
                          ? [emptyLine()]
                          : current.filter((entry) => entry.key !== line.key),
                      )
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              );
            })}
          </div>

          {products.error ? (
            <p className="text-xs text-destructive">{getErrorMessage(products.error)}</p>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLines((current) => [...current, emptyLine()])}
            disabled={lines.length >= 50}
          >
            <Plus aria-hidden="true" />
            Add item
          </Button>
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
          >
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function TransferDetailDialog({
  organizationId,
  transferId,
  canManage,
  onNotice,
  onClose,
}: {
  organizationId: string;
  transferId: string;
  canManage: boolean;
  onNotice: (message: string) => void;
  onClose: () => void;
}) {
  const detail = useTransfer(organizationId, transferId);
  const dispatchMutation = useDispatchTransfer(organizationId);
  const receiveMutation = useReceiveTransfer(organizationId);
  const cancelMutation = useCancelTransfer(organizationId);
  const [error, setError] = useState<string | null>(null);
  const transfer = detail.data;
  const actionPending =
    dispatchMutation.isPending || receiveMutation.isPending || cancelMutation.isPending;

  function handleDispatch(): void {
    if (!transfer) {
      return;
    }

    if (
      !window.confirm(
        `Dispatch ${transfer.transferNumber}? Stock will be deducted from ${transfer.fromBranch.name}.`,
      )
    ) {
      return;
    }

    setError(null);
    dispatchMutation.mutate(transfer.id, {
      onSuccess: (updated) =>
        onNotice(`${updated.transferNumber} dispatched from ${updated.fromBranch.name}.`),
      onError: (mutationError) => setError(getErrorMessage(mutationError)),
    });
  }

  function handleReceive(): void {
    if (!transfer) {
      return;
    }

    setError(null);
    receiveMutation.mutate(transfer.id, {
      onSuccess: (updated) =>
        onNotice(`${updated.transferNumber} received at ${updated.toBranch.name}.`),
      onError: (mutationError) => setError(getErrorMessage(mutationError)),
    });
  }

  function handleCancel(): void {
    if (!transfer) {
      return;
    }

    if (!window.confirm(`Cancel draft transfer ${transfer.transferNumber}?`)) {
      return;
    }

    setError(null);
    cancelMutation.mutate(transfer.id, {
      onSuccess: (updated) => onNotice(`${updated.transferNumber} cancelled. No stock moved.`),
      onError: (mutationError) => setError(getErrorMessage(mutationError)),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={transfer?.transferNumber ?? 'Stock transfer'}
      description={
        transfer
          ? `${transfer.fromBranch.name} → ${transfer.toBranch.name}`
          : 'Loading transfer details…'
      }
      size="lg"
      closeDisabled={actionPending}
      footer={
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={actionPending}>
            Close
          </Button>
        </div>
      }
    >
      {detail.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-11 w-full" />
          ))}
        </div>
      ) : detail.isError ? (
        <p className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">
          {getErrorMessage(detail.error)}
        </p>
      ) : transfer ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <TransferStatusBadge status={transfer.status} />
              <span className="text-xs text-muted-foreground">
                Created {formatDateTime(transfer.createdAt)} by{' '}
                {transfer.createdBy?.displayName ?? 'System'}
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              {transfer.itemCount} {transfer.itemCount === 1 ? 'item' : 'items'} ·{' '}
              {formatQuantity(transfer.totalQuantity)} total qty
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/25 px-3 py-2">
              <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                From
              </p>
              <p className="mt-0.5 text-sm font-semibold">{transfer.fromBranch.name}</p>
              <p className="font-mono text-[0.625rem] text-muted-foreground">
                {transfer.fromBranch.code}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-muted/25 px-3 py-2">
              <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
                To
              </p>
              <p className="mt-0.5 text-sm font-semibold">{transfer.toBranch.name}</p>
              <p className="font-mono text-[0.625rem] text-muted-foreground">
                {transfer.toBranch.code}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
            {transfer.dispatchedAt ? (
              <span>
                Dispatched {formatDateTime(transfer.dispatchedAt)} by{' '}
                {transfer.dispatchedBy?.displayName ?? 'System'}
              </span>
            ) : null}
            {transfer.receivedAt ? (
              <span>
                Received {formatDateTime(transfer.receivedAt)} by{' '}
                {transfer.receivedBy?.displayName ?? 'System'}
              </span>
            ) : null}
            {transfer.cancelledAt ? (
              <span>
                Cancelled {formatDateTime(transfer.cancelledAt)} by{' '}
                {transfer.cancelledBy?.displayName ?? 'System'}
              </span>
            ) : null}
          </div>

          {transfer.note ? (
            <p className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
              {transfer.note}
            </p>
          ) : null}

          {transfer.status === 'DRAFT' ? (
            <p className="text-xs text-muted-foreground">
              Draft transfers have no stock effect. Dispatch deducts stock from the source branch;
              receiving adds it to the destination.
            </p>
          ) : null}
          {transfer.status === 'DISPATCHED' ? (
            <p className="text-xs text-warning">
              Stock has left {transfer.fromBranch.name} and is in transit. Receiving adds it to{' '}
              {transfer.toBranch.name}.
            </p>
          ) : null}
          {transfer.status === 'RECEIVED' ? (
            <p className="flex items-center gap-1.5 text-xs text-success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              Transfer complete. Stock is recorded at {transfer.toBranch.name}.
            </p>
          ) : null}
          {transfer.status === 'CANCELLED' ? (
            <p className="text-xs text-muted-foreground">
              This transfer was cancelled before dispatch, so no stock moved.
            </p>
          ) : null}

          {canManage && transfer.status !== 'RECEIVED' && transfer.status !== 'CANCELLED' ? (
            <div className="flex flex-wrap gap-2">
              {transfer.status === 'DRAFT' ? (
                <>
                  <Button onClick={handleDispatch} disabled={actionPending}>
                    {dispatchMutation.isPending ? (
                      <LoaderCircle className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Send aria-hidden="true" />
                    )}
                    Dispatch stock
                  </Button>
                  <Button variant="outline" onClick={handleCancel} disabled={actionPending}>
                    {cancelMutation.isPending ? (
                      <LoaderCircle className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Ban aria-hidden="true" />
                    )}
                    Cancel transfer
                  </Button>
                </>
              ) : (
                <Button onClick={handleReceive} disabled={actionPending}>
                  {receiveMutation.isPending ? (
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                  ) : (
                    <PackageCheck aria-hidden="true" />
                  )}
                  Receive stock
                </Button>
              )}
            </div>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
            >
              {error}
            </p>
          ) : null}

          <div className="overflow-x-auto rounded-xl border border-border/70">
            <table className="w-full min-w-[30rem] text-sm">
              <caption className="sr-only">Products and quantities on this stock transfer</caption>
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                  <th scope="col" className="px-3 py-2 font-bold">
                    Product
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">
                    Quantity
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {transfer.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2.5">
                      <p className="font-medium">{item.name}</p>
                      <p className="font-mono text-[0.6875rem] text-muted-foreground">{item.sku}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatQuantity(item.quantity)}{' '}
                      <span className="text-[0.6875rem] font-normal text-muted-foreground">
                        {productUnitLabels[item.unit]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export function TransfersPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const canRead = organization?.permissions.includes('product:read') ?? false;
  const canManage = organization?.permissions.includes('inventory:adjust') ?? false;

  const [status, setStatus] = useState<StockTransferStatus | ''>('');
  const [branchId, setBranchId] = useState('');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query.trim());
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTransferId, setSelectedTransferId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const branchesQuery = useBranches(canRead ? organizationId : undefined);
  const transfersQuery = useTransfers(canRead ? organizationId : undefined, {
    page,
    pageSize: 20,
    ...(status ? { status } : {}),
    ...(branchId ? { branchId } : {}),
    ...(deferredQuery ? { q: deferredQuery } : {}),
  });

  const items = transfersQuery.data?.items ?? [];
  const meta = transfersQuery.data?.meta;
  const branches = branchesQuery.data ?? [];
  const activeBranches = branches.filter((branch) => branch.isActive);
  const hasFilters = Boolean(status || branchId || query.trim());
  const error = transfersQuery.error ?? branchesQuery.error;

  function clearFilters(): void {
    setStatus('');
    setBranchId('');
    setQuery('');
    setPage(1);
  }

  if (!session.data) {
    return null;
  }

  if (!organization) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization yet"
        description="Ask an owner to add you to an organization before moving stock between branches."
      />
    );
  }

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Inventory"
          title="Stock transfers"
          description="Move stock between branches with an auditable dispatch and receipt trail."
        />
        <EmptyState
          icon={ArrowLeftRight}
          title="Transfer access required"
          description="Your role does not include the product:read permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Inventory"
        title="Stock transfers"
        description="Draft inter-branch movements, deduct stock on dispatch, and add it back on receipt."
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setNotice(null);
                setCreateOpen(true);
              }}
              disabled={activeBranches.length < 2}
              title={
                activeBranches.length < 2
                  ? 'Add a second active branch before creating a transfer'
                  : undefined
              }
            >
              <Plus aria-hidden="true" />
              New transfer
            </Button>
          ) : undefined
        }
      />

      <Card className="py-4">
        <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <Label htmlFor="transfer-search">Search transfers</Label>
            <div className="relative mt-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="transfer-search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Search by transfer number, note, or product"
                className="pl-10"
              />
            </div>
          </div>
          <div className="sm:w-44">
            <Label htmlFor="transfer-status">Status</Label>
            <select
              id="transfer-status"
              className={cn(selectClassName, 'mt-1.5')}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as StockTransferStatus | '');
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {stockTransferStatusOptions.map((option) => (
                <option key={option} value={option}>
                  {stockTransferStatusLabels[option]}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:w-52">
            <Label htmlFor="transfer-branch">Branch</Label>
            <select
              id="transfer-branch"
              className={cn(selectClassName, 'mt-1.5')}
              value={branchId}
              onChange={(event) => {
                setBranchId(event.target.value);
                setPage(1);
              }}
              disabled={branchesQuery.isPending}
            >
              <option value="">All branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </select>
          </div>
          {hasFilters ? (
            <Button type="button" variant="ghost" onClick={clearFilters}>
              <X aria-hidden="true" />
              Clear filters
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {error ? (
        <div className="rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {getErrorMessage(error)}
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="rounded-lg border border-success/25 bg-success/5 px-4 py-3 text-sm text-success"
        >
          {notice}
        </div>
      ) : null}

      {transfersQuery.isPending ? (
        <Card>
          <CardContent className="space-y-2 py-2">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-11 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={ArrowLeftRight}
          title={hasFilters ? 'No transfers match' : 'No transfers yet'}
          description={
            hasFilters
              ? 'Try another status, branch, or search term.'
              : 'Create a draft to move stock between branches. Dispatch and receipt post to the stock ledger.'
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : canManage && activeBranches.length >= 2 ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus aria-hidden="true" />
                New transfer
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto" role="region" aria-label="Stock transfers" tabIndex={0}>
            <table className="w-full min-w-[52rem] text-sm">
              <caption className="sr-only">
                Inter-branch stock transfers with route, items, status, and creation details
              </caption>
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Transfer
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Route
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    Items
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Created
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {items.map((transfer) => (
                  <tr key={transfer.id} className="transition-colors hover:bg-secondary/35">
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold">{transfer.transferNumber}</p>
                      {transfer.note ? (
                        <p
                          className="mt-0.5 line-clamp-1 max-w-48 text-[0.6875rem] text-muted-foreground"
                          title={transfer.note}
                        >
                          {transfer.note}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                        <span>{transfer.fromBranch.name}</span>
                        <ArrowLeftRight
                          className="size-3 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>{transfer.toBranch.name}</span>
                      </p>
                      <p className="mt-0.5 font-mono text-[0.625rem] text-muted-foreground">
                        {transfer.fromBranch.code} → {transfer.toBranch.code}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <p className="font-semibold">{formatQuantity(transfer.totalQuantity)}</p>
                      <p className="text-[0.6875rem] text-muted-foreground">
                        {transfer.itemCount} {transfer.itemCount === 1 ? 'product' : 'products'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <TransferStatusBadge status={transfer.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <p>{formatDateTime(transfer.createdAt, timeZone)}</p>
                      <p className="mt-0.5">{transfer.createdBy?.displayName ?? 'System'}</p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setNotice(null);
                          setSelectedTransferId(transfer.id);
                        }}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta ? (
            <TablePagination
              page={meta.page}
              pageSize={meta.pageSize}
              total={meta.total}
              onPageChange={setPage}
              isFetching={transfersQuery.isFetching}
              itemLabel="transfers"
            />
          ) : null}
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ArrowLeftRight className="size-4 text-primary" aria-hidden="true" />
            How transfers affect stock
          </CardTitle>
          <CardDescription>
            Drafts and cancellations never move stock. Dispatching posts a transfer-out movement at
            the source branch; receiving posts a transfer-in movement at the destination. Both
            entries stay in the append-only stock ledger.
          </CardDescription>
        </CardHeader>
      </Card>

      {createOpen && organizationId ? (
        <CreateTransferDialog
          organizationId={organizationId}
          branches={branches}
          onCreated={(transfer) => {
            setCreateOpen(false);
            setSelectedTransferId(transfer.id);
            setPage(1);
            setNotice(
              `${transfer.transferNumber} drafted. Dispatch it when stock leaves ${transfer.fromBranch.name}.`,
            );
          }}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}

      {selectedTransferId && organizationId ? (
        <TransferDetailDialog
          organizationId={organizationId}
          transferId={selectedTransferId}
          canManage={canManage}
          onNotice={setNotice}
          onClose={() => setSelectedTransferId(null)}
        />
      ) : null}
    </div>
  );
}
