import {
  type CalculatedSale,
  type CheckoutRequest,
  type Customer,
  type PosProduct,
  type Sale,
  PosCalculationError,
  calculateSale,
  formatMoney,
} from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  History,
  LoaderCircle,
  RefreshCw,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageOrnament } from '@/components/ui/mandala';
import { PageHeader } from '@/components/ui/page-header';
import { CustomerPicker } from '@/features/pos/customer-picker';
import { CartPanel } from '@/features/pos/cart-panel';
import { PaymentPanel } from '@/features/pos/payment-panel';
import { ProductCatalog } from '@/features/pos/product-catalog';
import { ReceiptDialog } from '@/features/pos/receipt-dialog';
import { RecentSales } from '@/features/pos/recent-sales';
import { checkout, fetchPosProductByBarcode, searchPosProducts } from '@/features/pos/api';
import { summarizePayments } from '@/features/pos/payment-summary';
import { useCheckoutDraft } from '@/features/pos/use-checkout-draft';
import {
  useBranches,
  useProductSearch,
  useRecentSales,
  useTaxSetting,
} from '@/features/pos/use-pos-queries';
import { useSession } from '@/features/auth/use-session';
import { ApiRequestError } from '@/lib/api-client';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClassName =
  'h-10 min-w-0 rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

type WorkspaceView = 'catalog' | 'recent';

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.details?.[0]?.message ?? error.message;
  }

  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function PosPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const draft = useCheckoutDraft();
  const [organizationId, setOrganizationId] = useState<string | undefined>();
  const [branchId, setBranchId] = useState<string | undefined>();
  const [search, setSearch] = useState('');
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [view, setView] = useState<WorkspaceView>('catalog');
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search);

  const organizations = session.data?.organizations ?? [];
  const organization =
    organizations.find((entry) => entry.id === organizationId) ?? organizations[0];
  const branches = useBranches(organization?.id);
  const activeBranches = (branches.data ?? []).filter((branch) => branch.isActive);
  const defaultBranch = activeBranches.find((entry) => entry.code === 'MAIN') ?? activeBranches[0];
  const branch = activeBranches.find((entry) => entry.id === branchId) ?? defaultBranch;
  const taxSetting = useTaxSetting(organization?.id);
  const products = useProductSearch(organization?.id, branch?.id, deferredSearch);
  const recentSales = useRecentSales(organization?.id);
  const canSell = organization?.permissions.includes('sale:create') ?? false;

  const checkoutMutation = useMutation({
    mutationFn: (variables: { idempotencyKey: string; input: CheckoutRequest }) => {
      if (!organization) {
        throw new Error('Choose an organization before checking out.');
      }

      return checkout(organization.id, variables.idempotencyKey, variables.input);
    },
    onSuccess: (sale) => {
      setReceiptSale(sale);
      setCheckoutError(null);
      setScanMessage(null);
      setSearch('');
      setView('catalog');
      draft.resetAfterSale();
      setSelectedCustomer(null);
      void queryClient.invalidateQueries({
        queryKey: ['sales', 'recent', organization?.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ['pos', 'products', organization?.id],
      });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['pos', 'customers'] });
    },
    onError: (error) => {
      setCheckoutError(errorMessage(error));
    },
  });

  const taxSnapshot = taxSetting.data
    ? {
        standardRateBps: taxSetting.data.standardRateBps,
        reducedRateBps: taxSetting.data.reducedRateBps,
        pricesIncludeTax: taxSetting.data.pricesIncludeTax,
      }
    : null;

  let calculated: CalculatedSale | null = null;
  let calculationError: string | null = null;

  if (taxSnapshot && draft.cart.length > 0) {
    try {
      calculated = calculateSale(
        taxSnapshot,
        draft.cart.map((line) => ({
          unitPrice: line.product.sellingPrice,
          quantity: line.quantity,
          discount: line.discount,
          taxCategory: line.product.taxCategory,
        })),
      );
    } catch (error) {
      calculationError =
        error instanceof PosCalculationError || error instanceof Error
          ? error.message
          : 'The cart could not be calculated.';
    }
  }

  const total = calculated?.total ?? '0.0000';
  const paymentSummary = summarizePayments(draft.payments, total);
  const isSubmitting = checkoutMutation.isPending;
  const disabled = isSubmitting;

  function resetSaleContext(): void {
    draft.resetAfterSale();
    setSelectedCustomer(null);
    setCheckoutError(null);
    setScanMessage(null);
    setSearch('');
  }

  function handleOrganizationChange(nextOrganizationId: string): void {
    if (nextOrganizationId === organization?.id) {
      return;
    }

    setOrganizationId(nextOrganizationId);
    setBranchId(undefined);
    setReceiptSale(null);
    resetSaleContext();
  }

  function handleBranchChange(nextBranchId: string): void {
    if (nextBranchId === branch?.id) {
      return;
    }

    setBranchId(nextBranchId);
    resetSaleContext();
  }

  function addProduct(product: PosProduct): void {
    if (disabled) {
      return;
    }

    const result = draft.addProduct(product);
    if (result === 'limit-reached') {
      setScanMessage(
        `${product.name} is limited to ${product.availableQuantity} ${product.unit} at this branch.`,
      );
    } else if (result === 'out-of-stock') {
      setScanMessage(`${product.name} is out of stock at this branch.`);
    } else {
      setScanMessage(null);
    }
  }

  async function handleScan(): Promise<void> {
    const code = search.trim();
    if (!code) {
      return;
    }

    if (!organization || !branch) {
      setScanMessage('Choose an active branch before scanning.');
      return;
    }

    setScanning(true);
    setScanMessage(null);

    try {
      const product = await queryClient.fetchQuery({
        queryKey: ['pos', 'barcode', organization.id, branch.id, code],
        queryFn: ({ signal }) => fetchPosProductByBarcode(organization.id, branch.id, code, signal),
        staleTime: 15_000,
      });

      addProduct(product);
      setSearch('');
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) {
        try {
          const matches = await searchPosProducts(organization.id, branch.id, code);
          if (matches.length === 1 && matches[0]) {
            addProduct(matches[0]);
            setSearch('');
            return;
          }

          if (matches.length > 1) {
            setSearch(code);
            setScanMessage('Several products match. Choose the correct item below.');
            return;
          }

          setScanMessage(`No active product matches “${code}” at this branch.`);
        } catch (searchError) {
          setScanMessage(errorMessage(searchError));
        }
      } else {
        setScanMessage(errorMessage(error));
      }
    } finally {
      setScanning(false);
    }
  }

  function handleCheckout(): void {
    setCheckoutError(null);

    if (!organization || !branch) {
      setCheckoutError('Choose an organization and branch before checking out.');
      return;
    }

    if (!taxSnapshot || !calculated) {
      setCheckoutError('The cart needs at least one valid item and a GST configuration.');
      return;
    }

    const summary = summarizePayments(draft.payments, calculated.total);
    if (!summary.normalized) {
      setCheckoutError(summary.error ?? 'Payments could not be validated.');
      return;
    }

    const storeCreditUsed = draft.payments
      .filter((payment) => payment.method === 'STORE_CREDIT')
      .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);

    if (storeCreditUsed > 0 && !selectedCustomer) {
      setCheckoutError('Select a customer before paying with store credit.');
      return;
    }

    if (selectedCustomer && storeCreditUsed > Number(selectedCustomer.creditBalance)) {
      setCheckoutError('Store credit used exceeds the customer’s available balance.');
      return;
    }

    const body: CheckoutRequest = {
      branchId: branch.id,
      items: draft.cart.map((line, index) => {
        const calculatedLine = calculated.lines[index];
        if (!calculatedLine) {
          throw new Error('Cart line calculation was incomplete.');
        }

        return {
          productId: line.product.id,
          quantity: calculatedLine.quantity,
          discount: calculatedLine.discountAmount,
        };
      }),
      payments: summary.normalized.map((payment) => ({
        method: payment.method,
        amount: formatMoney(payment.amount),
        ...(payment.tenderedAmount ? { tenderedAmount: payment.tenderedAmount } : {}),
        ...(payment.reference ? { reference: payment.reference } : {}),
      })),
    };

    if (selectedCustomer) {
      body.customerId = selectedCustomer.id;
    }

    if (draft.notes.trim()) {
      body.notes = draft.notes.trim();
    }

    checkoutMutation.mutate({ idempotencyKey: draft.checkoutKey, input: body });
  }

  if (!session.data) {
    return null;
  }

  if (organizations.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        title="No organization yet"
        description="Ask an owner to add you to an organization before opening the point of sale."
      />
    );
  }

  if (!canSell) {
    return (
      <EmptyState
        icon={ShoppingBag}
        title="POS access is restricted"
        description="Your role does not include the sale:create permission."
      />
    );
  }

  return (
    <div className="relative isolate space-y-5">
      <PageOrnament />

      <PageHeader
        eyebrow="Register open"
        title="Point of sale"
        description="Scan products, apply line discounts, split payments, and print an 80 mm invoice."
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/80 p-3 shadow-[var(--elevation-soft)] sm:flex-row sm:flex-wrap sm:items-end">
        <div className="space-y-1">
          <label
            htmlFor="pos-organization"
            className="block text-[0.6875rem] font-medium text-muted-foreground"
          >
            Organization
          </label>
          <div className="relative">
            <Store
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <select
              id="pos-organization"
              className={cn(selectClassName, 'w-full pl-9 sm:w-52')}
              value={organization?.id ?? ''}
              onChange={(event) => handleOrganizationChange(event.target.value)}
              disabled={disabled || organizations.length < 2}
            >
              {organizations.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="pos-branch"
            className="block text-[0.6875rem] font-medium text-muted-foreground"
          >
            Branch
          </label>
          <div className="relative">
            <Building2
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <select
              id="pos-branch"
              className={cn(selectClassName, 'w-full pl-9 sm:w-52')}
              value={branch?.id ?? ''}
              onChange={(event) => handleBranchChange(event.target.value)}
              disabled={disabled || activeBranches.length < 2}
            >
              {activeBranches.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {taxSetting.data ? (
          <div className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-[0.6875rem] leading-5 text-warning sm:ml-auto">
            GST {taxSetting.data.standardRateBps / 100}% / {taxSetting.data.reducedRateBps / 100}% ·{' '}
            {taxSetting.data.pricesIncludeTax ? 'inclusive' : 'exclusive'}
          </div>
        ) : null}
      </div>

      {branches.isError ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{errorMessage(branches.error)}</span>
          <Button variant="outline" size="sm" onClick={() => void branches.refetch()}>
            <RefreshCw aria-hidden="true" />
            Retry
          </Button>
        </div>
      ) : null}

      {taxSetting.isError ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{errorMessage(taxSetting.error)}</span>
          <Button variant="outline" size="sm" onClick={() => void taxSetting.refetch()}>
            <RefreshCw aria-hidden="true" />
            Retry
          </Button>
        </div>
      ) : null}

      {!branches.isPending && activeBranches.length === 0 ? (
        <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          No active branch is available. Add or reactivate a branch before selling.
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 space-y-4">
          <div className="flex items-center gap-2 rounded-xl border border-border/80 bg-card p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setView('catalog')}
              className={cn(
                'flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                view === 'catalog'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-accent',
              )}
            >
              <ShoppingBag className="size-4" aria-hidden="true" />
              Catalog
            </button>
            <button
              type="button"
              onClick={() => setView('recent')}
              className={cn(
                'flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                view === 'recent'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-accent',
              )}
            >
              <History className="size-4" aria-hidden="true" />
              Recent sales
            </button>
          </div>

          {view === 'catalog' ? (
            <ProductCatalog
              products={products.data}
              loading={products.isFetching || branches.isPending}
              error={products.error}
              currency={organization?.currency ?? 'INR'}
              search={search}
              onSearchChange={(value) => {
                setSearch(value);
                setScanMessage(null);
              }}
              onScan={() => {
                void handleScan();
              }}
              scanning={scanning}
              scanMessage={scanMessage}
              onAdd={addProduct}
              disabled={disabled || !branch}
            />
          ) : (
            <RecentSales
              sales={recentSales.data}
              loading={recentSales.isPending}
              error={recentSales.error}
              onView={(sale) => setReceiptSale(sale)}
            />
          )}
        </div>

        <aside className="min-w-0 space-y-4 xl:sticky xl:top-20 xl:self-start">
          {taxSetting.data && organization ? (
            <CartPanel
              cart={draft.cart}
              calculated={calculated}
              calculationError={calculationError}
              taxSetting={taxSetting.data}
              currency={organization.currency}
              customerPicker={
                organization ? (
                  <CustomerPicker
                    organizationId={organization.id}
                    currency={organization.currency}
                    selected={selectedCustomer}
                    onSelect={(customer) => {
                      setSelectedCustomer(customer);
                      draft.setCustomerId(customer?.id ?? null);
                    }}
                    disabled={disabled}
                  />
                ) : null
              }
              notes={draft.notes}
              onNotesChange={draft.setNotes}
              onNudge={draft.nudgeQuantity}
              onQuantityChange={draft.setQuantity}
              onDiscountChange={draft.setDiscount}
              onRemove={draft.removeLine}
              onClear={draft.clearCart}
              disabled={disabled}
            />
          ) : (
            <div className="grid place-items-center rounded-2xl border border-border/80 bg-card px-5 py-10 text-center shadow-sm">
              <LoaderCircle
                className="size-5 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-medium">Preparing the register</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Loading branch and GST configuration…
              </p>
            </div>
          )}

          <PaymentPanel
            currency={organization?.currency ?? 'INR'}
            total={total}
            payments={draft.payments}
            summary={paymentSummary}
            storeCreditBalance={selectedCustomer?.creditBalance ?? '0.0000'}
            customerSelected={Boolean(selectedCustomer)}
            onAdd={draft.addPayment}
            onUpdate={draft.updatePayment}
            onRemove={draft.removePayment}
            onCheckout={handleCheckout}
            submitting={isSubmitting}
            checkoutError={checkoutError}
            disabled={disabled || !calculated}
          />

          {draft.cart.length > 0 ? (
            <p className="px-1 text-center text-[0.625rem] text-muted-foreground">
              The server re-prices every line with the saved GST configuration and locks stock at
              checkout.
            </p>
          ) : null}
        </aside>
      </div>

      {receiptSale ? (
        <ReceiptDialog
          sale={receiptSale}
          onClose={() => setReceiptSale(null)}
          onReturn={() => {
            const saleId = receiptSale.id;
            setReceiptSale(null);
            void navigate(`/returns?saleId=${saleId}`);
          }}
        />
      ) : null}

      {receiptSale ? (
        <div className="no-print fixed right-4 bottom-4 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground shadow-lg">
          Invoice {receiptSale.invoice?.invoiceNumber} ·{' '}
          <span className="font-medium text-foreground">
            {formatCurrency(receiptSale.total, receiptSale.currency)}
          </span>
        </div>
      ) : null}
    </div>
  );
}
