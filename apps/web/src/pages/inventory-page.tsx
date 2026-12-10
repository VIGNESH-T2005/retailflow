import type {
  InventoryLevel,
  StockAdjustmentReason,
  StockMovementType,
} from '@retailflow/contracts';
import { Boxes, LoaderCircle, PackagePlus, Search, Warehouse, X } from 'lucide-react';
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
import {
  formatQuantityDelta,
  manualAdjustmentReasons,
  movementDirection,
  projectedQuantity,
  resolveAdjustmentDelta,
  stockAdjustmentReasonLabels,
  stockLevelState,
  stockMovementTypeOptions,
} from '@/features/inventory/helpers';
import {
  useAdjustStock,
  useInventory,
  useStockMovements,
} from '@/features/inventory/use-inventory-queries';
import { useBranches } from '@/features/pos/use-pos-queries';
import { formatDateTime, formatQuantity, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 w-full rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

function StockLevelBadge({ quantity, reorderPoint }: { quantity: string; reorderPoint: string }) {
  const state = stockLevelState(quantity, reorderPoint);

  if (state === 'out') {
    return <Badge variant="destructive">Out of stock</Badge>;
  }

  if (state === 'low') {
    return <Badge variant="warning">Low stock</Badge>;
  }

  return <Badge variant="success">Healthy</Badge>;
}

function AdjustmentModal({
  organizationId,
  level,
  onAdjusted,
  onClose,
}: {
  organizationId: string;
  level: InventoryLevel;
  onAdjusted: (result: { movement: { quantityAfter: string }; level: InventoryLevel }) => void;
  onClose: () => void;
}) {
  const adjustMutation = useAdjustStock(organizationId);
  const [mode, setMode] = useState<'delta' | 'counted'>('delta');
  const [delta, setDelta] = useState('');
  const [counted, setCounted] = useState(level.quantity);
  const [reason, setReason] = useState<StockAdjustmentReason>('STOCK_COUNT');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const resolution = resolveAdjustmentDelta({
    mode,
    delta,
    counted,
    currentQuantity: level.quantity,
  });
  const projected = resolution.delta ? projectedQuantity(level.quantity, resolution.delta) : null;
  const unitLabel = productUnitLabels[level.product.unit];

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    if (!resolution.delta) {
      setError(resolution.error ?? 'Enter a valid stock adjustment.');
      return;
    }

    adjustMutation.mutate(
      {
        branchId: level.branch.id,
        productId: level.product.id,
        quantityDelta: resolution.delta,
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
      },
      {
        onSuccess: (result) => onAdjusted(result),
        onError: (mutationError) => setError(getErrorMessage(mutationError)),
      },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Adjust ${level.product.name}`}
      description={`${level.branch.name} (${level.branch.code}) · posted to the append-only stock ledger`}
      size="md"
      closeDisabled={adjustMutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={adjustMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="stock-adjustment-form"
            disabled={adjustMutation.isPending || !resolution.delta}
          >
            {adjustMutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <PackagePlus aria-hidden="true" />
            )}
            Post adjustment
          </Button>
        </div>
      }
    >
      <form id="stock-adjustment-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-muted/25 px-3 py-2">
            <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
              Current stock
            </p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">
              {formatQuantity(level.quantity)} {unitLabel}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-muted/25 px-3 py-2">
            <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
              Projected stock
            </p>
            <p
              className={cn(
                'mt-0.5 text-sm font-semibold tabular-nums',
                projected && Number(projected) < 0 ? 'text-destructive' : undefined,
              )}
            >
              {projected === null ? '—' : `${formatQuantity(projected)} ${unitLabel}`}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-muted/25 px-3 py-2">
            <p className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
              Reorder point
            </p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">
              {formatQuantity(level.reorderPoint)} {unitLabel}
            </p>
          </div>
        </div>

        <fieldset>
          <legend className="text-[0.6875rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
            Adjustment method
          </legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={mode === 'delta' ? 'default' : 'outline'}
              onClick={() => {
                setMode('delta');
                setError(null);
              }}
              aria-pressed={mode === 'delta'}
            >
              Adjust by
            </Button>
            <Button
              type="button"
              variant={mode === 'counted' ? 'default' : 'outline'}
              onClick={() => {
                setMode('counted');
                setError(null);
              }}
              aria-pressed={mode === 'counted'}
            >
              Set counted quantity
            </Button>
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            {mode === 'delta' ? (
              <>
                <Label htmlFor="adjustment-delta">Quantity change</Label>
                <Input
                  id="adjustment-delta"
                  inputMode="decimal"
                  value={delta}
                  onChange={(event) => {
                    setDelta(event.target.value);
                    setError(null);
                  }}
                  placeholder="-2 or 3.5"
                  autoFocus
                  aria-invalid={delta.length > 0 && !resolution.delta}
                  {...(delta.length > 0 && !resolution.delta
                    ? { 'aria-describedby': 'adjustment-help' }
                    : {})}
                />
                <p id="adjustment-help" className="text-[0.6875rem] text-muted-foreground">
                  Use a negative number to reduce stock. The server recalculates the final level.
                </p>
              </>
            ) : (
              <>
                <Label htmlFor="adjustment-counted">Counted quantity</Label>
                <Input
                  id="adjustment-counted"
                  inputMode="decimal"
                  value={counted}
                  onChange={(event) => {
                    setCounted(event.target.value);
                    setError(null);
                  }}
                  autoFocus
                  aria-invalid={counted.length > 0 && !resolution.delta}
                  {...(counted.length > 0 && !resolution.delta
                    ? { 'aria-describedby': 'adjustment-help' }
                    : {})}
                />
                <p id="adjustment-help" className="text-[0.6875rem] text-muted-foreground">
                  Enter the physical count. The difference becomes the ledger adjustment.
                </p>
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adjustment-reason">Reason</Label>
            <select
              id="adjustment-reason"
              className={selectClassName}
              value={reason}
              onChange={(event) => setReason(event.target.value as StockAdjustmentReason)}
            >
              {manualAdjustmentReasons.map((value) => (
                <option key={value} value={value}>
                  {stockAdjustmentReasonLabels[value]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adjustment-note">Note (optional)</Label>
          <Input
            id="adjustment-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Cycle count variance, damaged carton, or manager remarks"
            maxLength={500}
          />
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

export function InventoryPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const canRead = organization?.permissions.includes('product:read') ?? false;
  const canAdjust = organization?.permissions.includes('inventory:adjust') ?? false;

  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query.trim());
  const [branchId, setBranchId] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [movementPage, setMovementPage] = useState(1);
  const [movementType, setMovementType] = useState<StockMovementType | ''>('');
  const [adjustTarget, setAdjustTarget] = useState<InventoryLevel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const branchesQuery = useBranches(canRead ? organizationId : undefined);
  const inventoryQuery = useInventory(
    canRead ? organizationId : undefined,
    {
      page,
      pageSize: 20,
      ...(branchId ? { branchId } : {}),
      ...(deferredQuery && !lowStockOnly ? { q: deferredQuery } : {}),
    },
    lowStockOnly,
  );
  const movementsQuery = useStockMovements(canRead ? organizationId : undefined, {
    page: movementPage,
    pageSize: 15,
    ...(branchId ? { branchId } : {}),
    ...(movementType ? { type: movementType } : {}),
  });

  const items = inventoryQuery.data?.items ?? [];
  const meta = inventoryQuery.data?.meta;
  const branches = branchesQuery.data ?? [];
  const lowStockOnPage = items.filter((item) => item.isLowStock).length;
  const hasFilters = Boolean(query.trim() || branchId || lowStockOnly);
  const error = inventoryQuery.error ?? movementsQuery.error ?? branchesQuery.error;

  function clearFilters(): void {
    setQuery('');
    setBranchId('');
    setLowStockOnly(false);
    setPage(1);
    setMovementPage(1);
  }

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Inventory"
          title="Stock & movements"
          description="Track branch stock, adjustments, and the append-only stock ledger."
        />
        <EmptyState
          icon={Warehouse}
          title="Inventory access required"
          description="Your role does not include the product:read permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Inventory"
        title="Stock & movements"
        description="Reconcile on-hand quantities, post stock adjustments, and audit every movement by branch."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="tone-sand rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            Matching stock records
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {inventoryQuery.isPending ? '—' : (meta?.total ?? 0)}
          </p>
        </div>
        <div className="tone-clay rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            Low stock on this page
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {inventoryQuery.isPending ? '—' : lowStockOnPage}
          </p>
        </div>
        <div className="tone-leaf rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            Branches tracked
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {branchesQuery.isPending ? '—' : branches.length}
          </p>
        </div>
      </div>

      <Card className="py-4">
        <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <Label htmlFor="inventory-search">Search stock</Label>
            <div className="relative mt-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="inventory-search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Search by product name, SKU, or barcode"
                className="pl-10"
                disabled={lowStockOnly}
                title={
                  lowStockOnly ? 'Search is unavailable while low-stock filtering.' : undefined
                }
              />
            </div>
          </div>
          <div className="sm:w-52">
            <Label htmlFor="inventory-branch">Branch</Label>
            <select
              id="inventory-branch"
              className={cn(selectClassName, 'mt-1.5')}
              value={branchId}
              onChange={(event) => {
                setBranchId(event.target.value);
                setPage(1);
                setMovementPage(1);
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
          <div>
            <span className="text-[0.6875rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Stock level
            </span>
            <label
              htmlFor="inventory-low-stock"
              className="mt-1.5 flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-input bg-card px-3 text-sm"
            >
              <input
                id="inventory-low-stock"
                type="checkbox"
                className="size-4 accent-primary"
                checked={lowStockOnly}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setLowStockOnly(checked);
                  setPage(1);
                  if (checked) {
                    setQuery('');
                  }
                }}
              />
              Only low stock
            </label>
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

      {inventoryQuery.isPending ? (
        <Card>
          <CardContent className="space-y-2 py-2">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-11 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title={hasFilters ? 'No stock records match' : 'No stock recorded yet'}
          description={
            hasFilters
              ? 'Try another branch or clear the stock filters.'
              : 'Stock appears here after products are opened or purchases are received.'
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div
            className="overflow-x-auto"
            role="region"
            aria-label="Branch stock levels"
            tabIndex={0}
          >
            <table className="w-full min-w-[52rem] text-sm">
              <caption className="sr-only">
                On-hand stock, reorder point, and level for each product and branch
              </caption>
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Product
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Branch
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    On hand
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    Reorder point
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Level
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Updated
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    {canAdjust ? 'Adjust' : <span className="sr-only">Actions</span>}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {items.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-secondary/35">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{item.product.name}</p>
                      <p className="font-mono text-[0.6875rem] text-muted-foreground">
                        {item.product.sku}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-medium">{item.branch.name}</span>
                      <span className="ml-1.5 font-mono text-[0.625rem] text-muted-foreground">
                        {item.branch.code}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatQuantity(item.quantity)}{' '}
                      <span className="text-[0.6875rem] font-normal text-muted-foreground">
                        {productUnitLabels[item.product.unit]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">
                      {formatQuantity(item.reorderPoint)}
                    </td>
                    <td className="px-4 py-3">
                      <StockLevelBadge quantity={item.quantity} reorderPoint={item.reorderPoint} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(item.updatedAt, timeZone)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canAdjust ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setNotice(null);
                            setAdjustTarget(item);
                          }}
                        >
                          <PackagePlus aria-hidden="true" />
                          Adjust
                        </Button>
                      ) : null}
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
              isFetching={inventoryQuery.isFetching}
              itemLabel="stock records"
            />
          ) : null}
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-start justify-between gap-3 pb-1">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Warehouse className="size-4 text-primary" aria-hidden="true" />
              Stock ledger
            </CardTitle>
            <CardDescription>
              Every sale, return, receipt, and adjustment in chronological order
            </CardDescription>
          </div>
          <div className="w-44 shrink-0">
            <label htmlFor="movement-type" className="sr-only">
              Filter movements by type
            </label>
            <select
              id="movement-type"
              className={selectClassName}
              value={movementType}
              onChange={(event) => {
                setMovementType(event.target.value as StockMovementType | '');
                setMovementPage(1);
              }}
            >
              <option value="">All movement types</option>
              {stockMovementTypeOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {movementsQuery.isPending ? (
            <div className="space-y-2 px-4 py-4">
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          ) : (movementsQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState
              icon={Warehouse}
              title="No stock movements match"
              description="Adjust stock or clear the movement type filter to see the ledger."
              className="border-0 bg-transparent py-8"
            />
          ) : (
            <div
              className="overflow-x-auto"
              role="region"
              aria-label="Stock movement ledger"
              tabIndex={0}
            >
              <table className="w-full min-w-[64rem] text-sm">
                <caption className="sr-only">
                  Stock movements with time, product, branch, type, quantity change, and actor
                </caption>
                <thead>
                  <tr className="border-y border-border bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                    <th scope="col" className="px-4 py-2.5 font-bold">
                      When
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-bold">
                      Product
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-bold">
                      Branch
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-bold">
                      Type
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-bold">
                      Change
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-bold">
                      After
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-bold">
                      By
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-bold">
                      Note
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {(movementsQuery.data?.items ?? []).map((movement) => {
                    const direction = movementDirection(movement.quantityDelta);

                    return (
                      <tr key={movement.id} className="transition-colors hover:bg-secondary/35">
                        <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground">
                          {formatDateTime(movement.createdAt, timeZone)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{movement.product.name}</p>
                          <p className="font-mono text-[0.6875rem] text-muted-foreground">
                            {movement.product.sku}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-medium">{movement.branch.name}</span>
                          <span className="ml-1.5 font-mono text-[0.625rem] text-muted-foreground">
                            {movement.branch.code}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="secondary">
                            {stockMovementTypeOptions.find(
                              ([value]) => value === movement.type,
                            )?.[1] ?? movement.type}
                          </Badge>
                          {movement.reason ? (
                            <p className="mt-1 text-[0.6875rem] text-muted-foreground">
                              {stockAdjustmentReasonLabels[movement.reason]}
                            </p>
                          ) : null}
                        </td>
                        <td
                          className={cn(
                            'px-4 py-3 text-right font-semibold tabular-nums',
                            direction === 'out' ? 'text-destructive' : 'text-success',
                          )}
                        >
                          {formatQuantityDelta(movement.quantityDelta)}{' '}
                          <span className="text-[0.6875rem] font-normal text-muted-foreground">
                            {productUnitLabels[movement.product.unit]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatQuantity(movement.quantityAfter)}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {movement.createdBy?.displayName ?? 'System'}
                        </td>
                        <td className="max-w-56 px-4 py-3 text-xs text-muted-foreground">
                          <span className="line-clamp-2" title={movement.note ?? undefined}>
                            {movement.note ?? '—'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {movementsQuery.data?.meta ? (
            <TablePagination
              page={movementsQuery.data.meta.page}
              pageSize={movementsQuery.data.meta.pageSize}
              total={movementsQuery.data.meta.total}
              onPageChange={setMovementPage}
              isFetching={movementsQuery.isFetching}
              itemLabel="movements"
            />
          ) : null}
        </CardContent>
      </Card>

      {adjustTarget ? (
        <AdjustmentModal
          organizationId={organizationId ?? ''}
          level={adjustTarget}
          onAdjusted={(result) => {
            setAdjustTarget(null);
            setNotice(
              `${result.level.product.name} at ${result.level.branch.code} is now ${formatQuantity(
                result.level.quantity,
              )} ${productUnitLabels[result.level.product.unit]}.`,
            );
          }}
          onClose={() => setAdjustTarget(null)}
        />
      ) : null}
    </div>
  );
}
