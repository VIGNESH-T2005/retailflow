import type {
  InventoryLevel,
  PaymentMethod,
  PurchaseOrderStatus,
  PurchaseOrderSummary,
  Sale,
} from '@retailflow/contracts';
import Decimal from 'decimal.js';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  IndianRupee,
  PackageOpen,
  ReceiptText,
  ScanBarcode,
  ShoppingBag,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Truck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Mandala } from '@/components/ui/mandala';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/use-session';
import { useDashboardSales, useLowStock } from '@/features/dashboard/use-dashboard-queries';
import {
  calendarDays,
  dateKeyInTimeZone,
  saleItemCount,
  sumSales,
} from '@/features/dashboard/helpers';
import { useTaxSetting } from '@/features/pos/use-pos-queries';
import { usePurchaseOrders } from '@/features/purchasing/use-purchasing-queries';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatQuantity,
  formatTime,
  formatUnit,
  getErrorMessage,
} from '@/lib/format';
import { cn } from '@/lib/utils';

const paymentLabels: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  STORE_CREDIT: 'Store credit',
};

const paymentAccents: Record<PaymentMethod, string> = {
  CASH: 'var(--primary)',
  UPI: 'var(--success)',
  CARD: 'var(--gold)',
  STORE_CREDIT: 'var(--accent-foreground)',
};

const purchaseStatusMeta: Record<
  PurchaseOrderStatus,
  { label: string; variant: 'muted' | 'warning' | 'success' | 'outline' }
> = {
  DRAFT: { label: 'Draft', variant: 'muted' },
  ORDERED: { label: 'Ordered', variant: 'warning' },
  PARTIALLY_RECEIVED: { label: 'Part received', variant: 'success' },
  RECEIVED: { label: 'Received', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'outline' },
};

const metricToneStyles = {
  saffron: { surface: 'tone-saffron', icon: 'bg-gold/15 text-warning' },
  leaf: { surface: 'tone-leaf', icon: 'bg-success/10 text-success' },
  clay: { surface: 'tone-clay', icon: 'bg-primary/10 text-primary' },
  sand: { surface: 'tone-sand', icon: 'bg-foreground/5 text-foreground/70' },
} as const;

type MetricTone = keyof typeof metricToneStyles;

function initialsFrom(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function CardMotif({
  tone = 'primary',
  className,
}: {
  tone?: 'primary' | 'gold' | 'success' | 'warning';
  className?: string;
}) {
  const toneClass = {
    primary: 'text-primary',
    gold: 'text-gold',
    success: 'text-success',
    warning: 'text-warning',
  }[tone];

  return (
    <Mandala
      className={cn(
        'pointer-events-none absolute -top-16 -right-14 -z-10 size-52 opacity-[0.045] dark:opacity-[0.07]',
        toneClass,
        className,
      )}
    />
  );
}

function TodayPanel({
  revenue,
  delta,
  averageBill,
  topPaymentLabel,
  topPaymentShare,
  billCount,
  canSell,
  isLoading,
}: {
  revenue: string;
  delta: Decimal | null;
  averageBill: string;
  topPaymentLabel: string;
  topPaymentShare: number;
  billCount: number;
  canSell: boolean;
  isLoading: boolean;
}) {
  return (
    <section className="relative flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-[#245a43] bg-[#0f3d2e] p-5 text-[#fff9f0] shadow-[0_18px_40px_-22px_rgba(15,61,46,0.65)] sm:p-6">
      <Mandala className="pointer-events-none absolute -top-24 -right-20 size-72 text-[#f4b740] opacity-[0.18]" />
      <div className="relative flex items-start justify-between gap-3">
        <p className="inline-flex items-center gap-2 text-[0.6875rem] font-bold tracking-[0.16em] text-[#f4b740] uppercase">
          <IndianRupee className="size-3.5" aria-hidden="true" />
          Today’s takings
        </p>
        <span className="rounded-full border border-[#fff9f0]/20 bg-[#fff9f0]/10 px-2.5 py-1 text-[0.625rem] font-semibold text-[#fff9f0]/80">
          Live today
        </span>
      </div>

      <p className="relative mt-4 font-display text-[3rem] leading-none tracking-tight tabular-nums sm:text-[3.4rem]">
        {isLoading ? '—' : revenue}
      </p>

      <div className="relative mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
        {isLoading ? (
          <span className="text-[#fff9f0]/55">Loading today’s sales…</span>
        ) : delta === null ? (
          <span className="text-[#fff9f0]/60">No previous day to compare</span>
        ) : (
          <>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold',
                delta.greaterThanOrEqualTo(0)
                  ? 'bg-[#2dd4bf]/15 text-[#8ff0dd]'
                  : 'bg-[#fca5a5]/15 text-[#fecaca]',
              )}
            >
              {delta.greaterThanOrEqualTo(0) ? (
                <ArrowUpRight className="size-3" aria-hidden="true" />
              ) : (
                <ArrowDownRight className="size-3" aria-hidden="true" />
              )}
              {Math.abs(delta.toNumber()).toFixed(1)}%
            </span>
            <span className="text-[#fff9f0]/55">against yesterday</span>
          </>
        )}
      </div>

      <div className="relative mt-6 grid grid-cols-2 gap-4 border-t border-[#f4b740]/25 pt-4">
        <div>
          <p className="text-[0.625rem] font-medium tracking-[0.08em] text-[#fff9f0]/50 uppercase">
            Average bill
          </p>
          <p className="mt-1 text-sm font-semibold tabular-nums">{averageBill}</p>
        </div>
        <div>
          <p className="text-[0.625rem] font-medium tracking-[0.08em] text-[#fff9f0]/50 uppercase">
            Top payment
          </p>
          <p className="mt-1 text-sm font-semibold">
            {billCount === 0
              ? 'No payments yet'
              : `${topPaymentLabel} · ${topPaymentShare.toFixed(0)}%`}
          </p>
        </div>
      </div>

      <div className="relative mt-auto flex items-center justify-between gap-3 pt-6">
        <span className="inline-flex items-center gap-2 text-[0.6875rem] text-[#fff9f0]/70">
          <span className="size-1.5 rounded-full bg-[#f4b740]" aria-hidden="true" />
          {billCount === 0
            ? 'No bills settled today'
            : `${billCount} ${billCount === 1 ? 'bill' : 'bills'} settled today`}
        </span>
        {canSell ? (
          <Link
            to="/pos"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#f4b740] px-3.5 py-2 text-xs font-bold text-[#0f3d2e] transition-colors hover:bg-[#f8ca63]"
          >
            Open register
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function QuickMetric({
  label,
  value,
  icon: Icon,
  tone,
  hint,
  footer,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tone: MetricTone;
  hint: string;
  footer: ReactNode;
}) {
  return (
    <div
      className={cn(
        'relative flex h-full flex-col overflow-hidden rounded-2xl border border-border p-4 shadow-[var(--elevation-soft)]',
        metricToneStyles[tone].surface,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[0.625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
          {label}
        </p>
        <span
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-lg',
            metricToneStyles[tone].icon,
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-2.5 font-display text-[1.8rem] leading-none tracking-tight tabular-nums">
        {value}
      </p>
      <p className="mt-1 text-[0.6875rem] leading-5 text-muted-foreground">{hint}</p>
      <div className="mt-auto border-t border-foreground/10 pt-2.5 text-[0.6875rem]">{footer}</div>
    </div>
  );
}

function WeeklyBars({
  points,
  currency,
}: {
  points: Array<{ key: string; label: string; value: number }>;
  currency: string;
}) {
  const maxValue = Math.max(1, ...points.map((point) => point.value));
  const label = `Daily revenue for the last seven days: ${points
    .map((point) => `${point.label} ${formatCurrency(point.value, currency)}`)
    .join(', ')}`;

  return (
    <div role="img" aria-label={label}>
      <div className="flex gap-2 sm:gap-3">
        <div className="flex h-52 w-11 shrink-0 flex-col justify-between text-right text-[0.5625rem] font-medium text-muted-foreground sm:text-[0.625rem]">
          <span>{formatCompactCurrency(maxValue, currency)}</span>
          <span>{formatCompactCurrency(maxValue / 2, currency)}</span>
          <span>{formatCompactCurrency(0, currency)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-52">
            <div
              className="absolute inset-x-0 top-0 border-t border-dashed border-border/70"
              aria-hidden="true"
            />
            <div
              className="absolute inset-x-0 top-1/2 border-t border-dashed border-border/70"
              aria-hidden="true"
            />
            <div
              className="absolute inset-x-0 bottom-0 border-t border-border"
              aria-hidden="true"
            />
            <div className="absolute inset-0 flex items-end gap-1.5 sm:gap-3">
              {points.map((point, index) => {
                const isToday = index === points.length - 1;
                const barHeight = point.value > 0 ? Math.max((point.value / maxValue) * 100, 7) : 0;

                return (
                  <div
                    key={point.key}
                    className="group flex h-full flex-1 items-end justify-center"
                  >
                    {point.value > 0 ? (
                      <div
                        title={`${point.label}: ${formatCurrency(point.value, currency)}`}
                        style={{ height: `${barHeight}%` }}
                        className={cn(
                          'w-full max-w-10 rounded-t-lg transition-[height,filter] duration-500 group-hover:brightness-105',
                          isToday
                            ? 'bg-[linear-gradient(180deg,#f4b740_0%,#ea580c_52%,#c2410c_100%)] shadow-[0_10px_18px_-10px_rgba(194,65,12,0.65)]'
                            : 'bg-[linear-gradient(180deg,#2f7a5a_0%,#0f3d2e_100%)] dark:bg-[linear-gradient(180deg,#2dd4bf_0%,#0f766e_100%)]',
                        )}
                      />
                    ) : (
                      <span className="mb-0 h-0.5 w-4 rounded-full bg-border" aria-hidden="true" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1.5">
            {points.map((point, index) => {
              const isToday = index === points.length - 1;

              return (
                <div key={point.key} className="text-center">
                  <p
                    className={cn(
                      'text-[0.625rem] font-semibold',
                      isToday ? 'text-primary' : 'text-muted-foreground',
                    )}
                  >
                    {point.label}
                  </p>
                  <p className="mt-0.5 text-[0.5625rem] text-muted-foreground tabular-nums">
                    {point.value > 0 ? formatCompactCurrency(point.value, currency) : '·'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function PaymentRing({
  entries,
  total,
  currency,
  billCount,
}: {
  entries: Array<{ method: PaymentMethod; amount: Decimal }>;
  total: Decimal;
  currency: string;
  billCount: number;
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const hasPayments = total.greaterThan(0);
  const topEntry = entries.reduce(
    (best, entry) => (entry.amount.greaterThan(best.amount) ? entry : best),
    { method: 'CASH', amount: new Decimal(0) },
  );
  const topShare = hasPayments ? topEntry.amount.dividedBy(total).times(100).toNumber() : 0;
  const digitalShare = hasPayments
    ? entries
        .filter((entry) => entry.method !== 'CASH')
        .reduce((sum, entry) => sum.plus(entry.amount), new Decimal(0))
        .dividedBy(total)
        .times(100)
        .toNumber()
    : 0;
  const activeEntries = entries.filter((entry) => entry.amount.greaterThan(0));
  const segments = activeEntries.map((entry, index) => {
    const amountBefore = activeEntries
      .slice(0, index)
      .reduce((sum, previous) => sum.plus(previous.amount), new Decimal(0));
    const segmentLength = entry.amount.dividedBy(total).times(circumference).toNumber();
    const startOffset = amountBefore.dividedBy(total).times(circumference).toNumber();

    return { entry, segmentLength, startOffset };
  });

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-5 sm:flex-row">
        <div className="relative size-40 shrink-0">
          <svg viewBox="0 0 160 160" className="size-full -rotate-90" aria-hidden="true">
            <circle cx="80" cy="80" r={radius} fill="none" stroke="var(--muted)" strokeWidth="14" />
            {segments.map(({ entry, segmentLength, startOffset }) => (
              <circle
                key={entry.method}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={paymentAccents[entry.method]}
                strokeWidth="14"
                strokeDasharray={`${Math.max(segmentLength - 4, 1)} ${circumference}`}
                strokeDashoffset={-startOffset}
                strokeLinecap="round"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-[0.5625rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
              Collected
            </p>
            <p className="mt-0.5 font-display text-[1.25rem] leading-none tabular-nums">
              {formatCompactCurrency(total.toNumber(), currency)}
            </p>
            <p className="mt-1 text-[0.5625rem] text-muted-foreground">
              {billCount} {billCount === 1 ? 'bill' : 'bills'}
            </p>
          </div>
        </div>

        <div className="w-full flex-1 space-y-3">
          {entries.map((entry) => {
            const share = total.isZero() ? 0 : entry.amount.dividedBy(total).times(100).toNumber();

            return (
              <div key={entry.method} className="flex items-center gap-2.5 text-sm">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: paymentAccents[entry.method] }}
                />
                <span className="font-medium">{paymentLabels[entry.method]}</span>
                <span className="ml-auto text-right tabular-nums">
                  {formatCurrency(entry.amount.toFixed(2), currency)}
                </span>
                <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">
                  {share.toFixed(0)}%
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-gold/25 bg-gold/5 px-3.5 py-3">
        <p className="flex items-center gap-1.5 text-xs font-semibold">
          {hasPayments ? (
            <TrendingUp className="size-3.5 text-success" aria-hidden="true" />
          ) : (
            <Wallet className="size-3.5 text-muted-foreground" aria-hidden="true" />
          )}
          {hasPayments ? `${paymentLabels[topEntry.method]} leads today` : 'No collections yet'}
        </p>
        <p className="mt-1 text-[0.6875rem] leading-5 text-muted-foreground">
          {hasPayments
            ? `${topShare.toFixed(0)}% of today’s collections came through ${paymentLabels[topEntry.method]}.`
            : 'Complete a sale to see the cash, UPI, and card split.'}
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between text-[0.625rem] font-medium tracking-[0.08em] text-muted-foreground uppercase">
        <span>Digital share</span>
        <span className="font-semibold text-foreground tabular-nums">
          {digitalShare.toFixed(0)}%
        </span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <span
          className="block h-full rounded-full bg-success transition-[width] duration-500"
          style={{ width: `${Math.min(digitalShare, 100)}%` }}
        />
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-xs">
        <span className="text-muted-foreground">Total collected today</span>
        <span className="font-semibold tabular-nums">
          {formatCurrency(total.toFixed(2), currency)}
        </span>
      </div>
    </div>
  );
}

function LowStockTable({ items }: { items: InventoryLevel[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={PackageOpen}
        title="Stock levels look healthy"
        description="No products are at or below their reorder point in this branch set."
        className="border-0 bg-transparent py-6"
      />
    );
  }

  return (
    <>
      <div className="space-y-2 sm:hidden">
        {items.map((item) => (
          <div key={item.id} className="rounded-xl border border-border bg-card/70 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-[0.6875rem] font-bold text-secondary-foreground">
                  {initialsFrom(item.product.name).slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.product.name}</p>
                  <p className="mt-0.5 font-mono text-[0.625rem] text-muted-foreground">
                    {item.product.sku}
                  </p>
                </div>
              </div>
              <Badge variant="warning" className="shrink-0">
                {formatQuantity(item.quantity)} {formatUnit(item.product.unit)}
              </Badge>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2 text-[0.6875rem] text-muted-foreground">
              <span>{item.branch.name}</span>
              <span>
                Reorder at {formatQuantity(item.reorderPoint)} {formatUnit(item.product.unit)}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-y border-border/70 bg-muted/35 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
              <th className="px-3 py-2.5 font-bold">Product</th>
              <th className="px-3 py-2.5 font-bold">Branch</th>
              <th className="px-3 py-2.5 text-right font-bold">On hand</th>
              <th className="px-3 py-2.5 text-right font-bold">Reorder at</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {items.map((item) => (
              <tr key={item.id} className="transition-colors hover:bg-secondary/35">
                <td className="py-3 pr-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-[0.6875rem] font-bold text-secondary-foreground">
                      {initialsFrom(item.product.name).slice(0, 1)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.product.name}</p>
                      <p className="mt-0.5 font-mono text-[0.625rem] text-muted-foreground">
                        {item.product.sku}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="py-3 pr-3 text-xs text-muted-foreground">{item.branch.name}</td>
                <td className="py-3 pr-3 text-right">
                  <Badge variant="warning">
                    {formatQuantity(item.quantity)} {formatUnit(item.product.unit)}
                  </Badge>
                </td>
                <td className="py-3 text-right text-xs text-muted-foreground tabular-nums">
                  {formatQuantity(item.reorderPoint)} {formatUnit(item.product.unit)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function SalePaymentMethods({ sale, className }: { sale: Sale; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-x-3 gap-y-1', className)}>
      {[...new Set(sale.payments.map((payment) => payment.method))].map((method) => (
        <span
          key={method}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full"
            style={{ backgroundColor: paymentAccents[method] }}
          />
          {paymentLabels[method]}
        </span>
      ))}
    </div>
  );
}

function PurchaseOrderList({ orders }: { orders: PurchaseOrderSummary[] }) {
  if (orders.length === 0) {
    return (
      <EmptyState
        icon={ShoppingCart}
        title="No open purchase orders"
        description="Create a purchase order to replenish low-stock products."
        action={
          <Button variant="outline" size="sm" asChild>
            <Link to="/purchases">
              Open purchasing
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        }
        className="border-0 bg-transparent py-6"
      />
    );
  }

  return (
    <div className="divide-y divide-border/70">
      {orders.slice(0, 4).map((order) => {
        const status = purchaseStatusMeta[order.status];

        return (
          <Link
            key={order.id}
            to="/purchases"
            className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-3.5 transition-colors hover:bg-secondary/35"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-primary">
              <ShoppingCart className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold">{order.orderNumber}</span>
                <Badge variant={status.variant}>{status.label}</Badge>
              </div>
              <p className="mt-1 truncate text-xs text-muted-foreground">{order.supplier.name}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-sm font-semibold tabular-nums">
                {formatCurrency(order.total, order.currency)}
              </p>
              <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                {order.expectedDate ? formatDate(order.expectedDate) : 'No expected date'}
              </p>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export function OverviewPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const organizationId = organization?.id;
  const permissions = organization?.permissions ?? [];
  const canSell = permissions.includes('sale:create');
  const canReadInventory = permissions.includes('product:read');
  const canReadPurchases = permissions.includes('purchase:read');
  const canManagePurchases = permissions.includes('purchase:manage');
  const canManageSuppliers = permissions.includes('supplier:manage');
  const timeZone = organization?.timezone ?? 'Asia/Kolkata';
  const currency = organization?.currency ?? 'INR';

  const sales = useDashboardSales(organizationId, canSell);
  const lowStock = useLowStock(organizationId, canReadInventory);
  const purchaseOrders = usePurchaseOrders(canReadPurchases ? organizationId : undefined);
  const taxSetting = useTaxSetting(organizationId);

  const dashboard = useMemo(() => {
    const days = calendarDays(7, timeZone);
    const todayKey = days.at(-1)?.key ?? dateKeyInTimeZone(new Date(), timeZone);
    const yesterdayKey = days.at(-2)?.key ?? todayKey;
    const completedSales = (sales.data ?? []).filter(
      (sale) => sale.status === 'COMPLETED' && sale.currency === currency,
    );
    const todaySales = completedSales.filter(
      (sale) => dateKeyInTimeZone(new Date(sale.completedAt), timeZone) === todayKey,
    );
    const yesterdaySales = completedSales.filter(
      (sale) => dateKeyInTimeZone(new Date(sale.completedAt), timeZone) === yesterdayKey,
    );
    const revenue = sumSales(todaySales);
    const yesterdayRevenue = sumSales(yesterdaySales);
    const averageBill =
      todaySales.length === 0 ? new Decimal(0) : revenue.dividedBy(todaySales.length);
    const itemsSold = todaySales.reduce(
      (total, sale) => total.plus(saleItemCount(sale)),
      new Decimal(0),
    );
    const averageItems =
      todaySales.length === 0 ? new Decimal(0) : itemsSold.dividedBy(todaySales.length);
    const delta =
      yesterdayRevenue.isZero() || todaySales.length === 0
        ? null
        : revenue.minus(yesterdayRevenue).dividedBy(yesterdayRevenue).times(100);
    const trend = days.map((day) => {
      const value = sumSales(
        completedSales.filter(
          (sale) => dateKeyInTimeZone(new Date(sale.completedAt), timeZone) === day.key,
        ),
      );

      return { ...day, value };
    });
    const paymentTotals = (['CASH', 'UPI', 'CARD', 'STORE_CREDIT'] as PaymentMethod[]).map(
      (method) => {
        const amount = todaySales.reduce((total, sale) => {
          const paymentAmount = sale.payments
            .filter((payment) => payment.method === method && payment.status === 'CAPTURED')
            .reduce((sum, payment) => sum.plus(payment.amount), new Decimal(0));

          return total.plus(paymentAmount);
        }, new Decimal(0));

        return { method, amount };
      },
    );
    const paymentTotal = paymentTotals.reduce(
      (sum, entry) => sum.plus(entry.amount),
      new Decimal(0),
    );

    return {
      todaySales,
      todayRevenue: revenue,
      todayCount: todaySales.length,
      yesterdayRevenue,
      averageBill,
      itemsSold,
      averageItems,
      delta,
      trend,
      paymentTotals,
      paymentTotal,
    };
  }, [sales.data, timeZone, currency]);

  const openPurchaseOrders = (purchaseOrders.data ?? []).filter((order) =>
    ['DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED'].includes(order.status),
  );
  const recentSales = (sales.data ?? []).slice(0, 6);
  const firstName = session.data?.user.displayName.split(' ')[0] ?? 'there';
  const salesError = sales.error ?? lowStock.error ?? purchaseOrders.error;
  const gstLabel = taxSetting.data?.gstScheme === 'INTER_STATE' ? 'IGST' : 'CGST + SGST';
  const trendTotal = dashboard.trend.reduce((sum, point) => sum.plus(point.value), new Decimal(0));
  const dailyAverage = trendTotal.dividedBy(dashboard.trend.length || 1);
  const activeDays = dashboard.trend.filter((point) => point.value.greaterThan(0)).length;
  const quietDays = dashboard.trend.filter((point) => point.value.isZero()).length;
  const bestDay = dashboard.trend.reduce(
    (best, point) => (point.value.greaterThan(best.value) ? point : best),
    { key: '', label: '—', value: new Decimal(0) },
  );
  const lowStockItems = (lowStock.data?.items ?? []).slice(0, 5);
  const lowStockTotal = lowStock.data?.total ?? 0;
  const openPipelineTotal = openPurchaseOrders
    .filter((order) => order.currency === currency)
    .reduce((sum, order) => sum.plus(order.total), new Decimal(0));
  const pipelineCounts = (['DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED'] as const).map((status) => ({
    status,
    count: openPurchaseOrders.filter((order) => order.status === status).length,
  }));
  const topPaymentEntry = dashboard.paymentTotals.reduce(
    (best, entry) => (entry.amount.greaterThan(best.amount) ? entry : best),
    { method: 'CASH', amount: new Decimal(0) },
  );
  const topPaymentShare = dashboard.paymentTotal.isZero()
    ? 0
    : topPaymentEntry.amount.dividedBy(dashboard.paymentTotal).times(100).toNumber();
  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(new Date());

  return (
    <div className="relative isolate space-y-5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <Mandala className="absolute -top-44 -right-48 size-[34rem] text-primary opacity-[0.055] sm:-top-56 sm:-right-36 sm:size-[40rem]" />
        <Mandala className="absolute top-[46rem] -left-52 size-[30rem] text-gold opacity-[0.06]" />
        <Mandala className="absolute right-[-10rem] bottom-24 size-[26rem] text-success opacity-[0.045] dark:opacity-[0.06]" />
        <div className="kolam-field absolute inset-x-0 top-0 h-[34rem] text-primary opacity-[0.08]" />
      </div>

      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="inline-flex items-center gap-2 text-[0.6875rem] font-bold tracking-[0.18em] text-primary uppercase">
              <span className="h-px w-7 bg-primary/40" aria-hidden="true" />
              Today at the store
            </p>
            <span className="hidden size-1 rounded-full bg-gold sm:block" aria-hidden="true" />
            <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              {todayLabel}
            </p>
            <Badge variant="outline" className="border-gold/40 bg-gold/10 text-warning">
              GST · {gstLabel}
            </Badge>
          </div>
          <h1 className="mt-2 font-display text-[2rem] leading-[1.08] font-bold tracking-tight text-balance sm:text-[2.5rem]">
            Vanakkam, {firstName}.
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Here’s the pulse of{' '}
            <span className="font-medium text-foreground">
              {organization?.name ?? 'your store'}
            </span>{' '}
            today.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
          {canManageSuppliers ? (
            <Button variant="outline" className="hidden sm:inline-flex" asChild>
              <Link to="/suppliers">
                <Truck aria-hidden="true" />
                Add supplier
              </Link>
            </Button>
          ) : null}
          {canManagePurchases ? (
            <Button variant="outline" className="w-full sm:w-auto" asChild>
              <Link to="/purchases">
                <ShoppingCart aria-hidden="true" />
                Create purchase
              </Link>
            </Button>
          ) : null}
          {canSell ? (
            <Button className="w-full sm:w-auto" asChild>
              <Link to="/pos">
                <ScanBarcode aria-hidden="true" />
                New sale
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      {salesError ? (
        <div className="rounded-lg border border-warning/25 bg-warning/10 px-4 py-3 text-sm text-warning">
          Some dashboard data could not be loaded: {getErrorMessage(salesError)}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.02fr)_minmax(0,1.35fr)]">
        <TodayPanel
          revenue={formatCurrency(dashboard.todayRevenue.toFixed(2), currency)}
          delta={dashboard.delta}
          averageBill={formatCurrency(dashboard.averageBill.toFixed(2), currency)}
          topPaymentLabel={paymentLabels[topPaymentEntry.method]}
          topPaymentShare={topPaymentShare}
          billCount={dashboard.todayCount}
          canSell={canSell}
          isLoading={sales.isPending}
        />

        <div className="grid grid-cols-2 gap-4">
          <QuickMetric
            label="Bills today"
            value={sales.isPending ? '—' : String(dashboard.todayCount)}
            icon={ReceiptText}
            tone="saffron"
            hint="Receipts settled at the counter"
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Avg. items / bill</span>
                <span className="font-semibold tabular-nums">
                  {formatQuantity(dashboard.averageItems.toFixed(1))}
                </span>
              </span>
            }
          />
          <QuickMetric
            label="Items sold"
            value={sales.isPending ? '—' : formatQuantity(dashboard.itemsSold.toFixed(1))}
            icon={ShoppingBag}
            tone="leaf"
            hint="Pieces and loose weight billed"
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Across</span>
                <span className="font-semibold tabular-nums">
                  {dashboard.todayCount} {dashboard.todayCount === 1 ? 'bill' : 'bills'}
                </span>
              </span>
            }
          />
          <QuickMetric
            label="Stock watch"
            value={!canReadInventory ? '—' : lowStock.isPending ? '—' : String(lowStockTotal)}
            icon={TriangleAlert}
            tone="clay"
            hint={
              canReadInventory ? 'Items at or below reorder point' : 'Inventory access is required'
            }
            footer={
              canReadInventory ? (
                <Link
                  to="/purchases"
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  Replenish stock
                  <ArrowRight className="size-3" aria-hidden="true" />
                </Link>
              ) : (
                <span className="text-muted-foreground">Restricted for this role</span>
              )
            }
          />
          <QuickMetric
            label="Open purchases"
            value={
              !canReadPurchases
                ? '—'
                : purchaseOrders.isPending
                  ? '—'
                  : String(openPurchaseOrders.length)
            }
            icon={ShoppingCart}
            tone="sand"
            hint={canReadPurchases ? 'Waiting to be received' : 'Purchasing access is required'}
            footer={
              <span className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Pipeline</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(openPipelineTotal.toFixed(2), currency)}
                </span>
              </span>
            }
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card className="animate-rise-in relative isolate overflow-hidden">
          <CardMotif tone="primary" className="-top-28 -right-24 size-64" />
          <span
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-gold to-success"
            aria-hidden="true"
          />
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
                Week in review
              </p>
              <CardTitle className="mt-1 font-display text-xl">Daily revenue</CardTitle>
              <CardDescription>Your counter’s rhythm over the last seven days</CardDescription>
            </div>
            <div className="text-left sm:text-right">
              <p className="font-display text-xl leading-none font-semibold tracking-tight tabular-nums">
                {sales.isPending ? '—' : formatCurrency(trendTotal.toFixed(2), currency)}
              </p>
              <p className="mt-1 text-[0.6875rem] text-muted-foreground">7-day total</p>
            </div>
          </CardHeader>
          <CardContent>
            {sales.isPending ? (
              <Skeleton className="h-56 w-full" />
            ) : (
              <WeeklyBars
                points={dashboard.trend.map((point) => ({
                  key: point.key,
                  label: point.label,
                  value: point.value.toNumber(),
                }))}
                currency={currency}
              />
            )}
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-4 text-xs">
              <div>
                <p className="text-[0.625rem] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                  Best day
                </p>
                <p className="mt-1 font-semibold tabular-nums">
                  {bestDay.value.isZero()
                    ? 'No sales yet'
                    : `${bestDay.label} · ${formatCurrency(bestDay.value.toFixed(2), currency)}`}
                </p>
              </div>
              <div>
                <p className="text-[0.625rem] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                  Daily average
                </p>
                <p className="mt-1 font-semibold tabular-nums">
                  {formatCurrency(dailyAverage.toFixed(2), currency)}
                </p>
              </div>
              <div>
                <p className="text-[0.625rem] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                  Selling days
                </p>
                <p className="mt-1 font-semibold tabular-nums">{activeDays} of 7</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <TrendingUp className="size-3.5 text-success" aria-hidden="true" />
                {quietDays === 0
                  ? 'Sales recorded every day'
                  : `${quietDays} quiet ${quietDays === 1 ? 'day' : 'days'}`}
              </span>
              <span className="ml-auto inline-flex items-center gap-1.5">
                <TrendingDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
                Updated {formatTime(new Date(), timeZone)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="animate-rise-in relative isolate overflow-hidden [animation-delay:60ms]">
          <CardMotif tone="success" className="-top-24 -right-20 size-60" />
          <span
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-success via-sage to-gold"
            aria-hidden="true"
          />
          <CardHeader>
            <p className="text-[0.625rem] font-bold tracking-[0.16em] text-success uppercase">
              Payments
            </p>
            <CardTitle className="mt-1 flex items-center gap-2 font-display text-xl">
              <Wallet className="size-4 text-success" aria-hidden="true" />
              Payment mix
            </CardTitle>
            <CardDescription>How customers settled their bills today</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col">
            <PaymentRing
              entries={dashboard.paymentTotals}
              total={dashboard.paymentTotal}
              currency={currency}
              billCount={dashboard.todayCount}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card className="animate-rise-in relative isolate overflow-hidden">
          <CardMotif tone="warning" className="-top-20 -right-16 size-52" />
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <p className="text-[0.625rem] font-bold tracking-[0.16em] text-warning uppercase">
                Stock watch
              </p>
              <CardTitle className="mt-1 flex items-center gap-2 font-display text-xl">
                <TriangleAlert className="size-4 text-warning" aria-hidden="true" />
                Running low
                {lowStockTotal > 0 ? (
                  <Badge variant="warning" className="ml-1">
                    {lowStockTotal}
                  </Badge>
                ) : null}
              </CardTitle>
              <CardDescription>Products at or below their reorder point</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/purchases">
                Replenish
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {!canReadInventory ? (
              <EmptyState
                icon={PackageOpen}
                title="Inventory access required"
                description="Your role can use checkout but cannot view stock levels."
                className="border-0 bg-transparent py-6"
              />
            ) : lowStock.isPending ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }, (_, index) => (
                  <Skeleton key={index} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <>
                <LowStockTable items={lowStockItems} />
                {lowStockTotal > lowStockItems.length ? (
                  <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                    <span>
                      Showing {lowStockItems.length} of {lowStockTotal} low-stock items
                    </span>
                    <Link to="/purchases" className="font-semibold text-primary hover:underline">
                      View all
                    </Link>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="animate-rise-in relative isolate overflow-hidden [animation-delay:60ms]">
          <CardMotif tone="primary" className="-top-20 -right-16 size-52" />
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
                Inward supply
              </p>
              <CardTitle className="mt-1 flex items-center gap-2 font-display text-xl">
                <ShoppingCart className="size-4 text-primary" aria-hidden="true" />
                Open purchases
                {openPurchaseOrders.length > 0 ? (
                  <Badge variant="muted" className="ml-1">
                    {openPurchaseOrders.length}
                  </Badge>
                ) : null}
              </CardTitle>
              <CardDescription>Orders waiting to be received</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/purchases">
                View all
                <ArrowUpRight aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col">
            {!canReadPurchases ? (
              <EmptyState
                icon={ShoppingCart}
                title="Purchasing access required"
                description="Ask an owner or manager for purchasing access."
                className="border-0 bg-transparent py-6"
              />
            ) : purchaseOrders.isPending ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }, (_, index) => (
                  <Skeleton key={index} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              <>
                <PurchaseOrderList orders={openPurchaseOrders} />
                <div className="mt-4 grid grid-cols-3 divide-x divide-border border-t border-border pt-3">
                  {pipelineCounts.map(({ status, count }) => (
                    <div key={status} className="px-3 first:pl-0 last:pr-0">
                      <p className="font-display text-base font-semibold tabular-nums">{count}</p>
                      <p className="mt-0.5 text-[0.625rem] text-muted-foreground">
                        {purchaseStatusMeta[status].label}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-xs">
                  <span className="text-muted-foreground">Open pipeline</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(openPipelineTotal.toFixed(2), currency)}
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="animate-rise-in relative isolate overflow-hidden">
        <CardMotif tone="gold" className="-top-24 -right-24 size-60" />
        <span
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-gold via-primary to-success"
          aria-hidden="true"
        />
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
              Counter diary
            </p>
            <CardTitle className="mt-1 flex items-center gap-2 font-display text-xl">
              <ReceiptText className="size-4 text-primary" aria-hidden="true" />
              Recent sales
            </CardTitle>
            <CardDescription>Latest invoices from this organization</CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/pos">
              Open register
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {!canSell ? (
            <EmptyState
              icon={ReceiptText}
              title="Sales access required"
              description="Your role cannot view completed sales."
              className="border-0 bg-transparent py-6"
            />
          ) : sales.isPending ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="h-11 w-full" />
              ))}
            </div>
          ) : recentSales.length === 0 ? (
            <EmptyState
              icon={ScanBarcode}
              title="No sales yet"
              description="Start a sale in Point of sale to see it here."
              action={
                <Button size="sm" asChild>
                  <Link to="/pos">
                    Start a sale
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              }
              className="border-0 bg-transparent py-6"
            />
          ) : (
            <>
              <div className="space-y-2 md:hidden">
                {recentSales.map((sale) => (
                  <article key={sale.id} className="rounded-xl border border-border bg-card/70 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold">
                            {sale.invoice?.invoiceNumber ?? '—'}
                          </span>
                          {sale.status === 'VOIDED' ? (
                            <Badge variant="outline">Voided</Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {sale.items[0]?.name ?? 'No items'}
                          {sale.items.length > 1 ? ` +${sale.items.length - 1} more` : ''}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums">
                        {formatCurrency(sale.total, sale.currency)}
                      </p>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-[0.6875rem] text-muted-foreground">
                      <span>
                        {formatDate(sale.completedAt, timeZone)} ·{' '}
                        {formatTime(sale.completedAt, timeZone)}
                      </span>
                      <SalePaymentMethods sale={sale} />
                    </div>
                  </article>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead>
                    <tr className="border-y border-border/70 bg-muted/30 text-left text-[0.625rem] font-bold tracking-[0.1em] text-muted-foreground uppercase">
                      <th className="px-3 py-2.5 font-bold">Invoice</th>
                      <th className="px-3 py-2.5 font-bold">Date</th>
                      <th className="px-3 py-2.5 font-bold">Cashier</th>
                      <th className="px-3 py-2.5 font-bold">Payment</th>
                      <th className="px-3 py-2.5 text-right font-bold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {recentSales.map((sale) => (
                      <tr key={sale.id} className="transition-colors hover:bg-secondary/35">
                        <td className="py-3 pr-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold">
                              {sale.invoice?.invoiceNumber ?? '—'}
                            </span>
                            {sale.status === 'VOIDED' ? (
                              <Badge variant="outline">Voided</Badge>
                            ) : null}
                          </div>
                          <p className="mt-1 max-w-56 truncate text-[0.6875rem] text-muted-foreground">
                            {sale.items[0]?.name ?? 'No items'}
                            {sale.items.length > 1 ? ` +${sale.items.length - 1} more` : ''}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <p className="text-xs font-semibold tabular-nums">
                            {formatTime(sale.completedAt, timeZone)}
                          </p>
                          <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                            {formatDate(sale.completedAt, timeZone)} · {sale.branch.name}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2">
                            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-secondary text-[0.5625rem] font-bold text-secondary-foreground">
                              {initialsFrom(sale.createdBy.displayName) || '—'}
                            </span>
                            <span className="text-xs">{sale.createdBy.displayName}</span>
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <SalePaymentMethods sale={sale} />
                        </td>
                        <td className="py-3 text-right font-semibold tabular-nums">
                          {formatCurrency(sale.total, sale.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
