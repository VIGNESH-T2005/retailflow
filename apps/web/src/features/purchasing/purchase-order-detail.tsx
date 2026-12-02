import type {
  CreatePurchaseReceiptRequest,
  CreatePurchaseReturnRequest,
  CreateSupplierInvoiceRequest,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseReturnReason,
} from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  ClipboardList,
  LoaderCircle,
  PackageCheck,
  ReceiptText,
  RotateCcw,
  Truck,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  cancelPurchaseOrder,
  markPurchaseOrderOrdered,
  receivePurchaseOrder,
  recordSupplierInvoice,
  returnPurchaseItems,
} from '@/features/purchasing/api';
import { formatCurrency, formatDateTime, getErrorMessage } from '@/lib/format';

type ActionPanel = 'receive' | 'invoice' | 'return' | null;

const returnReasons: Array<{ value: PurchaseReturnReason; label: string }> = [
  { value: 'DAMAGED', label: 'Damaged' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'WRONG_ITEM', label: 'Wrong item' },
  { value: 'EXCESS', label: 'Excess delivery' },
  { value: 'QUALITY', label: 'Quality issue' },
  { value: 'OTHER', label: 'Other' },
];

const selectClassName =
  'h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

function statusBadge(status: PurchaseOrder['status']) {
  if (status === 'RECEIVED') {
    return <Badge variant="success">Received</Badge>;
  }
  if (status === 'PARTIALLY_RECEIVED') {
    return <Badge variant="warning">Partially received</Badge>;
  }
  if (status === 'ORDERED') {
    return <Badge variant="default">Ordered</Badge>;
  }
  if (status === 'CANCELLED') {
    return <Badge variant="destructive">Cancelled</Badge>;
  }
  return <Badge variant="muted">Draft</Badge>;
}

function toQuantityMap(items: PurchaseOrderItem[], value: (item: PurchaseOrderItem) => string) {
  const result: Record<string, string> = {};
  for (const item of items) {
    result[item.id] = value(item);
  }
  return result;
}

function positiveQuantity(value: string | undefined): boolean {
  const parsed = Number.parseFloat(value ?? '0');
  return Number.isFinite(parsed) && parsed > 0;
}

function uninvoicedQuantity(order: PurchaseOrder, item: PurchaseOrderItem): string {
  const invoiced = order.invoices.reduce(
    (total, invoice) =>
      total +
      invoice.items
        .filter((line) => line.purchaseOrderItemId === item.id)
        .reduce((sum, line) => sum + Number(line.quantity), 0),
    0,
  );

  return Math.max(0, Number(item.quantityReceived) - invoiced).toFixed(3);
}

interface PurchaseOrderDetailProps {
  organizationId: string;
  order: PurchaseOrder;
  canManage: boolean;
  canReturn: boolean;
}

export function PurchaseOrderDetail({
  organizationId,
  order,
  canManage,
  canReturn,
}: PurchaseOrderDetailProps) {
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<ActionPanel>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [receiveKey, setReceiveKey] = useState('');
  const [returnKey, setReturnKey] = useState('');
  const [receiveNote, setReceiveNote] = useState('');
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, string>>({});
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [invoiceDueDate, setInvoiceDueDate] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [invoiceQuantities, setInvoiceQuantities] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState<PurchaseReturnReason>('DAMAGED');
  const [returnNote, setReturnNote] = useState('');
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});

  function invalidate(): void {
    void queryClient.invalidateQueries({
      queryKey: ['purchases', 'detail', organizationId, order.id],
    });
    void queryClient.invalidateQueries({ queryKey: ['purchases', 'list', organizationId] });
  }

  function resetPanels(): void {
    setPanel(null);
    setActionError(null);
    setReceiveNote('');
    setInvoiceNumber('');
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setInvoiceDueDate('');
    setInvoiceNotes('');
    setReturnReason('DAMAGED');
    setReturnNote('');
  }

  const orderMutation = useMutation({
    mutationFn: () => markPurchaseOrderOrdered(organizationId, order.id),
    onSuccess: () => invalidate(),
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelPurchaseOrder(organizationId, order.id),
    onSuccess: () => invalidate(),
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const receiveMutation = useMutation({
    mutationFn: (variables: { idempotencyKey: string; input: CreatePurchaseReceiptRequest }) =>
      receivePurchaseOrder(organizationId, order.id, variables.idempotencyKey, variables.input),
    onSuccess: () => {
      resetPanels();
      invalidate();
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const invoiceMutation = useMutation({
    mutationFn: (input: CreateSupplierInvoiceRequest) =>
      recordSupplierInvoice(organizationId, order.id, input),
    onSuccess: () => {
      resetPanels();
      invalidate();
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const returnMutation = useMutation({
    mutationFn: (variables: { idempotencyKey: string; input: CreatePurchaseReturnRequest }) =>
      returnPurchaseItems(organizationId, order.id, variables.idempotencyKey, variables.input),
    onSuccess: () => {
      resetPanels();
      invalidate();
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  function openPanel(next: Exclude<ActionPanel, null>): void {
    setActionError(null);
    setPanel(next);

    if (next === 'receive') {
      setReceiveKey(crypto.randomUUID());
      setReceiveNote('');
      setReceiveQuantities(
        toQuantityMap(order.items, (item) =>
          positiveQuantity(item.quantityOutstanding) ? item.quantityOutstanding : '',
        ),
      );
    }

    if (next === 'invoice') {
      setInvoiceNumber('');
      setInvoiceDate(new Date().toISOString().slice(0, 10));
      setInvoiceDueDate('');
      setInvoiceNotes('');
      setInvoiceQuantities(
        toQuantityMap(order.items, (item) => {
          const remaining = uninvoicedQuantity(order, item);
          return positiveQuantity(remaining) ? remaining : '';
        }),
      );
    }

    if (next === 'return') {
      setReturnKey(crypto.randomUUID());
      setReturnReason('DAMAGED');
      setReturnNote('');
      setReturnQuantities(toQuantityMap(order.items, () => ''));
    }
  }

  function handleReceive(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setActionError(null);

    const items = order.items
      .filter((item) => positiveQuantity(receiveQuantities[item.id]))
      .map((item) => ({
        purchaseOrderItemId: item.id,
        quantity: receiveQuantities[item.id] ?? '0',
      }));

    if (items.length === 0) {
      setActionError('Enter a quantity for at least one item.');
      return;
    }

    receiveMutation.mutate({
      idempotencyKey: receiveKey,
      input: { items, ...(receiveNote.trim() ? { note: receiveNote.trim() } : {}) },
    });
  }

  function handleInvoice(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setActionError(null);

    if (!invoiceNumber.trim()) {
      setActionError('Enter the supplier invoice number.');
      return;
    }

    const items = order.items
      .filter((item) => positiveQuantity(invoiceQuantities[item.id]))
      .map((item) => ({
        purchaseOrderItemId: item.id,
        quantity: invoiceQuantities[item.id] ?? '0',
      }));

    if (items.length === 0) {
      setActionError('Enter an invoice quantity for at least one item.');
      return;
    }

    invoiceMutation.mutate({
      supplierInvoiceNumber: invoiceNumber.trim(),
      invoiceDate,
      ...(invoiceDueDate ? { dueDate: invoiceDueDate } : {}),
      ...(invoiceNotes.trim() ? { notes: invoiceNotes.trim() } : {}),
      items,
    });
  }

  function handleReturn(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setActionError(null);

    const items = order.items
      .filter((item) => positiveQuantity(returnQuantities[item.id]))
      .map((item) => ({
        purchaseOrderItemId: item.id,
        quantity: returnQuantities[item.id] ?? '0',
      }));

    if (items.length === 0) {
      setActionError('Enter a return quantity for at least one item.');
      return;
    }

    returnMutation.mutate({
      idempotencyKey: returnKey,
      input: {
        reason: returnReason,
        ...(returnNote.trim() ? { note: returnNote.trim() } : {}),
        items,
      },
    });
  }

  const actionPending =
    orderMutation.isPending ||
    cancelMutation.isPending ||
    receiveMutation.isPending ||
    invoiceMutation.isPending ||
    returnMutation.isPending;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-lg">{order.orderNumber}</CardTitle>
                {statusBadge(order.status)}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {order.supplier.name} · {order.branch.name} ({order.branch.code})
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Order total</p>
              <p className="text-xl font-semibold">{formatCurrency(order.total, order.currency)}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
            <span>Created {formatDateTime(order.createdAt)}</span>
            <span>Expected {order.expectedDate ?? 'not set'}</span>
            {order.orderedAt ? <span>Ordered {formatDateTime(order.orderedAt)}</span> : null}
            {order.cancelledAt ? <span>Cancelled {formatDateTime(order.cancelledAt)}</span> : null}
            <span>By {order.createdBy.displayName}</span>
          </div>

          {order.notes ? <p className="text-sm text-muted-foreground">{order.notes}</p> : null}
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {order.status === 'DRAFT' && canManage ? (
              <>
                <Button
                  onClick={() => orderMutation.mutate()}
                  disabled={actionPending}
                  title="Mark this draft as ordered so goods can be received"
                >
                  <ClipboardList aria-hidden="true" />
                  Mark as ordered
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (window.confirm('Cancel this draft purchase order?')) {
                      cancelMutation.mutate();
                    }
                  }}
                  disabled={actionPending}
                >
                  <Ban aria-hidden="true" />
                  Cancel order
                </Button>
              </>
            ) : null}

            {(order.status === 'ORDERED' || order.status === 'PARTIALLY_RECEIVED') && canManage ? (
              <Button onClick={() => openPanel('receive')} disabled={actionPending}>
                <PackageCheck aria-hidden="true" />
                Receive goods
              </Button>
            ) : null}

            {order.status === 'ORDERED' && canManage ? (
              <Button
                variant="outline"
                onClick={() => {
                  if (window.confirm('Cancel this ordered purchase order?')) {
                    cancelMutation.mutate();
                  }
                }}
                disabled={actionPending}
              >
                <Ban aria-hidden="true" />
                Cancel order
              </Button>
            ) : null}

            {(order.status === 'PARTIALLY_RECEIVED' || order.status === 'RECEIVED') && canManage ? (
              <Button
                variant="outline"
                onClick={() => openPanel('invoice')}
                disabled={actionPending}
              >
                <ReceiptText aria-hidden="true" />
                Record invoice
              </Button>
            ) : null}

            {(order.status === 'PARTIALLY_RECEIVED' || order.status === 'RECEIVED') && canReturn ? (
              <Button
                variant="outline"
                onClick={() => openPanel('return')}
                disabled={actionPending}
              >
                <RotateCcw aria-hidden="true" />
                Return to supplier
              </Button>
            ) : null}
          </div>

          {actionError ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {actionError}
            </p>
          ) : null}

          {panel === 'receive' ? (
            <form
              className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3"
              onSubmit={handleReceive}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Receive goods</p>
                <Button type="button" variant="ghost" size="sm" onClick={resetPanels}>
                  <X aria-hidden="true" />
                  Close
                </Button>
              </div>
              <ItemQuantityEditor
                items={order.items}
                quantities={receiveQuantities}
                quantityFor={(item) => item.quantityOutstanding}
                label="Outstanding"
                currency={order.currency}
                disabled={receiveMutation.isPending}
                onChange={(itemId, value) =>
                  setReceiveQuantities((current) => ({ ...current, [itemId]: value }))
                }
              />
              <div className="space-y-1.5">
                <Label htmlFor="receive-note">Receipt note</Label>
                <Input
                  id="receive-note"
                  value={receiveNote}
                  onChange={(event) => setReceiveNote(event.target.value)}
                  placeholder="Delivery condition or reference"
                />
              </div>
              <Button type="submit" disabled={receiveMutation.isPending}>
                {receiveMutation.isPending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <PackageCheck aria-hidden="true" />
                )}
                Post receipt and stock
              </Button>
            </form>
          ) : null}

          {panel === 'invoice' ? (
            <form
              className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3"
              onSubmit={handleInvoice}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Record supplier invoice</p>
                <Button type="button" variant="ghost" size="sm" onClick={resetPanels}>
                  <X aria-hidden="true" />
                  Close
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="invoice-number">Supplier invoice number</Label>
                  <Input
                    id="invoice-number"
                    value={invoiceNumber}
                    onChange={(event) => setInvoiceNumber(event.target.value)}
                    placeholder="SUP-1001"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invoice-date">Invoice date</Label>
                  <Input
                    id="invoice-date"
                    type="date"
                    value={invoiceDate}
                    onChange={(event) => setInvoiceDate(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invoice-due-date">Due date</Label>
                  <Input
                    id="invoice-due-date"
                    type="date"
                    value={invoiceDueDate}
                    onChange={(event) => setInvoiceDueDate(event.target.value)}
                  />
                </div>
              </div>
              <ItemQuantityEditor
                items={order.items}
                quantities={invoiceQuantities}
                quantityFor={(item) => uninvoicedQuantity(order, item)}
                label="Uninvoiced"
                currency={order.currency}
                disabled={invoiceMutation.isPending}
                onChange={(itemId, value) =>
                  setInvoiceQuantities((current) => ({ ...current, [itemId]: value }))
                }
              />
              <div className="space-y-1.5">
                <Label htmlFor="invoice-notes">Notes</Label>
                <Input
                  id="invoice-notes"
                  value={invoiceNotes}
                  onChange={(event) => setInvoiceNotes(event.target.value)}
                  placeholder="Supplier reference or payment note"
                />
              </div>
              <Button type="submit" disabled={invoiceMutation.isPending}>
                {invoiceMutation.isPending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <ReceiptText aria-hidden="true" />
                )}
                Save supplier invoice
              </Button>
            </form>
          ) : null}

          {panel === 'return' ? (
            <form
              className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3"
              onSubmit={handleReturn}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Return received stock</p>
                <Button type="button" variant="ghost" size="sm" onClick={resetPanels}>
                  <X aria-hidden="true" />
                  Close
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="return-reason">Reason</Label>
                  <select
                    id="return-reason"
                    className={selectClassName}
                    value={returnReason}
                    onChange={(event) =>
                      setReturnReason(event.target.value as PurchaseReturnReason)
                    }
                  >
                    {returnReasons.map((reason) => (
                      <option key={reason.value} value={reason.value}>
                        {reason.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="return-note">Note</Label>
                  <Input
                    id="return-note"
                    value={returnNote}
                    onChange={(event) => setReturnNote(event.target.value)}
                    placeholder="Condition or supplier reference"
                  />
                </div>
              </div>
              <ItemQuantityEditor
                items={order.items}
                quantities={returnQuantities}
                quantityFor={(item) => item.quantityReturnable}
                label="Returnable"
                currency={order.currency}
                disabled={returnMutation.isPending}
                onChange={(itemId, value) =>
                  setReturnQuantities((current) => ({ ...current, [itemId]: value }))
                }
              />
              <Button type="submit" variant="outline" disabled={returnMutation.isPending}>
                {returnMutation.isPending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw aria-hidden="true" />
                )}
                Post return and stock movement
              </Button>
            </form>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Order lines</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="border-b border-border text-[0.6875rem] tracking-wider text-muted-foreground uppercase">
              <tr>
                <th className="px-2 py-2 font-semibold">Product</th>
                <th className="px-2 py-2 text-right font-semibold">Ordered</th>
                <th className="px-2 py-2 text-right font-semibold">Received</th>
                <th className="px-2 py-2 text-right font-semibold">Returned</th>
                <th className="px-2 py-2 text-right font-semibold">Outstanding</th>
                <th className="px-2 py-2 text-right font-semibold">Unit cost</th>
                <th className="px-2 py-2 text-right font-semibold">Line total</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id} className="border-b border-border/60 last:border-0">
                  <td className="px-2 py-3">
                    <p className="font-medium">{item.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{item.sku}</p>
                  </td>
                  <td className="px-2 py-3 text-right">{item.quantityOrdered}</td>
                  <td className="px-2 py-3 text-right">{item.quantityReceived}</td>
                  <td className="px-2 py-3 text-right">{item.quantityReturned}</td>
                  <td className="px-2 py-3 text-right">{item.quantityOutstanding}</td>
                  <td className="px-2 py-3 text-right">
                    {formatCurrency(item.unitCost, order.currency)}
                  </td>
                  <td className="px-2 py-3 text-right">
                    {formatCurrency(item.lineTotal, order.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={6} className="px-2 pt-3 text-right text-xs text-muted-foreground">
                  Subtotal · GST · Total
                </td>
                <td className="px-2 pt-3 text-right text-sm font-medium">
                  {formatCurrency(order.subtotal, order.currency)} ·{' '}
                  {formatCurrency(order.taxTotal, order.currency)} ·{' '}
                  {formatCurrency(order.total, order.currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-3">
        <DocumentList
          title="Goods receipts"
          empty="No stock received yet."
          icon={<Truck className="size-4" aria-hidden="true" />}
          rows={order.receipts.map((receipt) => ({
            id: receipt.id,
            title: receipt.receiptNumber,
            meta: `${formatDateTime(receipt.receivedAt)} · ${receipt.receivedBy.displayName}`,
            detail: `${receipt.items.reduce((total, item) => total + Number(item.quantity), 0).toFixed(3)} units`,
          }))}
        />
        <DocumentList
          title="Supplier invoices"
          empty="No supplier invoices recorded."
          icon={<ReceiptText className="size-4" aria-hidden="true" />}
          rows={order.invoices.map((invoice) => ({
            id: invoice.id,
            title: invoice.supplierInvoiceNumber,
            meta: `${invoice.invoiceDate} · due ${invoice.dueDate ?? '—'}`,
            detail: formatCurrency(invoice.total, invoice.currency),
          }))}
        />
        <DocumentList
          title="Purchase returns"
          empty="No stock returned to this supplier."
          icon={<RotateCcw className="size-4" aria-hidden="true" />}
          rows={order.returns.map((purchaseReturn) => ({
            id: purchaseReturn.id,
            title: purchaseReturn.returnNumber,
            meta: `${formatDateTime(purchaseReturn.returnedAt)} · ${purchaseReturn.reason}`,
            detail: `${purchaseReturn.items.reduce((total, item) => total + Number(item.quantity), 0).toFixed(3)} units`,
          }))}
        />
      </div>

      {order.status === 'RECEIVED' ? (
        <p className="flex items-center gap-1.5 px-1 text-xs text-success">
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          All ordered quantities have been received. Invoices and returns remain available.
        </p>
      ) : null}
    </div>
  );
}

function ItemQuantityEditor({
  items,
  quantities,
  quantityFor,
  label,
  currency,
  disabled,
  onChange,
}: {
  items: PurchaseOrderItem[];
  quantities: Record<string, string>;
  quantityFor: (item: PurchaseOrderItem) => string;
  label: string;
  currency: string;
  disabled: boolean;
  onChange: (itemId: string, value: string) => void;
}) {
  const available = items.filter((item) => positiveQuantity(quantityFor(item)));

  if (available.length === 0) {
    return <p className="text-xs text-muted-foreground">No quantities are available.</p>;
  }

  return (
    <div className="space-y-2">
      {available.map((item) => (
        <div
          key={item.id}
          className="grid items-center gap-2 rounded-lg border border-border/60 bg-background/60 p-2 sm:grid-cols-[minmax(0,1fr)_5rem_8rem]"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{item.name}</p>
            <p className="text-xs text-muted-foreground">
              {label} {quantityFor(item)} {item.unit.toLowerCase()}
            </p>
          </div>
          <Input
            type="number"
            min="0"
            step="0.001"
            max={quantityFor(item)}
            value={quantities[item.id] ?? ''}
            onChange={(event) => onChange(item.id, event.target.value)}
            disabled={disabled}
            aria-label={`Quantity for ${item.name}`}
          />
          <p className="text-right text-xs text-muted-foreground">
            {formatCurrency(item.unitCost, currency)} / {item.unit.toLowerCase()}
          </p>
        </div>
      ))}
    </div>
  );
}

function DocumentList({
  title,
  empty,
  icon,
  rows,
}: {
  title: string;
  empty: string;
  icon: React.ReactNode;
  rows: Array<{ id: string; title: string; meta: string; detail: string }>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">{empty}</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.id} className="rounded-lg border border-border/60 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{row.title}</p>
                  <p className="text-sm font-medium">{row.detail}</p>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{row.meta}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
