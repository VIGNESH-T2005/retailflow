import type {
  Category,
  CreateProductRequest,
  Product,
  ProductStatus,
  ProductUnit,
  TaxCategory,
  UpdateProductRequest,
} from '@retailflow/contracts';
import { Archive, LoaderCircle, Package, Pencil, Plus, Search, Tags, X } from 'lucide-react';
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
import { TablePagination } from '@/components/ui/table-pagination';
import { useSession } from '@/features/auth/use-session';
import {
  hsnCodeLabel,
  priceMarginPercent,
  productStatusLabels,
  productStatusOptions,
  productUnitOptions,
  taxCategoryLabels,
  taxCategoryOptions,
  validateProductForm,
  type ProductFormErrors,
  type ProductFormField,
  type ProductFormValues,
} from '@/features/catalog/helpers';
import {
  useArchiveProduct,
  useCategories,
  useCreateCategory,
  useCreateProduct,
  useDeleteCategory,
  useProducts,
  useUpdateCategory,
  useUpdateProduct,
} from '@/features/catalog/use-catalog-queries';
import { formatCurrency, getErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

const pageSize = 20;

const selectClassName =
  'h-10 w-full rounded-xl border border-input bg-card px-3 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50';

function statusBadge(status: ProductStatus) {
  const variant = status === 'ACTIVE' ? 'success' : status === 'INACTIVE' ? 'warning' : 'muted';

  return <Badge variant={variant}>{productStatusLabels[status]}</Badge>;
}

interface ProductFormState extends ProductFormValues {
  taxCategory: TaxCategory;
  unit: ProductUnit;
  status: ProductStatus;
}

function initialProductForm(
  product: Product | undefined,
  categories: Category[],
): ProductFormState {
  if (!product) {
    return {
      name: '',
      sku: '',
      barcode: '',
      hsnCode: '',
      categoryId: categories[0]?.id ?? '',
      costPrice: '',
      sellingPrice: '',
      taxCategory: 'STANDARD',
      unit: 'EACH',
      status: 'ACTIVE',
      reorderPoint: '0',
    };
  }

  return {
    name: product.name,
    sku: product.sku,
    barcode: product.barcode ?? '',
    hsnCode: product.hsnCode ?? '',
    categoryId: product.category.id,
    costPrice: product.costPrice,
    sellingPrice: product.sellingPrice,
    taxCategory: product.taxCategory,
    unit: product.unit,
    status: product.status,
    reorderPoint: product.reorderPoint,
  };
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return message ? (
    <p id={id} className="text-xs leading-5 text-destructive">
      {message}
    </p>
  ) : null;
}

const productFormFields: ReadonlySet<string> = new Set([
  'name',
  'sku',
  'barcode',
  'hsnCode',
  'categoryId',
  'costPrice',
  'sellingPrice',
  'reorderPoint',
]);

function isProductFormField(key: string): key is ProductFormField {
  return productFormFields.has(key);
}

function ProductFormModal({
  organizationId,
  currency,
  categories,
  product,
  onClose,
}: {
  organizationId: string;
  currency: string;
  categories: Category[];
  product?: Product;
  onClose: () => void;
}) {
  const createMutation = useCreateProduct(organizationId);
  const updateMutation = useUpdateProduct(organizationId);
  const [form, setForm] = useState<ProductFormState>(() => initialProductForm(product, categories));
  const [fieldErrors, setFieldErrors] = useState<ProductFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = createMutation.isPending || updateMutation.isPending;
  const margin = priceMarginPercent(form.costPrice, form.sellingPrice);

  function update<K extends keyof ProductFormState>(key: K, value: ProductFormState[K]): void {
    setForm((current) => ({ ...current, [key]: value }));

    if (isProductFormField(key)) {
      setFieldErrors((current) => {
        if (!current[key]) {
          return current;
        }

        const next = { ...current };
        delete next[key];
        return next;
      });
    }

    setFormError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);

    const errors = validateProductForm(form);
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      setFormError('Check the highlighted fields before saving.');
      return;
    }

    const barcode = form.barcode.trim().toUpperCase();
    const hsnCode = form.hsnCode.trim();
    const base = {
      name: form.name.trim(),
      sku: form.sku.trim(),
      categoryId: form.categoryId,
      costPrice: form.costPrice.trim(),
      sellingPrice: form.sellingPrice.trim(),
      taxCategory: form.taxCategory,
      unit: form.unit,
      status: form.status,
      reorderPoint: form.reorderPoint.trim(),
    };

    if (product) {
      const input: UpdateProductRequest = {
        ...base,
        ...(barcode ? { barcode } : product.barcode ? { barcode: null } : {}),
        ...(hsnCode ? { hsnCode } : product.hsnCode ? { hsnCode: null } : {}),
      };

      updateMutation.mutate(
        { productId: product.id, input },
        {
          onSuccess: onClose,
          onError: (error) => setFormError(getErrorMessage(error)),
        },
      );
      return;
    }

    const input: CreateProductRequest = {
      ...base,
      ...(barcode ? { barcode } : {}),
      ...(hsnCode ? { hsnCode } : {}),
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
      title={product ? `Edit ${product.name}` : 'Add a product'}
      description={
        product
          ? 'Price and tax changes apply to future sales only. Historical invoices keep their snapshot.'
          : 'Products become available in the POS as soon as they are active and stocked.'
      }
      size="lg"
      closeDisabled={pending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="product-form" disabled={pending}>
            {pending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Plus aria-hidden="true" />
            )}
            {product ? 'Save changes' : 'Add product'}
          </Button>
        </div>
      }
    >
      <form id="product-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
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
            <Label htmlFor="product-name">Product name</Label>
            <Input
              id="product-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Butter Croissant"
              autoFocus
              aria-invalid={Boolean(fieldErrors.name)}
              {...(fieldErrors.name ? { 'aria-describedby': 'product-name-error' } : {})}
            />
            <FieldError id="product-name-error" message={fieldErrors.name} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-sku">SKU</Label>
            <Input
              id="product-sku"
              value={form.sku}
              onChange={(event) => update('sku', event.target.value.toUpperCase())}
              placeholder="CRS-001"
              autoCapitalize="characters"
              className="font-mono"
              aria-invalid={Boolean(fieldErrors.sku)}
              {...(fieldErrors.sku ? { 'aria-describedby': 'product-sku-error' } : {})}
            />
            <FieldError id="product-sku-error" message={fieldErrors.sku} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-barcode">Barcode (optional)</Label>
            <Input
              id="product-barcode"
              value={form.barcode}
              onChange={(event) => update('barcode', event.target.value.toUpperCase())}
              placeholder="8901234567890"
              className="font-mono"
              aria-invalid={Boolean(fieldErrors.barcode)}
              {...(fieldErrors.barcode ? { 'aria-describedby': 'product-barcode-error' } : {})}
            />
            <FieldError id="product-barcode-error" message={fieldErrors.barcode} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-hsn">HSN code (optional)</Label>
            <Input
              id="product-hsn"
              inputMode="numeric"
              value={form.hsnCode}
              onChange={(event) => update('hsnCode', event.target.value)}
              placeholder="090121"
              maxLength={8}
              className="font-mono"
              aria-invalid={Boolean(fieldErrors.hsnCode)}
              {...(fieldErrors.hsnCode ? { 'aria-describedby': 'product-hsn-error' } : {})}
            />
            <FieldError id="product-hsn-error" message={fieldErrors.hsnCode} />
            <p className="text-[0.6875rem] text-muted-foreground">
              4, 6, or 8 digits. Snapshotted on invoices and credit notes at sale time.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-category">Category</Label>
            <select
              id="product-category"
              className={selectClassName}
              value={form.categoryId}
              onChange={(event) => update('categoryId', event.target.value)}
              aria-invalid={Boolean(fieldErrors.categoryId)}
              {...(fieldErrors.categoryId ? { 'aria-describedby': 'product-category-error' } : {})}
            >
              <option value="">Select a category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <FieldError id="product-category-error" message={fieldErrors.categoryId} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-unit">Selling unit</Label>
            <select
              id="product-unit"
              className={selectClassName}
              value={form.unit}
              onChange={(event) => update('unit', event.target.value as ProductUnit)}
            >
              {productUnitOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-cost">Cost price ({currency})</Label>
            <Input
              id="product-cost"
              inputMode="decimal"
              value={form.costPrice}
              onChange={(event) => update('costPrice', event.target.value)}
              placeholder="24.00"
              aria-invalid={Boolean(fieldErrors.costPrice)}
              {...(fieldErrors.costPrice ? { 'aria-describedby': 'product-cost-error' } : {})}
            />
            <FieldError id="product-cost-error" message={fieldErrors.costPrice} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-price">Selling price ({currency})</Label>
            <Input
              id="product-price"
              inputMode="decimal"
              value={form.sellingPrice}
              onChange={(event) => update('sellingPrice', event.target.value)}
              placeholder="42.00"
              aria-invalid={Boolean(fieldErrors.sellingPrice)}
              {...(fieldErrors.sellingPrice ? { 'aria-describedby': 'product-price-error' } : {})}
            />
            <FieldError id="product-price-error" message={fieldErrors.sellingPrice} />
            <p className="text-[0.6875rem] text-muted-foreground">
              {margin === null
                ? 'Enter a cost to see the gross margin.'
                : `Gross margin ${margin}% over cost.`}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-tax">Tax category</Label>
            <select
              id="product-tax"
              className={selectClassName}
              value={form.taxCategory}
              onChange={(event) => update('taxCategory', event.target.value as TaxCategory)}
            >
              {taxCategoryOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <p className="text-[0.6875rem] text-muted-foreground">
              The tax rate comes from the organization GST settings.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-reorder">Reorder point</Label>
            <Input
              id="product-reorder"
              inputMode="decimal"
              value={form.reorderPoint}
              onChange={(event) => update('reorderPoint', event.target.value)}
              placeholder="6"
              aria-invalid={Boolean(fieldErrors.reorderPoint)}
              {...(fieldErrors.reorderPoint ? { 'aria-describedby': 'product-reorder-error' } : {})}
            />
            <FieldError id="product-reorder-error" message={fieldErrors.reorderPoint} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-status">Status</Label>
            <select
              id="product-status"
              className={selectClassName}
              value={form.status}
              onChange={(event) => update('status', event.target.value as ProductStatus)}
            >
              {productStatusOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <p className="text-[0.6875rem] text-muted-foreground">
              Only active products can be sold at the register.
            </p>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function CategoryManagerModal({
  organizationId,
  categories,
  onClose,
}: {
  organizationId: string;
  categories: Category[];
  onClose: () => void;
}) {
  const createMutation = useCreateCategory(organizationId);
  const updateMutation = useUpdateCategory(organizationId);
  const deleteMutation = useDeleteCategory(organizationId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const pending = createMutation.isPending || updateMutation.isPending;

  function resetForm(): void {
    setEditingId(null);
    setName('');
    setDescription('');
    setFormError(null);
  }

  function startEdit(category: Category): void {
    setEditingId(category.id);
    setName(category.name);
    setDescription(category.description ?? '');
    setFormError(null);
    setDeleteTargetId(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError('Category name must be at least 2 characters.');
      return;
    }

    const trimmedDescription = description.trim();

    if (editingId) {
      updateMutation.mutate(
        {
          categoryId: editingId,
          input: {
            name: trimmedName,
            description: trimmedDescription ? trimmedDescription : null,
          },
        },
        {
          onSuccess: resetForm,
          onError: (error) => setFormError(getErrorMessage(error)),
        },
      );
      return;
    }

    createMutation.mutate(
      {
        name: trimmedName,
        ...(trimmedDescription ? { description: trimmedDescription } : {}),
      },
      {
        onSuccess: resetForm,
        onError: (error) => setFormError(getErrorMessage(error)),
      },
    );
  }

  function handleDelete(categoryId: string): void {
    setDeleteError(null);
    deleteMutation.mutate(categoryId, {
      onSuccess: () => {
        setDeleteTargetId(null);
        if (editingId === categoryId) {
          resetForm();
        }
      },
      onError: (error) => setDeleteError(getErrorMessage(error)),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Product categories"
      description="Categories group products in the catalog and POS search. A category with products cannot be deleted."
      size="md"
      footer={
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <form
          className="space-y-3 rounded-xl border border-border bg-muted/25 p-3.5"
          onSubmit={handleSubmit}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
              {editingId ? 'Edit category' : 'Add a category'}
            </p>
            {editingId ? (
              <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
                <X aria-hidden="true" />
                Cancel edit
              </Button>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div className="space-y-1.5">
              <Label htmlFor="category-name">Name</Label>
              <Input
                id="category-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Bakery"
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category-description">Description (optional)</Label>
              <Input
                id="category-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Fresh breads, pastries, and cakes"
                maxLength={500}
              />
            </div>
          </div>
          {formError ? (
            <p role="alert" className="text-xs text-destructive">
              {formError}
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Plus aria-hidden="true" />
              )}
              {editingId ? 'Save category' : 'Add category'}
            </Button>
          </div>
        </form>

        {categories.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            No categories yet. Add one above before creating a product.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {categories.map((category) => (
              <li key={category.id} className="px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{category.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {category.description ?? 'No description'}
                    </p>
                  </div>
                  <Badge variant={category.productCount > 0 ? 'secondary' : 'muted'}>
                    {category.productCount} {category.productCount === 1 ? 'product' : 'products'}
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    onClick={() => startEdit(category)}
                    aria-label={`Edit ${category.name}`}
                  >
                    <Pencil aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-destructive hover:text-destructive"
                    onClick={() => {
                      setDeleteTargetId(category.id);
                      setDeleteError(null);
                    }}
                    disabled={category.productCount > 0 || deleteMutation.isPending}
                    aria-label={`Delete ${category.name}`}
                    title={
                      category.productCount > 0
                        ? 'Move or archive products before deleting this category.'
                        : `Delete ${category.name}`
                    }
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>

                {deleteTargetId === category.id ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2">
                    <p className="text-xs text-destructive">
                      Delete <span className="font-semibold">{category.name}</span>? This cannot be
                      undone.
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDeleteTargetId(null)}
                        disabled={deleteMutation.isPending}
                      >
                        Keep
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDelete(category.id)}
                        disabled={deleteMutation.isPending}
                      >
                        {deleteMutation.isPending ? (
                          <LoaderCircle className="animate-spin" aria-hidden="true" />
                        ) : null}
                        Delete
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {deleteError ? (
          <p role="alert" className="text-xs text-destructive">
            {deleteError}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function ArchiveProductModal({
  organizationId,
  product,
  onClose,
}: {
  organizationId: string;
  product: Product;
  onClose: () => void;
}) {
  const archiveMutation = useArchiveProduct(organizationId);
  const [error, setError] = useState<string | null>(null);

  function handleArchive(): void {
    setError(null);
    archiveMutation.mutate(product.id, {
      onSuccess: onClose,
      onError: (mutationError) => setError(getErrorMessage(mutationError)),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Archive ${product.name}?`}
      description="Archived products disappear from the POS and cannot be sold. Sales history, stock movements, and invoices are preserved."
      size="sm"
      closeDisabled={archiveMutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={archiveMutation.isPending}
          >
            Keep product
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleArchive}
            disabled={archiveMutation.isPending}
          >
            {archiveMutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Archive aria-hidden="true" />
            )}
            Archive product
          </Button>
        </div>
      }
    >
      <div className="rounded-xl border border-warning/25 bg-warning/10 px-3.5 py-3 text-xs leading-5 text-warning">
        You can restore this product by editing it and setting its status back to active.
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}

type ProductFormStateSlot = { mode: 'create' } | { mode: 'edit'; product: Product } | null;

export function CatalogPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const currency = organization?.currency ?? 'INR';
  const canRead = organization?.permissions.includes('product:read') ?? false;
  const canManage = organization?.permissions.includes('product:manage') ?? false;

  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query.trim());
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<ProductStatus | ''>('');
  const [productForm, setProductForm] = useState<ProductFormStateSlot>(null);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);

  const categoriesQuery = useCategories(canRead ? organizationId : undefined);
  const productsQuery = useProducts(canRead ? organizationId : undefined, {
    page,
    pageSize,
    ...(deferredQuery ? { q: deferredQuery } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(status ? { status } : {}),
  });

  const categories = categoriesQuery.data ?? [];
  const products = productsQuery.data?.items ?? [];
  const meta = productsQuery.data?.meta;
  const hasFilters = Boolean(query.trim() || categoryId || status);
  const activeOnPage = products.filter((product) => product.status === 'ACTIVE').length;
  const error = productsQuery.error ?? categoriesQuery.error;

  function clearFilters(): void {
    setQuery('');
    setCategoryId('');
    setStatus('');
    setPage(1);
  }

  if (!canRead) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Catalog"
          title="Product catalog"
          description="Manage products, pricing, and categories for every branch."
        />
        <EmptyState
          icon={Package}
          title="Catalog access required"
          description="Your role does not include the product:read permission."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Catalog"
        title="Products & categories"
        description="Keep prices, tax categories, HSN codes, barcodes, and reorder points current across the catalog."
        actions={
          canManage ? (
            <>
              <Button variant="outline" onClick={() => setCategoryManagerOpen(true)}>
                <Tags aria-hidden="true" />
                Manage categories
              </Button>
              <Button
                onClick={() => setProductForm({ mode: 'create' })}
                disabled={categories.length === 0}
                title={
                  categories.length === 0 ? 'Create a category before adding products.' : undefined
                }
              >
                <Plus aria-hidden="true" />
                Add product
              </Button>
            </>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="tone-sand rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            Matching products
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {productsQuery.isPending ? '—' : (meta?.total ?? 0)}
          </p>
        </div>
        <div className="tone-leaf rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            Categories
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {categoriesQuery.isPending ? '—' : categories.length}
          </p>
        </div>
        <div className="tone-clay rounded-2xl border border-border/70 px-4 py-3">
          <p className="text-[0.625rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
            Active on this page
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {productsQuery.isPending ? '—' : activeOnPage}
          </p>
        </div>
      </div>

      <Card className="py-4">
        <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <Label htmlFor="catalog-search">Search catalog</Label>
            <div className="relative mt-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="catalog-search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Search by name, SKU, or barcode"
                className="pl-10"
              />
            </div>
          </div>
          <div className="sm:w-52">
            <Label htmlFor="catalog-category">Category</Label>
            <select
              id="catalog-category"
              className={cn(selectClassName, 'mt-1.5')}
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                setPage(1);
              }}
              disabled={categoriesQuery.isPending}
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:w-40">
            <Label htmlFor="catalog-status">Status</Label>
            <select
              id="catalog-status"
              className={cn(selectClassName, 'mt-1.5')}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as ProductStatus | '');
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {productStatusOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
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

      {productsQuery.isPending ? (
        <Card>
          <CardContent className="space-y-2 py-2">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-11 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : products.length === 0 ? (
        <EmptyState
          icon={Package}
          title={hasFilters ? 'No products match these filters' : 'No products yet'}
          description={
            hasFilters
              ? 'Try a different search, category, or status.'
              : canManage
                ? categories.length === 0
                  ? 'Create a category first, then add your first product.'
                  : 'Add your first product to make it available at the POS.'
                : 'Ask an owner, administrator, or manager to add products.'
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : canManage ? (
              <Button
                onClick={() =>
                  categories.length === 0
                    ? setCategoryManagerOpen(true)
                    : setProductForm({ mode: 'create' })
                }
              >
                <Plus aria-hidden="true" />
                {categories.length === 0 ? 'Add a category' : 'Add product'}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div
            className="overflow-x-auto"
            role="region"
            aria-label="Product catalog table"
            tabIndex={0}
          >
            <table className="w-full min-w-[62rem] text-sm">
              <caption className="sr-only">
                Products with category, price, tax category, HSN code, unit, reorder point, and
                status
              </caption>
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Product
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Category
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    Selling price
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Tax
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    HSN
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Unit
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    Reorder
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-bold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-bold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {products.map((product) => (
                  <tr key={product.id} className="transition-colors hover:bg-secondary/35">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{product.name}</p>
                      <p className="font-mono text-[0.6875rem] text-muted-foreground">
                        {product.sku}
                        {product.barcode ? ` · ${product.barcode}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">{product.category.name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className="font-semibold">
                        {formatCurrency(product.sellingPrice, currency)}
                      </span>
                      <span className="block text-[0.6875rem] text-muted-foreground">
                        cost {formatCurrency(product.costPrice, currency)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary">{taxCategoryLabels[product.taxCategory]}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'text-xs',
                          product.hsnCode
                            ? 'font-mono font-medium'
                            : 'text-muted-foreground italic',
                        )}
                      >
                        {hsnCodeLabel(product.hsnCode)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {productUnitOptions.find(([value]) => value === product.unit)?.[1] ??
                        product.unit}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{product.reorderPoint}</td>
                    <td className="px-4 py-3">{statusBadge(product.status)}</td>
                    <td className="px-4 py-3">
                      {canManage ? (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            onClick={() => setProductForm({ mode: 'edit', product })}
                            aria-label={`Edit ${product.name}`}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          {product.status !== 'ARCHIVED' ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-8 text-destructive hover:text-destructive"
                              onClick={() => setArchiveTarget(product)}
                              aria-label={`Archive ${product.name}`}
                            >
                              <Archive aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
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
              isFetching={productsQuery.isFetching}
              itemLabel="products"
            />
          ) : null}
        </Card>
      )}

      {productForm ? (
        <ProductFormModal
          key={productForm.mode === 'edit' ? productForm.product.id : 'new-product'}
          organizationId={organizationId ?? ''}
          currency={currency}
          categories={categories}
          {...(productForm.mode === 'edit' ? { product: productForm.product } : {})}
          onClose={() => setProductForm(null)}
        />
      ) : null}

      {categoryManagerOpen ? (
        <CategoryManagerModal
          organizationId={organizationId ?? ''}
          categories={categories}
          onClose={() => setCategoryManagerOpen(false)}
        />
      ) : null}

      {archiveTarget ? (
        <ArchiveProductModal
          organizationId={organizationId ?? ''}
          product={archiveTarget}
          onClose={() => setArchiveTarget(null)}
        />
      ) : null}
    </div>
  );
}
