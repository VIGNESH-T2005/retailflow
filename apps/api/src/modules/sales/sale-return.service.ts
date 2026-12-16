import {
  type CreateSaleReturnRequest,
  type CreditNote,
  type CreditNoteSnapshot,
  type InvoiceSnapshot,
  type PaymentMethod,
  type RejectSaleReturnRequest,
  type SaleReturn,
  type SaleReturnable,
  type ReturnLineAmounts,
  allocateRefundToPayments,
  calculateReturnLineAmounts,
  calculateReturnTotals,
  creditNoteSnapshotSchema,
  invoiceSnapshotSchema,
  saleReturnSchema,
  saleReturnableSchema,
} from '@retailflow/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { formatMoney, formatQuantity, toDecimal } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { recordCreditMutations } from '../customers/customer-credit.service.js';
import { createStockMovement } from '../inventory/inventory.repository.js';
import { hasPermission } from '../rbac/rbac.js';
import {
  allocateCreditNoteNumber,
  allocateReturnNumber,
  createCreditNote,
  createRefunds,
  createSaleReturn as insertSaleReturn,
  createSaleReturnItems,
  findCompletedReturnItemsForSale,
  findCreditNoteByReturnId,
  findPaymentsForRefund,
  findPendingReturnForSale,
  findPendingReturnItemsForSale,
  findSaleReturnByDecisionKey,
  findSaleReturnById,
  findSaleReturnByIdempotencyKey,
  listReturnsForSale,
  listSaleReturns,
  lockSaleReturnRow,
  lockSaleRow,
  updateSaleReturnDecision,
  type CreditNoteRow,
  type SaleReturnWithDecisionRow,
  type SaleReturnWithIdempotencyRow,
} from './sale-return.repository.js';
import { findSaleById, type SaleDetailRow } from './sale.repository.js';

export interface SaleReturnListResult {
  items: SaleReturn[];
  meta: ReturnType<typeof toPaginationMeta>;
}

export interface SaleReturnResult {
  saleReturn: SaleReturn;
  replay: boolean;
}

type SaleReturnRow = NonNullable<Awaited<ReturnType<typeof findSaleReturnById>>>;
type ReturnItemRow = SaleReturnRow['items'][number];
type SaleItemRow = SaleDetailRow['items'][number];

interface AmountAccumulator {
  quantity: Decimal;
  gross: Decimal;
  discount: Decimal;
  net: Decimal;
  tax: Decimal;
  total: Decimal;
}

interface ReturnLinePlan {
  saleItem: SaleItemRow;
  quantity: string;
  disposition: 'RESTOCK' | 'WRITE_OFF';
  amounts: ReturnLineAmounts;
}

export interface FinalizeItem {
  saleItemId: string;
  productId: string;
  name: string;
  sku: string;
  barcode: string | null;
  hsnCode: string | null;
  unit: SaleItemRow['unit'];
  quantity: string;
  unitPrice: string;
  grossAmount: string;
  discountAmount: string;
  netAmount: string;
  taxCategory: SaleItemRow['taxCategory'];
  taxRateBps: number;
  taxAmount: string;
  lineTotal: string;
  disposition: 'RESTOCK' | 'WRITE_OFF';
}

function emptyAccumulator(): AmountAccumulator {
  return {
    quantity: new Decimal(0),
    gross: new Decimal(0),
    discount: new Decimal(0),
    net: new Decimal(0),
    tax: new Decimal(0),
    total: new Decimal(0),
  };
}

function emptyAmounts(): ReturnLineAmounts {
  return {
    grossAmount: '0.0000',
    discountAmount: '0.0000',
    netAmount: '0.0000',
    taxAmount: '0.0000',
    lineTotal: '0.0000',
  };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonicalize(entry)]),
    );
  }

  return value;
}

function hashRequest(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');
}

function hashCreateRequest(saleId: string, input: CreateSaleReturnRequest): string {
  return hashRequest({ saleId, ...input });
}

function hashApproveRequest(): string {
  return hashRequest({ action: 'approve' });
}

function hashRejectRequest(input: RejectSaleReturnRequest): string {
  return hashRequest({ action: 'reject', reason: input.reason });
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function isUniqueConstraintOn(error: unknown, field: string): boolean {
  return (
    isUniqueConstraintError(error) &&
    typeof error === 'object' &&
    error !== null &&
    'meta' in error &&
    JSON.stringify((error as { meta?: unknown }).meta).includes(field)
  );
}

function optionalText(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function sequenceNumber(prefix: string, sequence: number): string {
  return `${prefix}-${String(sequence).padStart(6, '0')}`;
}

function toSaleReturn(row: SaleReturnRow): SaleReturn {
  return saleReturnSchema.parse({
    id: row.id,
    returnNumber: row.returnNumber,
    status: row.status,
    saleId: row.saleId,
    invoiceNumber: row.sale.invoice?.invoiceNumber ?? null,
    branch: row.branch,
    customer: row.sale.customer
      ? {
          id: row.sale.customer.id,
          name: row.sale.customer.name,
          phone: row.sale.customer.phone,
          gstin: row.sale.customer.gstin,
        }
      : null,
    currency: row.currency,
    subtotal: formatMoney(row.subtotal),
    discountTotal: formatMoney(row.discountTotal),
    taxTotal: formatMoney(row.taxTotal),
    total: formatMoney(row.total),
    reason: row.reason,
    refundDestination: row.refundDestination,
    notes: row.notes,
    items: row.items.map((item) => ({
      id: item.id,
      saleItemId: item.saleItemId,
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      barcode: item.barcode,
      unit: item.unit,
      quantity: formatQuantity(item.quantity),
      unitPrice: formatMoney(item.unitPrice),
      grossAmount: formatMoney(item.grossAmount),
      discountAmount: formatMoney(item.discountAmount),
      netAmount: formatMoney(item.netAmount),
      taxCategory: item.taxCategory,
      taxRateBps: item.taxRateBps,
      taxAmount: formatMoney(item.taxAmount),
      lineTotal: formatMoney(item.lineTotal),
      disposition: item.disposition,
    })),
    refunds: row.refunds.map((refund) => ({
      id: refund.id,
      method: refund.method,
      amount: formatMoney(refund.amount),
      reference: refund.reference,
      createdAt: refund.createdAt.toISOString(),
    })),
    creditNote: row.creditNote
      ? {
          id: row.creditNote.id,
          creditNoteNumber: row.creditNote.creditNoteNumber,
          issuedAt: row.creditNote.issuedAt.toISOString(),
        }
      : null,
    requestedBy: row.requestedBy,
    decidedBy: row.decidedBy,
    completedAt: row.completedAt?.toISOString() ?? null,
    rejectedAt: row.rejectedAt?.toISOString() ?? null,
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt.toISOString(),
  });
}

function toCreditNote(row: CreditNoteRow): CreditNote {
  return {
    id: row.id,
    saleId: row.saleId,
    saleReturnId: row.saleReturnId,
    creditNoteNumber: row.creditNoteNumber,
    sequence: row.sequence,
    status: row.status,
    currency: row.currency,
    issuedAt: row.issuedAt.toISOString(),
    snapshot: creditNoteSnapshotSchema.parse(row.snapshot),
  };
}

function replayReturn(
  existing: SaleReturnWithIdempotencyRow,
  requestHash: string,
): SaleReturnResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different return request.',
    );
  }

  return { saleReturn: toSaleReturn(existing), replay: true };
}

function replayDecision(
  existing: SaleReturnWithDecisionRow,
  requestHash: string,
  expectedStatus: 'COMPLETED' | 'REJECTED',
): SaleReturnResult {
  if (existing.decisionRequestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different return decision.',
    );
  }

  if (existing.status !== expectedStatus) {
    throw new AppError(409, 'CONFLICT', 'This return has already been decided.');
  }

  return { saleReturn: toSaleReturn(existing), replay: true };
}

function quantityConflict(message: string, field: string, code: string): AppError {
  return new AppError(409, 'CONFLICT', message, [{ field, code, message }]);
}

export function accumulateCompleted(
  rows: Awaited<ReturnType<typeof findCompletedReturnItemsForSale>>,
): Map<string, AmountAccumulator> {
  const bySaleItem = new Map<string, AmountAccumulator>();

  for (const row of rows) {
    const current = bySaleItem.get(row.saleItemId) ?? emptyAccumulator();
    current.quantity = current.quantity.plus(toDecimal(row.quantity));
    current.gross = current.gross.plus(toDecimal(row.grossAmount));
    current.discount = current.discount.plus(toDecimal(row.discountAmount));
    current.net = current.net.plus(toDecimal(row.netAmount));
    current.tax = current.tax.plus(toDecimal(row.taxAmount));
    current.total = current.total.plus(toDecimal(row.lineTotal));
    bySaleItem.set(row.saleItemId, current);
  }

  return bySaleItem;
}

function accumulatePending(
  rows: Awaited<ReturnType<typeof findPendingReturnItemsForSale>>,
): Map<string, Decimal> {
  const bySaleItem = new Map<string, Decimal>();

  for (const row of rows) {
    bySaleItem.set(
      row.saleItemId,
      (bySaleItem.get(row.saleItemId) ?? new Decimal(0)).plus(toDecimal(row.quantity)),
    );
  }

  return bySaleItem;
}

export function buildLinePlans(
  sale: SaleDetailRow,
  input: CreateSaleReturnRequest,
  completedByItem: Map<string, AmountAccumulator>,
): ReturnLinePlan[] {
  const saleItemsById = new Map(sale.items.map((item) => [item.id, item]));

  return input.items.map((requested, index) => {
    const saleItem = saleItemsById.get(requested.saleItemId);
    if (!saleItem) {
      throw new AppError(404, 'NOT_FOUND', 'One or more sale items were not found.', [
        {
          field: `items[${index}].saleItemId`,
          code: 'SALE_ITEM_NOT_FOUND',
          message: 'This item does not belong to the sale.',
        },
      ]);
    }

    const completed = completedByItem.get(saleItem.id);
    try {
      const amounts = calculateReturnLineAmounts({
        soldQuantity: saleItem.quantity.toString(),
        returnQuantity: requested.quantity,
        alreadyReturnedQuantity: completed?.quantity.toString() ?? '0',
        line: {
          quantity: saleItem.quantity.toString(),
          grossAmount: saleItem.grossAmount.toString(),
          discountAmount: saleItem.discountAmount.toString(),
          netAmount: saleItem.netAmount.toString(),
          taxAmount: saleItem.taxAmount.toString(),
          lineTotal: saleItem.lineTotal.toString(),
        },
        alreadyRefunded: completed
          ? {
              grossAmount: formatMoney(completed.gross),
              discountAmount: formatMoney(completed.discount),
              netAmount: formatMoney(completed.net),
              taxAmount: formatMoney(completed.tax),
              lineTotal: formatMoney(completed.total),
            }
          : emptyAmounts(),
      });

      return {
        saleItem,
        quantity: formatQuantity(requested.quantity),
        disposition: requested.disposition,
        amounts,
      };
    } catch (error) {
      if (error instanceof RangeError) {
        const remaining = toDecimal(saleItem.quantity).minus(completed?.quantity ?? 0);
        throw new AppError(
          409,
          'CONFLICT',
          'A return exceeds the remaining returnable quantity for one or more items.',
          [
            {
              field: `items[${index}].quantity`,
              code: 'EXCEEDS_RETURNABLE_QUANTITY',
              message: `Only ${formatQuantity(remaining)} remains returnable for this item.`,
            },
          ],
        );
      }

      throw error;
    }
  });
}

function assertReturnStillAvailable(
  returnItems: ReturnItemRow[],
  sale: SaleDetailRow,
  completedByItem: Map<string, AmountAccumulator>,
): void {
  const saleItemsById = new Map(sale.items.map((item) => [item.id, item]));

  for (const [index, item] of returnItems.entries()) {
    const saleItem = saleItemsById.get(item.saleItemId);
    if (!saleItem) {
      throw new AppError(409, 'CONFLICT', 'This return no longer matches its sale.');
    }

    const completed = completedByItem.get(item.saleItemId) ?? emptyAccumulator();
    const returnedQuantity = completed.quantity.plus(toDecimal(item.quantity));
    const returnedTotal = completed.total.plus(toDecimal(item.lineTotal));

    if (
      returnedQuantity.greaterThan(toDecimal(saleItem.quantity)) ||
      returnedTotal.greaterThan(toDecimal(saleItem.lineTotal))
    ) {
      throw quantityConflict(
        'This return now exceeds the remaining returnable quantity for one or more items.',
        `items[${index}].quantity`,
        'EXCEEDS_RETURNABLE_QUANTITY',
      );
    }
  }
}

function buildCreditNoteSnapshot(input: {
  creditNoteNumber: string;
  issuedAt: Date;
  saleId: string;
  returnId: string;
  returnNumber: string;
  reason: SaleReturnRow['reason'];
  notes: string | null;
  currency: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  items: FinalizeItem[];
  invoiceSnapshot: InvoiceSnapshot;
  refunds: Array<{ method: PaymentMethod; amount: string; reference: string | null }>;
}): CreditNoteSnapshot {
  return creditNoteSnapshotSchema.parse({
    creditNoteNumber: input.creditNoteNumber,
    issuedAt: input.issuedAt.toISOString(),
    currency: input.currency,
    timezone: input.invoiceSnapshot.timezone,
    ...(input.invoiceSnapshot.gstScheme ? { gstScheme: input.invoiceSnapshot.gstScheme } : {}),
    invoiceNumber: input.invoiceSnapshot.invoiceNumber,
    invoiceIssuedAt: input.invoiceSnapshot.issuedAt,
    saleId: input.saleId,
    returnId: input.returnId,
    returnNumber: input.returnNumber,
    reason: input.reason,
    seller: input.invoiceSnapshot.seller,
    customer: input.invoiceSnapshot.customer,
    items: input.items.map((item) => ({
      saleItemId: item.saleItemId,
      name: item.name,
      sku: item.sku,
      barcode: item.barcode,
      hsnCode: item.hsnCode,
      unit: item.unit,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      grossAmount: item.grossAmount,
      discountAmount: item.discountAmount,
      netAmount: item.netAmount,
      taxCategory: item.taxCategory,
      taxRateBps: item.taxRateBps,
      taxAmount: item.taxAmount,
      lineTotal: item.lineTotal,
      disposition: item.disposition,
    })),
    subtotal: input.subtotal,
    discountTotal: input.discountTotal,
    taxTotal: input.taxTotal,
    total: input.total,
    pricesIncludeTax: input.invoiceSnapshot.pricesIncludeTax,
    refunds: input.refunds,
    notes: input.notes,
  });
}

export async function planRefunds(
  transaction: Parameters<typeof findPaymentsForRefund>[0],
  organizationId: string,
  saleId: string,
  refundTotal: string,
  refundDestination: 'ORIGINAL' | 'STORE_CREDIT' = 'ORIGINAL',
): Promise<
  Array<{
    originalPaymentId: string;
    method: PaymentMethod;
    amount: string;
    reference: string | null;
  }>
> {
  if (toDecimal(refundTotal).isZero()) {
    return [];
  }

  const payments = await findPaymentsForRefund(transaction, organizationId, saleId);
  const refundablePayments = payments.map((payment) => ({
    id: payment.id,
    method: payment.method,
    amount: formatMoney(payment.amount),
    refundedAmount: formatMoney(
      payment.refunds.reduce(
        (total, refund) => total.plus(toDecimal(refund.amount)),
        new Decimal(0),
      ),
    ),
  }));

  try {
    const allocations = allocateRefundToPayments(refundTotal, refundablePayments);
    const references = new Map(payments.map((payment) => [payment.id, payment.reference]));

    return allocations.map((allocation) => ({
      originalPaymentId: allocation.originalPaymentId,
      method:
        refundDestination === 'STORE_CREDIT' || allocation.method === 'STORE_CREDIT'
          ? 'STORE_CREDIT'
          : allocation.method,
      amount: allocation.amount,
      reference: references.get(allocation.originalPaymentId) ?? null,
    }));
  } catch (error) {
    if (error instanceof RangeError) {
      throw new AppError(
        409,
        'CONFLICT',
        'The original payments do not have enough refundable balance for this return.',
      );
    }

    throw error;
  }
}

export async function finalizeApprovedReturn(
  transaction: Parameters<typeof findPaymentsForRefund>[0],
  tenant: TenantContext,
  actorUserId: string,
  sale: SaleDetailRow,
  input: {
    saleReturnId: string;
    returnNumber: string;
    reason: SaleReturnRow['reason'];
    refundDestination: 'ORIGINAL' | 'STORE_CREDIT';
    notes: string | null;
    currency: string;
    subtotal: string;
    discountTotal: string;
    taxTotal: string;
    total: string;
    items: FinalizeItem[];
    decisionIdempotencyKey: string;
    decisionRequestHash: string;
  },
): Promise<Awaited<ReturnType<typeof planRefunds>>> {
  const invoiceSnapshot = sale.invoice
    ? invoiceSnapshotSchema.parse(sale.invoice.snapshot)
    : undefined;

  if (!invoiceSnapshot) {
    throw new AppError(409, 'CONFLICT', 'The sale does not have an issued invoice.');
  }

  if (input.refundDestination === 'STORE_CREDIT' && !sale.customer) {
    throw new AppError(
      409,
      'CONFLICT',
      'Store credit can only be issued for a sale with a customer.',
    );
  }

  const refundPlan = await planRefunds(
    transaction,
    tenant.organizationId,
    sale.id,
    input.total,
    input.refundDestination,
  );

  const refundRows = refundPlan.map((refund) => ({
    id: randomUUID(),
    organizationId: tenant.organizationId,
    saleReturnId: input.saleReturnId,
    saleId: sale.id,
    originalPaymentId: refund.originalPaymentId,
    method: refund.method,
    amount: refund.amount,
    reference: refund.reference,
    createdByUserId: actorUserId,
  }));

  if (refundRows.length > 0) {
    await createRefunds(transaction, refundRows);
  }

  const storeCreditRefunds = refundRows.filter((refund) => refund.method === 'STORE_CREDIT');
  if (storeCreditRefunds.length > 0) {
    if (!sale.customer) {
      throw new AppError(
        409,
        'CONFLICT',
        'Store credit can only be issued for a sale with a customer.',
      );
    }

    await recordCreditMutations(transaction, {
      organizationId: tenant.organizationId,
      customerId: sale.customer.id,
      branchId: sale.branch.id,
      createdByUserId: actorUserId,
      mutations: storeCreditRefunds.map((refund) => ({
        type: 'ISSUE',
        amount: refund.amount,
        saleId: sale.id,
        saleReturnId: input.saleReturnId,
        refundId: refund.id,
        note: `Return ${input.returnNumber}`,
        field: 'refundDestination',
      })),
    });
  }

  const creditNoteAllocation = await allocateCreditNoteNumber(transaction, tenant.organizationId);
  const creditNoteNumber = sequenceNumber(
    creditNoteAllocation.prefix,
    creditNoteAllocation.sequence,
  );
  const issuedAt = new Date();

  const snapshot = buildCreditNoteSnapshot({
    creditNoteNumber,
    issuedAt,
    saleId: sale.id,
    returnId: input.saleReturnId,
    returnNumber: input.returnNumber,
    reason: input.reason,
    notes: input.notes,
    currency: input.currency,
    subtotal: input.subtotal,
    discountTotal: input.discountTotal,
    taxTotal: input.taxTotal,
    total: input.total,
    items: input.items,
    invoiceSnapshot,
    refunds: refundPlan.map((refund) => ({
      method: refund.method,
      amount: refund.amount,
      reference: refund.reference,
    })),
  });

  await createCreditNote(transaction, {
    organizationId: tenant.organizationId,
    saleId: sale.id,
    saleReturnId: input.saleReturnId,
    creditNoteNumber,
    sequence: creditNoteAllocation.sequence,
    currency: input.currency,
    snapshot,
    issuedAt,
  });

  for (const item of input.items) {
    if (item.disposition !== 'RESTOCK') {
      continue;
    }

    await createStockMovement(transaction, {
      organizationId: tenant.organizationId,
      branchId: sale.branch.id,
      productId: item.productId,
      type: 'RETURN',
      reason: 'CUSTOMER_RETURN',
      quantityDelta: item.quantity,
      note: `Customer return ${input.returnNumber}`,
      createdByUserId: actorUserId,
      saleReturnId: input.saleReturnId,
    });
  }

  await updateSaleReturnDecision(transaction, tenant.organizationId, input.saleReturnId, {
    status: 'COMPLETED',
    decidedByUserId: actorUserId,
    decisionIdempotencyKey: input.decisionIdempotencyKey,
    decisionRequestHash: input.decisionRequestHash,
    completedAt: issuedAt,
    rejectedAt: null,
    rejectionReason: null,
  });

  return refundPlan;
}

function auditReturnCompleted(
  transaction: Parameters<typeof findPaymentsForRefund>[0],
  tenant: TenantContext,
  actorUserId: string,
  input: {
    saleReturnId: string;
    returnNumber: string;
    saleId: string;
    invoiceNumber: string | null;
    reason: SaleReturnRow['reason'];
    total: string;
    items: FinalizeItem[];
    refundMethods: PaymentMethod[];
  },
  metadata: RequestMetadata,
): Promise<void> {
  const restockCount = input.items.filter((item) => item.disposition === 'RESTOCK').length;
  const writeOffCount = input.items.filter((item) => item.disposition === 'WRITE_OFF').length;

  return recordAudit(transaction, {
    action: AUDIT_ACTIONS.SALE_RETURN_COMPLETED,
    organizationId: tenant.organizationId,
    actorUserId,
    targetType: 'sale_return',
    targetId: input.saleReturnId,
    metadata: {
      returnNumber: input.returnNumber,
      saleId: input.saleId,
      invoiceNumber: input.invoiceNumber,
      reason: input.reason,
      total: input.total,
      itemCount: input.items.length,
      restockCount,
      writeOffCount,
      refundMethods: input.refundMethods,
    },
    ...auditFields(metadata),
  });
}

export async function getSaleReturns(
  tenant: TenantContext,
  query: {
    page: number;
    pageSize: number;
    saleId?: string | undefined;
    status?: 'PENDING_APPROVAL' | 'COMPLETED' | 'REJECTED' | undefined;
    from?: string | undefined;
    to?: string | undefined;
  },
): Promise<SaleReturnListResult> {
  const { items, total } = await listSaleReturns(prisma, tenant.organizationId, query);
  return {
    items: items.map(toSaleReturn),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getSaleReturn(
  tenant: TenantContext,
  saleReturnId: string,
): Promise<SaleReturn> {
  const saleReturn = await findSaleReturnById(prisma, tenant.organizationId, saleReturnId);
  if (!saleReturn) {
    throw new AppError(404, 'NOT_FOUND', 'Return not found.');
  }

  return toSaleReturn(saleReturn);
}

export async function getSaleReturnsForSale(
  tenant: TenantContext,
  saleId: string,
): Promise<SaleReturn[]> {
  const sale = await findSaleById(prisma, tenant.organizationId, saleId);
  if (!sale) {
    throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
  }

  const returns = await listReturnsForSale(prisma, tenant.organizationId, saleId);
  return returns.map(toSaleReturn);
}

export async function getSaleReturnable(
  tenant: TenantContext,
  saleId: string,
): Promise<SaleReturnable> {
  const sale = await findSaleById(prisma, tenant.organizationId, saleId);
  if (!sale) {
    throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
  }

  const [completedItems, pendingItems, returns] = await Promise.all([
    findCompletedReturnItemsForSale(prisma, tenant.organizationId, saleId),
    findPendingReturnItemsForSale(prisma, tenant.organizationId, saleId),
    listReturnsForSale(prisma, tenant.organizationId, saleId),
  ]);

  const completedByItem = accumulateCompleted(completedItems);
  const pendingByItem = accumulatePending(pendingItems);
  let refundedTotal = new Decimal(0);

  const items = sale.items.map((item) => {
    const completed = completedByItem.get(item.id) ?? emptyAccumulator();
    const pending = pendingByItem.get(item.id) ?? new Decimal(0);
    const returnable = Decimal.max(
      0,
      toDecimal(item.quantity).minus(completed.quantity).minus(pending),
    );
    refundedTotal = refundedTotal.plus(completed.total);

    return {
      saleItemId: item.id,
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      barcode: item.barcode,
      unit: item.unit,
      soldQuantity: formatQuantity(item.quantity),
      returnedQuantity: formatQuantity(completed.quantity),
      pendingQuantity: formatQuantity(pending),
      returnableQuantity: formatQuantity(returnable),
      unitPrice: formatMoney(item.unitPrice),
      lineTotal: formatMoney(item.lineTotal),
      taxCategory: item.taxCategory,
      taxRateBps: item.taxRateBps,
      refundedAmount: formatMoney(completed.total),
      refundableAmount: formatMoney(
        Decimal.max(0, toDecimal(item.lineTotal).minus(completed.total)),
      ),
    };
  });

  return saleReturnableSchema.parse({
    sale: {
      id: sale.id,
      invoiceNumber: sale.invoice?.invoiceNumber ?? null,
      status: sale.status,
      currency: sale.currency,
      total: formatMoney(sale.total),
      refundedTotal: formatMoney(refundedTotal),
      refundableTotal: formatMoney(Decimal.max(0, toDecimal(sale.total).minus(refundedTotal))),
      completedAt: sale.completedAt.toISOString(),
      branch: sale.branch,
      customer: sale.customer
        ? {
            id: sale.customer.id,
            name: sale.customer.name,
            phone: sale.customer.phone,
            gstin: sale.customer.gstin,
          }
        : null,
    },
    items,
    returns: returns.map(toSaleReturn),
  });
}

export async function createSaleReturn(
  tenant: TenantContext,
  actorUserId: string,
  saleId: string,
  idempotencyKey: string,
  input: CreateSaleReturnRequest,
  metadata: RequestMetadata,
): Promise<SaleReturnResult> {
  const requestHash = hashCreateRequest(saleId, input);
  const existing = await findSaleReturnByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );

  if (existing) {
    return replayReturn(existing, requestHash);
  }

  const autoApprove = hasPermission(tenant.permissions, 'sale:refund');

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:sale-return:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findSaleReturnByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayReturn(duplicate, requestHash);
        }

        const lockedSale = await lockSaleRow(transaction, tenant.organizationId, saleId);
        if (!lockedSale) {
          throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
        }
        if (lockedSale.status !== 'COMPLETED') {
          throw new AppError(409, 'CONFLICT', 'Only completed sales can be returned.');
        }

        const pending = await findPendingReturnForSale(transaction, tenant.organizationId, saleId);
        if (pending) {
          throw new AppError(
            409,
            'CONFLICT',
            `Return ${pending.returnNumber} is still awaiting approval for this sale.`,
          );
        }

        const sale = await findSaleById(transaction, tenant.organizationId, saleId);
        if (!sale) {
          throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
        }
        if (input.refundDestination === 'STORE_CREDIT' && !sale.customer) {
          throw new AppError(
            409,
            'CONFLICT',
            'Store credit can only be issued for a sale with a customer.',
          );
        }

        const completedItems = await findCompletedReturnItemsForSale(
          transaction,
          tenant.organizationId,
          saleId,
        );
        const completedByItem = accumulateCompleted(completedItems);
        const plans = buildLinePlans(sale, input, completedByItem);
        const totals = calculateReturnTotals(plans.map((plan) => plan.amounts));
        const returnSequence = await allocateReturnNumber(transaction, tenant.organizationId);
        const returnNumber = sequenceNumber('RET', returnSequence);
        const saleReturnId = randomUUID();

        await insertSaleReturn(transaction, {
          id: saleReturnId,
          organizationId: tenant.organizationId,
          saleId,
          branchId: sale.branch.id,
          returnNumber,
          sequence: returnSequence,
          status: 'PENDING_APPROVAL',
          currency: sale.currency,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          reason: input.reason,
          refundDestination: input.refundDestination,
          notes: optionalText(input.notes),
          idempotencyKey,
          requestHash,
          requestedByUserId: actorUserId,
        });

        await createSaleReturnItems(
          transaction,
          plans.map((plan) => ({
            organizationId: tenant.organizationId,
            saleReturnId,
            saleItemId: plan.saleItem.id,
            productId: plan.saleItem.productId,
            name: plan.saleItem.name,
            sku: plan.saleItem.sku,
            barcode: plan.saleItem.barcode,
            unit: plan.saleItem.unit,
            quantity: plan.quantity,
            unitPrice: formatMoney(plan.saleItem.unitPrice),
            grossAmount: plan.amounts.grossAmount,
            discountAmount: plan.amounts.discountAmount,
            netAmount: plan.amounts.netAmount,
            taxCategory: plan.saleItem.taxCategory,
            taxRateBps: plan.saleItem.taxRateBps,
            taxAmount: plan.amounts.taxAmount,
            lineTotal: plan.amounts.lineTotal,
            disposition: plan.disposition,
          })),
        );

        const finalizeItems: FinalizeItem[] = plans.map((plan) => ({
          saleItemId: plan.saleItem.id,
          productId: plan.saleItem.productId,
          name: plan.saleItem.name,
          sku: plan.saleItem.sku,
          barcode: plan.saleItem.barcode,
          hsnCode: plan.saleItem.hsnCode,
          unit: plan.saleItem.unit,
          quantity: plan.quantity,
          unitPrice: formatMoney(plan.saleItem.unitPrice),
          grossAmount: plan.amounts.grossAmount,
          discountAmount: plan.amounts.discountAmount,
          netAmount: plan.amounts.netAmount,
          taxCategory: plan.saleItem.taxCategory,
          taxRateBps: plan.saleItem.taxRateBps,
          taxAmount: plan.amounts.taxAmount,
          lineTotal: plan.amounts.lineTotal,
          disposition: plan.disposition,
        }));

        if (autoApprove) {
          const refundPlan = await finalizeApprovedReturn(transaction, tenant, actorUserId, sale, {
            saleReturnId,
            returnNumber,
            reason: input.reason,
            refundDestination: input.refundDestination,
            notes: optionalText(input.notes),
            currency: sale.currency,
            subtotal: totals.subtotal,
            discountTotal: totals.discountTotal,
            taxTotal: totals.taxTotal,
            total: totals.total,
            items: finalizeItems,
            decisionIdempotencyKey: idempotencyKey,
            decisionRequestHash: requestHash,
          });

          await auditReturnCompleted(
            transaction,
            tenant,
            actorUserId,
            {
              saleReturnId,
              returnNumber,
              saleId,
              invoiceNumber: sale.invoice?.invoiceNumber ?? null,
              reason: input.reason,
              total: totals.total,
              items: finalizeItems,
              refundMethods: refundPlan.map((refund) => refund.method),
            },
            metadata,
          );
        } else {
          await recordAudit(transaction, {
            action: AUDIT_ACTIONS.SALE_RETURN_REQUESTED,
            organizationId: tenant.organizationId,
            actorUserId,
            targetType: 'sale_return',
            targetId: saleReturnId,
            metadata: {
              returnNumber,
              saleId,
              invoiceNumber: sale.invoice?.invoiceNumber ?? null,
              reason: input.reason,
              total: totals.total,
              itemCount: finalizeItems.length,
            },
            ...auditFields(metadata),
          });
        }

        const created = await findSaleReturnById(transaction, tenant.organizationId, saleReturnId);
        if (!created) {
          throw new Error('Created sale return could not be loaded.');
        }

        return { saleReturn: toSaleReturn(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findSaleReturnByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayReturn(replay, requestHash);
      }

      if (isUniqueConstraintOn(error, 'sale_returns_one_pending_per_sale')) {
        throw new AppError(409, 'CONFLICT', 'This sale already has a return awaiting approval.');
      }
    }

    throw error;
  }
}

export async function approveSaleReturn(
  tenant: TenantContext,
  actorUserId: string,
  saleReturnId: string,
  idempotencyKey: string,
  metadata: RequestMetadata,
): Promise<SaleReturnResult> {
  const requestHash = hashApproveRequest();
  const existing = await findSaleReturnByDecisionKey(prisma, tenant.organizationId, idempotencyKey);
  if (existing) {
    return replayDecision(existing, requestHash, 'COMPLETED');
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:sale-return-decision:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findSaleReturnByDecisionKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayDecision(duplicate, requestHash, 'COMPLETED');
        }

        const lockedReturn = await lockSaleReturnRow(
          transaction,
          tenant.organizationId,
          saleReturnId,
        );
        if (!lockedReturn) {
          throw new AppError(404, 'NOT_FOUND', 'Return not found.');
        }
        if (lockedReturn.status !== 'PENDING_APPROVAL') {
          throw new AppError(409, 'CONFLICT', 'This return has already been decided.');
        }

        const lockedSale = await lockSaleRow(
          transaction,
          tenant.organizationId,
          (await findSaleReturnById(transaction, tenant.organizationId, saleReturnId))?.saleId ??
            '',
        );
        if (!lockedSale) {
          throw new AppError(409, 'CONFLICT', 'The original sale no longer exists.');
        }
        if (lockedSale.status !== 'COMPLETED') {
          throw new AppError(409, 'CONFLICT', 'Only completed sales can be refunded.');
        }

        const saleReturn = await findSaleReturnById(
          transaction,
          tenant.organizationId,
          saleReturnId,
        );
        if (!saleReturn) {
          throw new AppError(404, 'NOT_FOUND', 'Return not found.');
        }

        const sale = await findSaleById(transaction, tenant.organizationId, saleReturn.saleId);
        if (!sale) {
          throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
        }

        const completedItems = await findCompletedReturnItemsForSale(
          transaction,
          tenant.organizationId,
          saleReturn.saleId,
        );
        assertReturnStillAvailable(saleReturn.items, sale, accumulateCompleted(completedItems));

        const saleItemsById = new Map(sale.items.map((saleItem) => [saleItem.id, saleItem]));
        const finalizeItems: FinalizeItem[] = saleReturn.items.map((item) => ({
          saleItemId: item.saleItemId,
          productId: item.productId,
          name: item.name,
          sku: item.sku,
          barcode: item.barcode,
          hsnCode: saleItemsById.get(item.saleItemId)?.hsnCode ?? null,
          unit: item.unit,
          quantity: formatQuantity(item.quantity),
          unitPrice: formatMoney(item.unitPrice),
          grossAmount: formatMoney(item.grossAmount),
          discountAmount: formatMoney(item.discountAmount),
          netAmount: formatMoney(item.netAmount),
          taxCategory: item.taxCategory,
          taxRateBps: item.taxRateBps,
          taxAmount: formatMoney(item.taxAmount),
          lineTotal: formatMoney(item.lineTotal),
          disposition: item.disposition,
        }));

        const refundPlan = await finalizeApprovedReturn(transaction, tenant, actorUserId, sale, {
          saleReturnId,
          returnNumber: saleReturn.returnNumber,
          reason: saleReturn.reason,
          refundDestination: saleReturn.refundDestination,
          notes: saleReturn.notes,
          currency: saleReturn.currency,
          subtotal: formatMoney(saleReturn.subtotal),
          discountTotal: formatMoney(saleReturn.discountTotal),
          taxTotal: formatMoney(saleReturn.taxTotal),
          total: formatMoney(saleReturn.total),
          items: finalizeItems,
          decisionIdempotencyKey: idempotencyKey,
          decisionRequestHash: requestHash,
        });

        await auditReturnCompleted(
          transaction,
          tenant,
          actorUserId,
          {
            saleReturnId,
            returnNumber: saleReturn.returnNumber,
            saleId: saleReturn.saleId,
            invoiceNumber: saleReturn.sale.invoice?.invoiceNumber ?? null,
            reason: saleReturn.reason,
            total: formatMoney(saleReturn.total),
            items: finalizeItems,
            refundMethods: refundPlan.map((refund) => refund.method),
          },
          metadata,
        );

        const completed = await findSaleReturnById(
          transaction,
          tenant.organizationId,
          saleReturnId,
        );
        if (!completed) {
          throw new Error('Approved sale return could not be loaded.');
        }

        return { saleReturn: toSaleReturn(completed), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findSaleReturnByDecisionKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayDecision(replay, requestHash, 'COMPLETED');
      }
    }

    throw error;
  }
}

export async function rejectSaleReturn(
  tenant: TenantContext,
  actorUserId: string,
  saleReturnId: string,
  idempotencyKey: string,
  input: RejectSaleReturnRequest,
  metadata: RequestMetadata,
): Promise<SaleReturnResult> {
  const requestHash = hashRejectRequest(input);
  const existing = await findSaleReturnByDecisionKey(prisma, tenant.organizationId, idempotencyKey);
  if (existing) {
    return replayDecision(existing, requestHash, 'REJECTED');
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:sale-return-decision:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findSaleReturnByDecisionKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayDecision(duplicate, requestHash, 'REJECTED');
        }

        const lockedReturn = await lockSaleReturnRow(
          transaction,
          tenant.organizationId,
          saleReturnId,
        );
        if (!lockedReturn) {
          throw new AppError(404, 'NOT_FOUND', 'Return not found.');
        }
        if (lockedReturn.status !== 'PENDING_APPROVAL') {
          throw new AppError(409, 'CONFLICT', 'This return has already been decided.');
        }

        const rejectedAt = new Date();
        await updateSaleReturnDecision(transaction, tenant.organizationId, saleReturnId, {
          status: 'REJECTED',
          decidedByUserId: actorUserId,
          decisionIdempotencyKey: idempotencyKey,
          decisionRequestHash: requestHash,
          completedAt: null,
          rejectedAt,
          rejectionReason: input.reason,
        });

        const saleReturn = await findSaleReturnById(
          transaction,
          tenant.organizationId,
          saleReturnId,
        );
        if (!saleReturn) {
          throw new Error('Rejected sale return could not be loaded.');
        }

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.SALE_RETURN_REJECTED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'sale_return',
          targetId: saleReturnId,
          metadata: {
            returnNumber: saleReturn.returnNumber,
            saleId: saleReturn.saleId,
            reason: saleReturn.reason,
            rejectionReason: input.reason,
          },
          ...auditFields(metadata),
        });

        return { saleReturn: toSaleReturn(saleReturn), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findSaleReturnByDecisionKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayDecision(replay, requestHash, 'REJECTED');
      }
    }

    throw error;
  }
}

export async function getCreditNote(
  tenant: TenantContext,
  saleReturnId: string,
): Promise<CreditNote> {
  const creditNote = await findCreditNoteByReturnId(prisma, tenant.organizationId, saleReturnId);
  if (!creditNote) {
    throw new AppError(404, 'NOT_FOUND', 'Credit note not found.');
  }

  return toCreditNote(creditNote);
}
