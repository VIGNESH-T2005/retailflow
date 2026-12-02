import type { CreatePurchaseOrderRequest, PurchaseOrder, Supplier } from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { useDeferredValue, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useProductSearch } from '@/features/pos/use-pos-queries';
import { createPurchaseOrder } from '@/features/purchasing/api';
import { getErrorMessage } from '@/lib/format';

interface OrderLine {
  key: string;
  productId: string;
  productName: string;
  quantity: string;
  unitCost: string;
}

function emptyLine(): OrderLine {
  return {
    key: crypto.randomUUID(),
    productId: '',
    productName: '',
    quantity: '1',
    unitCost: '',
  };
}

interface PurchaseOrderFormProps {
  organizationId: string;
  branchId: string;
  suppliers: Supplier[];
  onCreated: (order: PurchaseOrder) => void;
  onCancel: () => void;
}

export function PurchaseOrderForm({
  organizationId,
  branchId,
  suppliers,
  onCreated,
  onCancel,
}: PurchaseOrderFormProps) {
  const queryClient = useQueryClient();
  const [supplierId, setSupplierId] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [lines, setLines] = useState<OrderLine[]>([emptyLine()]);
  const [error, setError] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(productQuery);
  const products = useProductSearch(organizationId, branchId, deferredQuery);

  const createMutation = useMutation({
    mutationFn: (input: CreatePurchaseOrderRequest) => createPurchaseOrder(organizationId, input),
    onSuccess: (order) => {
      setSupplierId('');
      setExpectedDate('');
      setNotes('');
      setProductQuery('');
      setLines([emptyLine()]);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'list', organizationId] });
      onCreated(order);
    },
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  function updateLine(key: string, patch: Partial<OrderLine>): void {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function handleProductChange(line: OrderLine, productId: string): void {
    const product = products.data?.find((entry) => entry.id === productId);
    updateLine(line.key, {
      productId,
      productName: product?.name ?? line.productName,
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    if (!supplierId) {
      setError('Choose an active supplier.');
      return;
    }

    const items = lines
      .filter((line) => line.productId)
      .map((line) => ({
        productId: line.productId,
        quantity: line.quantity.trim(),
        ...(line.unitCost.trim() ? { unitCost: line.unitCost.trim() } : {}),
      }));

    if (items.length === 0) {
      setError('Add at least one product.');
      return;
    }

    if (items.some((item) => !item.quantity || Number(item.quantity) <= 0)) {
      setError('Every item needs a quantity greater than zero.');
      return;
    }

    if (new Set(items.map((item) => item.productId)).size !== items.length) {
      setError('Each product may appear only once. Increase its quantity instead.');
      return;
    }

    createMutation.mutate({
      branchId,
      supplierId,
      ...(expectedDate ? { expectedDate } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      items,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">New purchase order</CardTitle>
        <CardDescription>
          Costs default to the product cost price. Save as a draft, review it, then mark it ordered.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="purchase-supplier">Supplier</Label>
              <select
                id="purchase-supplier"
                className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
                value={supplierId}
                onChange={(event) => setSupplierId(event.target.value)}
                required
              >
                <option value="">Choose a supplier</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="purchase-expected">Expected date</Label>
              <Input
                id="purchase-expected"
                type="date"
                value={expectedDate}
                onChange={(event) => setExpectedDate(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="purchase-notes">Notes</Label>
            <Input
              id="purchase-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Delivery instructions or reference"
            />
          </div>

          <div className="space-y-3 rounded-xl border border-border/70 p-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium">Order items</p>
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
                    className="grid gap-2 rounded-lg border border-border/60 bg-muted/20 p-2 sm:grid-cols-[minmax(0,1fr)_7rem_8rem_2.5rem]"
                  >
                    <select
                      className="h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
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
                    <Input
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={line.quantity}
                      onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                      aria-label="Quantity"
                    />
                    <Input
                      type="number"
                      min="0"
                      step="0.0001"
                      value={line.unitCost}
                      onChange={(event) => updateLine(line.key, { unitCost: event.target.value })}
                      aria-label="Unit cost"
                      placeholder="Unit cost"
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

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLines((current) => [...current, emptyLine()])}
            >
              <Plus aria-hidden="true" />
              Add item
            </Button>
          </div>

          {error ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <ShoppingCart aria-hidden="true" />
              )}
              Save draft order
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
