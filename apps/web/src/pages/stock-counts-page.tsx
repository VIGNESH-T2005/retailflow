import type {
  Branch,
  PosProduct,
  SaveStockCountCountsRequest,
  StockCount,
  StockCountStatus,
} from '@retailflow/contracts';
import {
  Ban,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  LoaderCircle,
  Plus,
  Save,
  Search,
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
  buildCountedItems,
  buildStockCountProductIds,
  formatVariance,
  stockCountBadgeVariant,
  stockCountStatusLabels,
  stockCountStatusOptions,
} from '@/features/stock-counts/helpers';
import {
  useCancelStockCount,
  useCreateStockCount,
  usePostStockCount,
  useSaveStockCountCounts,
  useStockCount,
  useStockCounts,
} from '@/features/stock-counts/use-stock-count-queries';
import { formatDateTime, formatQuantity, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 w-full rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

const inlineSelectClassName =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

interface SelectedCountProduct {
  key: string;
  productId: string;
  productName: string;
  sku: string;
  unit: PosProduct['unit'];
  availableQuantity: string;
}

function StockCountStatusBadge({ status }: { status: StockCountStatus }) {
  return <Badge variant={stockCountBadgeVariant(status)}>{stockCountStatusLabels[status]}</Badge>;
}

function CreateStockCountDialog({
  organizationId,
  branches,
  onCreated,
  onClose,
}: {
  organizationId: string;
  branches: Branch[];
  onCreated: (stockCount: StockCount) => void;
  onClose: () => void;
}) {
  const activeBranches = branches.filter((branch) => branch.isActive);
  const [branchId, setBranchId] = useState(activeBranches[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [pendingProductId, setPendingProductId] = useState('');
  const [selected, setSelected] = useState<SelectedCountProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(productQuery);
  const products = useProductSearch(organizationId, branchId || undefined, deferredQuery);
  const createMutation = useCreateStockCount(organizationId);
  const selectedIds = new Set(selected.map((line) => line.productId));
  const availableProducts = (products.data ?? []).filter((product) => !selectedIds.has(product.id));

  function addProduct(product: PosProduct): void {
    setSelected((current) => {
      if (current.some((line) => line.productId === product.id)) {
        return current;
      }

      return [
        ...current,
        {
          key: crypto.randomUUID(),
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          unit: product.unit,
          availableQuantity: product.availableQuantity,
        },
      ];
    });
    setPendingProductId('');
    setError(null);
  }

  function addPendingProduct(): void {
    const product = availableProducts.find((entry) => entry.id === pendingProductId);
    if (product) {
      addProduct(product);
    }
  }

  function addAllShown(): void {
    for (const product of availableProducts) {
      addProduct(product);
    }
  }

  function handleBranchChange(nextBranchId: string): void {
    setBranchId(nextBranchId);
    setSelected([]);
    setProductQuery('');
    setPendingProductId('');
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    if (!branchId) {
      setError('Choose the branch that is being counted.');
      return;
    }

    const result = buildStockCountProductIds(selected);
    if (result.error || !result.productIds) {
      setError(result.error ?? 'Add at least one product to the stock count.');
      return;
    }

    createMutation.mutate(
      {
        branchId,
        ...(note.trim() ? { note: note.trim() } : {}),
        productIds: result.productIds,
      },
      {
        onSuccess: (stockCount) => onCreated(stockCount),
        onError: (mutationError) => setError(getErrorMessage(mutationError)),
      },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New stock count"
      description="Snapshot the expected stock at a branch, then record the physical quantities you find."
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
          <Button type="submit" form="create-stock-count-form" disabled={createMutation.isPending}>
            {createMutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <ClipboardCheck aria-hidden="true" />
            )}
            Save draft count
          </Button>
        </div>
      }
    >
      <form id="create-stock-count-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="count-branch">Branch</Label>
            <select
              id="count-branch"
              className={inlineSelectClassName}
              value={branchId}
              onChange={(event) => handleBranchChange(event.target.value)}
              required
            >
              <option value="">Choose a branch</option>
              {activeBranches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </select>
            <p className="text-[0.6875rem] text-muted-foreground">
              Expected quantities are snapshotted here.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="count-note">Note</Label>
            <Input
              id="count-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Cycle count, aisle, or reference"
              maxLength={500}
            />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-border/70 p-3">
          <div>
            <p className="text-sm font-medium">Products to count</p>
            <p className="text-[0.6875rem] text-muted-foreground">
              Search the branch stock, then add the products the team will physically count.
            </p>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={productQuery}
              onChange={(event) => {
                setProductQuery(event.target.value);
                setPendingProductId('');
              }}
              className="pl-9"
              placeholder="Find a product by name, SKU, or barcode"
              aria-label="Find a product"
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              className={inlineSelectClassName}
              value={pendingProductId}
              onChange={(event) => setPendingProductId(event.target.value)}
              aria-label="Product to add"
              disabled={availableProducts.length === 0}
            >
              <option value="">
                {availableProducts.length === 0 ? 'No matching products' : 'Choose a product'}
              </option>
              {availableProducts.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name} · {product.sku} · on hand{' '}
                  {formatQuantity(product.availableQuantity)}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              onClick={addPendingProduct}
              disabled={!pendingProductId}
            >
              <Plus aria-hidden="true" />
              Add
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={addAllShown}
              disabled={availableProducts.length === 0}
            >
              Add all shown
            </Button>
          </div>

          {products.error ? (
            <p className="text-xs text-destructive">{getErrorMessage(products.error)}</p>
          ) : null}

          {selected.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
              No products selected yet. Add at least one line to start the count.
            </p>
          ) : (
            <div className="space-y-2">
              {selected.map((line) => (
                <div
                  key={line.key}
                  className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{line.productName}</p>
                    <p className="font-mono text-[0.6875rem] text-muted-foreground">
                      {line.sku} · on hand {formatQuantity(line.availableQuantity)}{' '}
                      {productUnitLabels[line.unit]}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${line.productName}`}
                    onClick={() =>
                      setSelected((current) => current.filter((entry) => entry.key !== line.key))
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <p className="text-right text-[0.6875rem] text-muted-foreground">
                {selected.length} {selected.length === 1 ? 'product' : 'products'} selected
              </p>
            </div>
          )}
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

function CountDetailContent({
  stockCount,
  canManage,
  saving,
  posting,
  cancelling,
  error,
  onSave,
  onPost,
  onCancel,
}: {
  stockCount: StockCount;
  canManage: boolean;
  saving: boolean;
  posting: boolean;
  cancelling: boolean;
  error: string | null;
  onSave: (input: SaveStockCountCountsRequest) => void;
  onPost: (input: SaveStockCountCountsRequest) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(stockCount.items.map((item) => [item.id, item.countedQuantity ?? ''])),
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const isDraft = stockCount.status === 'DRAFT';
  const editable = isDraft && canManage;
  const lines = stockCount.items.map((item) => ({
    itemId: item.id,
    value: values[item.id] ?? '',
  }));
  const countedLines = lines.filter((line) => line.value.trim() !== '');
  const localVariance = lines.reduce((total, line, index) => {
    const item = stockCount.items[index];
    const numeric = Number(line.value.trim());
    if (!item || !line.value.trim() || !Number.isFinite(numeric)) {
      return total;
    }

    return total + (numeric - Number(item.expectedQuantity));
  }, 0);
  const localVarianceItems = lines.filter((line, index) => {
    const item = stockCount.items[index];
    const numeric = Number(line.value.trim());
    return (
      item !== undefined &&
      line.value.trim() !== '' &&
      Number.isFinite(numeric) &&
      numeric !== Number(item.expectedQuantity)
    );
  }).length;

  function handleSave(): void {
    setLocalError(null);
    setNotice(null);
    const result = buildCountedItems(lines, false);
    if (result.error || !result.items) {
      setLocalError(result.error ?? 'Check the counted quantities.');
      return;
    }

    onSave({ items: result.items });
  }

  function handlePost(): void {
    setLocalError(null);
    setNotice(null);
    const result = buildCountedItems(lines, true);
    if (result.error || !result.items) {
      setLocalError(result.error ?? 'Enter a counted quantity for every item.');
      return;
    }

    if (
      !window.confirm(
        `Post ${stockCount.countNumber}? Stock at ${stockCount.branch.name} will be adjusted to the counted quantities.`,
      )
    ) {
      return;
    }

    onPost({ items: result.items });
  }

  function varianceFor(itemId: string): string | null {
    const item = stockCount.items.find((entry) => entry.id === itemId);
    const raw = (values[itemId] ?? '').trim();
    if (!item || !raw) {
      return null;
    }

    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) {
      return null;
    }

    return formatVariance((numeric - Number(item.expectedQuantity)).toFixed(3));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StockCountStatusBadge status={stockCount.status} />
          <span className="text-xs text-muted-foreground">
            Created {formatDateTime(stockCount.createdAt)} by{' '}
            {stockCount.createdBy?.displayName ?? 'System'}
          </span>
        </div>
        <span className="text-xs text-muted-foreground">
          {editable ? countedLines.length : stockCount.countedItemCount} of {stockCount.itemCount}{' '}
          counted
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-muted/25 px-3 py-2">
          <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
            Branch
          </p>
          <p className="mt-0.5 text-sm font-semibold">{stockCount.branch.name}</p>
          <p className="font-mono text-[0.625rem] text-muted-foreground">
            {stockCount.branch.code}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-muted/25 px-3 py-2">
          <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
            Variance
          </p>
          <p className="mt-0.5 text-sm font-semibold">
            {editable
              ? `${localVarianceItems} ${localVarianceItems === 1 ? 'line' : 'lines'} · ${formatVariance(localVariance.toFixed(3))}`
              : `${stockCount.varianceItemCount} ${stockCount.varianceItemCount === 1 ? 'line' : 'lines'} · ${formatVariance(stockCount.netVarianceQuantity)}`}
          </p>
          <p className="text-[0.625rem] text-muted-foreground">Counted minus expected</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
        {stockCount.postedAt ? (
          <span>
            Posted {formatDateTime(stockCount.postedAt)} by{' '}
            {stockCount.postedBy?.displayName ?? 'System'}
          </span>
        ) : null}
        {stockCount.cancelledAt ? (
          <span>
            Cancelled {formatDateTime(stockCount.cancelledAt)} by{' '}
            {stockCount.cancelledBy?.displayName ?? 'System'}
          </span>
        ) : null}
      </div>

      {stockCount.note ? (
        <p className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
          {stockCount.note}
        </p>
      ) : null}

      {isDraft ? (
        <p className="text-xs text-muted-foreground">
          Draft counts have no stock effect. Enter the physical quantity for every line, save your
          progress, then post the count to record the differences.
        </p>
      ) : null}
      {stockCount.status === 'POSTED' ? (
        <p className="flex items-center gap-1.5 text-xs text-success">
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          Count posted. Stock was adjusted to the counted quantities, and zero-variance lines
          created no movements.
        </p>
      ) : null}
      {stockCount.status === 'CANCELLED' ? (
        <p className="text-xs text-muted-foreground">
          This count was cancelled before posting, so no stock moved.
        </p>
      ) : null}

      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleSave} disabled={saving || posting || cancelling}>
            {saving ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Save aria-hidden="true" />
            )}
            Save counts
          </Button>
          <Button onClick={handlePost} disabled={saving || posting || cancelling}>
            {posting ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <ClipboardCheck aria-hidden="true" />
            )}
            Post count
          </Button>
          <Button variant="outline" onClick={onCancel} disabled={saving || posting || cancelling}>
            {cancelling ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Ban aria-hidden="true" />
            )}
            Cancel count
          </Button>
        </div>
      ) : null}

      {(localError ?? error) ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
        >
          {localError ?? error}
        </p>
      ) : null}

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-success/25 bg-success/5 px-3.5 py-2.5 text-xs text-success"
        >
          {notice}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border/70">
        <table className="w-full min-w-[34rem] text-sm">
          <caption className="sr-only">
            Expected and counted quantities for this stock count
          </caption>
          <thead>
            <tr className="border-b border-border bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
              <th scope="col" className="px-3 py-2 font-bold">
                Product
              </th>
              <th scope="col" className="px-3 py-2 text-right font-bold">
                Expected
              </th>
              <th scope="col" className="px-3 py-2 text-right font-bold">
                Counted
              </th>
              <th scope="col" className="px-3 py-2 text-right font-bold">
                Variance
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {stockCount.items.map((item) => {
              const variance = editable ? varianceFor(item.id) : item.varianceQuantity;
              const numericVariance = variance === null ? null : Number(variance);

              return (
                <tr key={item.id}>
                  <td className="px-3 py-2.5">
                    <p className="font-medium">{item.name}</p>
                    <p className="font-mono text-[0.6875rem] text-muted-foreground">{item.sku}</p>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatQuantity(item.expectedQuantity)}{' '}
                    <span className="text-[0.6875rem] text-muted-foreground">
                      {productUnitLabels[item.unit]}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {editable ? (
                      <Input
                        type="number"
                        min="0"
                        step="0.001"
                        inputMode="decimal"
                        value={values[item.id] ?? ''}
                        onChange={(event) => {
                          setValues((current) => ({
                            ...current,
                            [item.id]: event.target.value,
                          }));
                          setLocalError(null);
                          setNotice(null);
                        }}
                        className="ml-auto h-9 w-28 text-right tabular-nums"
                        aria-label={`Counted quantity for ${item.name}`}
                        placeholder="Not counted"
                      />
                    ) : (
                      <span className="font-semibold tabular-nums">
                        {item.countedQuantity === null ? '—' : formatQuantity(item.countedQuantity)}
                      </span>
                    )}
                  </td>
                  <td
                    className={cn(
                      'px-3 py-2.5 text-right font-semibold tabular-nums',
                      numericVariance === null || numericVariance === 0
                        ? 'text-muted-foreground'
                        : numericVariance > 0
                          ? 'text-warning'
                          : 'text-destructive',
                    )}
                  >
                    {variance === null ? '—' : variance}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StockCountDetailDialog({
  organizationId,
  stockCountId,
  canManage,
  onNotice,
  onClose,
}: {
  organizationId: string;
  stockCountId: string;
  canManage: boolean;
  onNotice: (message: string) => void;
  onClose: () => void;
}) {
  const detail = useStockCount(organizationId, stockCountId);
  const saveMutation = useSaveStockCountCounts(organizationId);
  const postMutation = usePostStockCount(organizationId);
  const cancelMutation = useCancelStockCount(organizationId);
  const [error, setError] = useState<string | null>(null);
  const stockCount = detail.data;
  const actionPending =
    saveMutation.isPending || postMutation.isPending || cancelMutation.isPending;

  function handleSave(input: SaveStockCountCountsRequest): void {
    if (!stockCount) {
      return;
    }

    setError(null);
    saveMutation.mutate(
      { stockCountId: stockCount.id, input },
      {
        onSuccess: (updated) =>
          onNotice(
            `${updated.countNumber} counts saved. Post the count when every line is verified.`,
          ),
        onError: (mutationError) => setError(getErrorMessage(mutationError)),
      },
    );
  }

  function handlePost(input: SaveStockCountCountsRequest): void {
    if (!stockCount) {
      return;
    }

    setError(null);
    saveMutation.mutate(
      { stockCountId: stockCount.id, input },
      {
        onSuccess: () => {
          postMutation.mutate(stockCount.id, {
            onSuccess: (updated) => {
              onNotice(
                updated.varianceItemCount === 0
                  ? `${updated.countNumber} posted with no variance. Stock already matched the count.`
                  : `${updated.countNumber} posted. ${updated.varianceItemCount} variance ${updated.varianceItemCount === 1 ? 'line was' : 'lines were'} adjusted.`,
              );
            },
            onError: (mutationError) => setError(getErrorMessage(mutationError)),
          });
        },
        onError: (mutationError) => setError(getErrorMessage(mutationError)),
      },
    );
  }

  function handleCancel(): void {
    if (!stockCount) {
      return;
    }

    if (!window.confirm(`Cancel draft stock count ${stockCount.countNumber}?`)) {
      return;
    }

    setError(null);
    cancelMutation.mutate(stockCount.id, {
      onSuccess: (updated) => onNotice(`${updated.countNumber} cancelled. No stock moved.`),
      onError: (mutationError) => setError(getErrorMessage(mutationError)),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={stockCount?.countNumber ?? 'Stock count'}
      description={
        stockCount
          ? `${stockCount.branch.name} (${stockCount.branch.code})`
          : 'Loading count details…'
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
      ) : stockCount ? (
        <CountDetailContent
          stockCount={stockCount}
          canManage={canManage}
          saving={saveMutation.isPending}
          posting={postMutation.isPending}
          cancelling={cancelMutation.isPending}
          error={error}
          onSave={handleSave}
          onPost={handlePost}
          onCancel={handleCancel}
        />
      ) : null}
    </Modal>
  );
}

export function StockCountsPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const canRead = organization?.permissions.includes('product:read') ?? false;
  const canManage = organization?.permissions.includes('inventory:adjust') ?? false;

  const [status, setStatus] = useState<StockCountStatus | ''>('');
  const [branchId, setBranchId] = useState('');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query.trim());
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedStockCountId, setSelectedStockCountId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const branchesQuery = useBranches(canRead ? organizationId : undefined);
  const stockCountsQuery = useStockCounts(canRead ? organizationId : undefined, {
    page,
    pageSize: 20,
    ...(status ? { status } : {}),
    ...(branchId ? { branchId } : {}),
    ...(deferredQuery ? { q: deferredQuery } : {}),
  });

  const items = stockCountsQuery.data?.items ?? [];
  const meta = stockCountsQuery.data?.meta;
  const branches = branchesQuery.data ?? [];
  const activeBranches = branches.filter((branch) => branch.isActive);
  const hasFilters = Boolean(status || branchId || query.trim());
  const error = stockCountsQuery.error ?? branchesQuery.error;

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
        description="Ask an owner to add you to an organization before counting stock."
      />
    );
  }

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Inventory"
          title="Stock counts"
          description="Snapshot expected stock, record physical counts, and post variance."
        />
        <EmptyState
          icon={ClipboardList}
          title="Stock count access required"
          description="Your role does not include the product:read permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Inventory"
        title="Stock counts"
        description="Snapshot expected stock at a branch, record what is physically on the shelf, and post the variance."
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setNotice(null);
                setCreateOpen(true);
              }}
              disabled={activeBranches.length === 0}
              title={
                activeBranches.length === 0
                  ? 'Add an active branch before starting a stock count'
                  : undefined
              }
            >
              <Plus aria-hidden="true" />
              New count
            </Button>
          ) : undefined
        }
      />

      <Card className="py-4">
        <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <Label htmlFor="count-search">Search stock counts</Label>
            <div className="relative mt-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="count-search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Search by count number, note, or branch"
                className="pl-10"
              />
            </div>
          </div>
          <div className="sm:w-44">
            <Label htmlFor="count-status">Status</Label>
            <select
              id="count-status"
              className={cn(selectClassName, 'mt-1.5')}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as StockCountStatus | '');
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {stockCountStatusOptions.map((option) => (
                <option key={option} value={option}>
                  {stockCountStatusLabels[option]}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:w-52">
            <Label htmlFor="count-branch-filter">Branch</Label>
            <select
              id="count-branch-filter"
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

      {stockCountsQuery.isPending ? (
        <Card>
          <CardContent className="space-y-2 py-2">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-11 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={hasFilters ? 'No stock counts match' : 'No stock counts yet'}
          description={
            hasFilters
              ? 'Try another status, branch, or search term.'
              : 'Start a count to snapshot expected stock, record physical quantities, and post the differences.'
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : canManage && activeBranches.length > 0 ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus aria-hidden="true" />
                New count
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto" role="region" aria-label="Stock counts" tabIndex={0}>
            <table className="w-full min-w-[54rem] text-sm">
              <caption className="sr-only">
                Stock counts with branch, counting progress, variance, status, and creation details
              </caption>
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Count
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Branch
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    Counted
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    Variance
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
                {items.map((stockCount) => (
                  <tr key={stockCount.id} className="transition-colors hover:bg-secondary/35">
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold">{stockCount.countNumber}</p>
                      {stockCount.note ? (
                        <p
                          className="mt-0.5 line-clamp-1 max-w-48 text-[0.6875rem] text-muted-foreground"
                          title={stockCount.note}
                        >
                          {stockCount.note}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium">{stockCount.branch.name}</p>
                      <p className="mt-0.5 font-mono text-[0.625rem] text-muted-foreground">
                        {stockCount.branch.code}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <p className="font-semibold">
                        {stockCount.countedItemCount}/{stockCount.itemCount}
                      </p>
                      <p className="text-[0.6875rem] text-muted-foreground">
                        {stockCount.itemCount === 1 ? 'product' : 'products'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <p className="font-semibold">
                        {formatVariance(stockCount.netVarianceQuantity)}
                      </p>
                      <p className="text-[0.6875rem] text-muted-foreground">
                        {stockCount.varianceItemCount}{' '}
                        {stockCount.varianceItemCount === 1 ? 'variance line' : 'variance lines'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StockCountStatusBadge status={stockCount.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <p>{formatDateTime(stockCount.createdAt, timeZone)}</p>
                      <p className="mt-0.5">{stockCount.createdBy?.displayName ?? 'System'}</p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setNotice(null);
                          setSelectedStockCountId(stockCount.id);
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
              isFetching={stockCountsQuery.isFetching}
              itemLabel="stock counts"
            />
          ) : null}
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <ClipboardList className="size-4 text-primary" aria-hidden="true" />
            How stock counts affect stock
          </CardTitle>
          <CardDescription>
            Creating a count snapshots the expected quantities and never moves stock. Saving counts
            only records what was counted. Posting writes one stock-count adjustment per variance
            line to the append-only ledger, so every difference stays traceable.
          </CardDescription>
        </CardHeader>
      </Card>

      {createOpen && organizationId ? (
        <CreateStockCountDialog
          organizationId={organizationId}
          branches={branches}
          onCreated={(stockCount) => {
            setCreateOpen(false);
            setSelectedStockCountId(stockCount.id);
            setPage(1);
            setNotice(
              `${stockCount.countNumber} drafted with ${stockCount.itemCount} ${stockCount.itemCount === 1 ? 'product' : 'products'}. Count the shelves, then post.`,
            );
          }}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}

      {selectedStockCountId && organizationId ? (
        <StockCountDetailDialog
          key={selectedStockCountId}
          organizationId={organizationId}
          stockCountId={selectedStockCountId}
          canManage={canManage}
          onNotice={setNotice}
          onClose={() => setSelectedStockCountId(null)}
        />
      ) : null}
    </div>
  );
}
