import type { PosProduct } from '@retailflow/contracts';
import {
  LoaderCircle,
  PackageSearch,
  Plus,
  ScanBarcode,
  Search,
  TriangleAlert,
} from 'lucide-react';
import { type FormEvent, useDeferredValue, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

interface ProductCatalogProps {
  products: PosProduct[] | undefined;
  loading: boolean;
  error: Error | null;
  currency: string;
  search: string;
  onSearchChange: (value: string) => void;
  onScan: () => void;
  scanning: boolean;
  scanMessage: string | null;
  onAdd: (product: PosProduct) => void;
  disabled?: boolean;
}

const taxCategoryLabel: Record<PosProduct['taxCategory'], string> = {
  STANDARD: 'GST 18%',
  REDUCED: 'GST 5%',
  ZERO: 'Zero GST',
  EXEMPT: 'Exempt',
};

function displayQuantity(value: string): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(value));
}

export function ProductCatalog({
  products,
  loading,
  error,
  currency,
  search,
  onSearchChange,
  onScan,
  scanning,
  scanMessage,
  onAdd,
  disabled = false,
}: ProductCatalogProps) {
  const deferredSearch = useDeferredValue(search);
  const [focusedProduct, setFocusedProduct] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onScan();
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Find a product</h2>
          <p className="text-xs text-muted-foreground">
            Scan a barcode or type a name / SKU, then press Enter.
          </p>
        </div>
        <Badge variant="outline" className="w-fit">
          <ScanBarcode aria-hidden="true" />
          Barcode-first
        </Badge>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Scan barcode or search products…"
            className="h-11 pl-9 text-sm"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            aria-label="Product search or barcode"
          />
        </div>
        <Button type="submit" className="h-11 px-4" disabled={scanning || disabled}>
          {scanning ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <ScanBarcode aria-hidden="true" />
          )}
          Scan
        </Button>
      </form>

      {scanMessage ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs leading-5 text-warning">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{scanMessage}</span>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error.message}
        </div>
      ) : null}

      {loading && !products ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="h-32 animate-pulse rounded-xl border border-border/60 bg-muted/40"
            />
          ))}
        </div>
      ) : null}

      {!loading && products?.length === 0 ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-border/80 px-4 py-10 text-center">
          <PackageSearch className="size-7 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium">No products found</p>
          <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
            {deferredSearch.trim()
              ? 'Try another name, SKU, or scan the barcode again.'
              : 'Add active products with stock at this branch to start selling.'}
          </p>
        </div>
      ) : null}

      {products && products.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const outOfStock = Number(product.availableQuantity) <= 0;
            const isFocused = focusedProduct === product.id;

            return (
              <button
                key={product.id}
                type="button"
                onClick={() => {
                  setFocusedProduct(product.id);
                  onAdd(product);
                }}
                disabled={disabled || outOfStock}
                className={cn(
                  'group relative flex h-full flex-col gap-3 rounded-xl border border-border/80 bg-background p-3 text-left transition-all',
                  'hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none',
                  'disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:translate-y-0 disabled:hover:shadow-none',
                  isFocused ? 'border-primary/45 bg-primary/5' : '',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{product.name}</p>
                    <p className="mt-0.5 truncate font-mono text-[0.6875rem] text-muted-foreground">
                      {product.sku}
                      {product.barcode ? ` · ${product.barcode}` : ''}
                    </p>
                  </div>
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground transition-colors group-hover:border-primary/30 group-hover:bg-primary group-hover:text-primary-foreground">
                    <Plus className="size-3.5" aria-hidden="true" />
                  </span>
                </div>

                <div className="mt-auto flex items-end justify-between gap-2">
                  <div>
                    <p className="text-base font-semibold tracking-tight">
                      {formatCurrency(product.sellingPrice, currency)}
                    </p>
                    <p className="text-[0.6875rem] text-muted-foreground">per {product.unit}</p>
                  </div>
                  <div className="space-y-1 text-right">
                    <Badge
                      variant={outOfStock ? 'destructive' : 'muted'}
                      className="text-[0.625rem]"
                    >
                      {outOfStock
                        ? 'Out of stock'
                        : `${displayQuantity(product.availableQuantity)} available`}
                    </Badge>
                    <p className="text-[0.625rem] text-muted-foreground">
                      {taxCategoryLabel[product.taxCategory]}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
