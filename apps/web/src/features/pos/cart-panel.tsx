import type { CalculatedSale, TaxSetting } from '@retailflow/contracts';
import { formatMoney, formatQuantity } from '@retailflow/contracts';
import { Minus, Plus, ScanBarcode, ShoppingCart, Trash2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency, formatTaxRate } from '@/lib/format';
import type { CartLine } from './use-checkout-draft';

const quantityInputPattern = /^\d{0,9}(?:\.\d{0,3})?$/;
const moneyInputPattern = /^\d{0,10}(?:\.\d{0,4})?$/;

interface CartPanelProps {
  cart: CartLine[];
  calculated: CalculatedSale | null;
  calculationError: string | null;
  taxSetting: TaxSetting;
  currency: string;
  customerPicker: ReactNode;
  notes: string;
  onNotesChange: (notes: string) => void;
  onNudge: (productId: string, delta: number) => void;
  onQuantityChange: (productId: string, quantity: string) => void;
  onDiscountChange: (productId: string, discount: string) => void;
  onRemove: (productId: string) => void;
  onClear: () => void;
  disabled?: boolean;
}

export function CartPanel({
  cart,
  calculated,
  calculationError,
  taxSetting,
  currency,
  customerPicker,
  notes,
  onNotesChange,
  onNudge,
  onQuantityChange,
  onDiscountChange,
  onRemove,
  onClear,
  disabled = false,
}: CartPanelProps) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShoppingCart className="size-4 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold tracking-tight">Current sale</h2>
          <Badge variant="muted">{cart.length}</Badge>
        </div>
        {cart.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-muted-foreground"
            onClick={onClear}
            disabled={disabled}
          >
            <X aria-hidden="true" />
            Clear
          </Button>
        ) : null}
      </div>

      {cart.length === 0 ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-border/80 px-4 py-8 text-center">
          <ScanBarcode className="size-7 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium">Cart is empty</p>
          <p className="mt-1 max-w-[15rem] text-xs leading-5 text-muted-foreground">
            Scan a barcode or choose a product to start a sale.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border/70">
          {cart.map((line, index) => {
            const calculatedLine = calculated?.lines[index];
            const lineError =
              calculationError && line.quantity.trim() === '' ? 'Enter a quantity.' : null;
            const maxQuantity = line.product.availableQuantity;

            return (
              <li key={line.product.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{line.product.name}</p>
                    <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                      {formatCurrency(line.product.sellingPrice, currency)} / {line.product.unit}
                      {' · '}
                      {formatTaxRate(calculatedLine?.taxRateBps ?? 0)} GST
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => onRemove(line.product.id)}
                    aria-label={`Remove ${line.product.name}`}
                    disabled={disabled}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-lg border border-input bg-background">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 rounded-r-none"
                      onClick={() => onNudge(line.product.id, -1)}
                      aria-label={`Decrease ${line.product.name} quantity`}
                      disabled={disabled}
                    >
                      <Minus aria-hidden="true" />
                    </Button>
                    <Input
                      value={line.quantity}
                      onChange={(event) => {
                        if (quantityInputPattern.test(event.target.value)) {
                          onQuantityChange(line.product.id, event.target.value);
                        }
                      }}
                      onBlur={() => {
                        try {
                          onQuantityChange(
                            line.product.id,
                            formatQuantity(line.quantity.trim() || '1'),
                          );
                        } catch {
                          onQuantityChange(line.product.id, '1.000');
                        }
                      }}
                      inputMode="decimal"
                      className="h-8 w-16 rounded-none border-x border-y-0 border-input text-center text-xs shadow-none focus-visible:ring-0"
                      aria-label={`${line.product.name} quantity`}
                      disabled={disabled}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 rounded-l-none"
                      onClick={() => onNudge(line.product.id, 1)}
                      aria-label={`Increase ${line.product.name} quantity`}
                      disabled={disabled}
                    >
                      <Plus aria-hidden="true" />
                    </Button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[0.6875rem] text-muted-foreground">Discount</span>
                    <Input
                      value={line.discount}
                      onChange={(event) => {
                        if (moneyInputPattern.test(event.target.value)) {
                          onDiscountChange(line.product.id, event.target.value);
                        }
                      }}
                      onBlur={() => {
                        try {
                          onDiscountChange(line.product.id, formatMoney(line.discount || '0'));
                        } catch {
                          onDiscountChange(line.product.id, formatMoney(0));
                        }
                      }}
                      inputMode="decimal"
                      className="h-8 w-20 text-right text-xs"
                      aria-label={`${line.product.name} discount`}
                      disabled={disabled}
                    />
                  </div>

                  <div className="ml-auto text-right">
                    <p className="text-sm font-semibold">
                      {calculatedLine ? formatCurrency(calculatedLine.lineTotal, currency) : '—'}
                    </p>
                    {calculatedLine && Number(calculatedLine.discountAmount) > 0 ? (
                      <p className="text-[0.6875rem] text-muted-foreground line-through">
                        {formatCurrency(calculatedLine.grossAmount, currency)}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[0.6875rem] text-muted-foreground">
                  <span>
                    Max{' '}
                    {new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(
                      Number(maxQuantity),
                    )}{' '}
                    {line.product.unit}
                  </span>
                  {lineError ? <span className="text-destructive">{lineError}</span> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {calculationError && cart.length > 0 ? (
        <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive">
          {calculationError}
        </p>
      ) : null}

      {customerPicker}

      <div className="space-y-1.5">
        <label htmlFor="sale-notes" className="text-xs font-medium text-muted-foreground">
          Sale notes
        </label>
        <Input
          id="sale-notes"
          value={notes}
          onChange={(event) => onNotesChange(event.target.value)}
          placeholder="Optional note for the invoice"
          maxLength={500}
          className="h-8 text-xs"
          disabled={disabled}
        />
      </div>

      <div className="space-y-2 rounded-xl border border-border/70 bg-muted/30 p-3 text-sm">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>Subtotal (net)</span>
          <span className="font-mono">{formatCurrency(calculated?.subtotal ?? '0', currency)}</span>
        </div>
        {calculated && Number(calculated.discountTotal) > 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Discounts</span>
            <span className="font-mono text-destructive">
              −{formatCurrency(calculated.discountTotal, currency)}
            </span>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>GST {taxSetting.pricesIncludeTax ? '(included)' : ''}</span>
          <span className="font-mono">{formatCurrency(calculated?.taxTotal ?? '0', currency)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2">
          <span className="font-semibold">Total</span>
          <span className="text-lg font-semibold tracking-tight">
            {formatCurrency(calculated?.total ?? '0', currency)}
          </span>
        </div>
      </div>
    </div>
  );
}
