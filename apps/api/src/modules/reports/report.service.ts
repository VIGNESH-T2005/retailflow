import {
  dayCloseSchema,
  dayCloseSummarySchema,
  dayReportSchema,
  formatMoney,
  formatQuantity,
  type CreateDayCloseRequest,
  type DayClose,
  type DayCloseListQuery,
  type DayCloseSummary,
  type DayReport,
  type DayReportQuery,
  type ReportExportQuery,
} from '@retailflow/contracts';
import { Decimal } from 'decimal.js';
import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { businessDayRange, todayBusinessDate } from '../../lib/business-time.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import {
  allocateDayCloseNumber,
  createDayClose,
  findDayCloseById,
  findDayCloseByIdempotencyKey,
  findDayCloseForBranchDate,
  listDayCloses,
  type CreateDayCloseData,
  type DayCloseRow,
  type DayCloseSummaryRow,
} from './day-close.repository.js';
import {
  countPendingReturns,
  findReportBranch,
  findReportExchanges,
  findReportExpenses,
  findReportReturns,
  findReportSales,
  findReportVoids,
  findSalesExportRows,
} from './report.repository.js';

type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'STORE_CREDIT';
type GstScheme = 'INTRA_STATE' | 'INTER_STATE';

const PAYMENT_METHODS: readonly PaymentMethod[] = ['CASH', 'UPI', 'CARD', 'STORE_CREDIT'];

interface TenderTotals {
  captured: Decimal;
  refunded: Decimal;
}

interface TaxBucket {
  taxRateBps: number;
  scheme: GstScheme;
  taxable: Decimal;
  tax: Decimal;
}

interface ComputedReport {
  businessDate: string;
  timezone: string;
  currency: string;
  branch: { id: string; name: string; code: string } | null;
  sales: {
    billCount: number;
    itemCount: Decimal;
    grossAmount: Decimal;
    discountTotal: Decimal;
    netAmount: Decimal;
    taxTotal: Decimal;
    total: Decimal;
  };
  returns: {
    count: number;
    total: Decimal;
    taxTotal: Decimal;
    refundTotal: Decimal;
  };
  voids: {
    count: number;
    total: Decimal;
    taxTotal: Decimal;
    refundTotal: Decimal;
  };
  exchanges: {
    count: number;
    returnTotal: Decimal;
    replacementTotal: Decimal;
    customerPaymentTotal: Decimal;
    storeRefundTotal: Decimal;
  };
  expenses: {
    count: number;
    total: Decimal;
    cashTotal: Decimal;
  };
  netSales: Decimal;
  tenders: Map<PaymentMethod, TenderTotals>;
  taxes: TaxBucket[];
  pendingReturnCount: number;
}

interface ReplayResult<T> {
  value: T;
  replay: boolean;
}

function amount(value: Decimal.Value | { toString(): string }): Decimal {
  return new Decimal(value.toString());
}

function addTax(
  buckets: Map<string, TaxBucket>,
  taxRateBps: number,
  scheme: GstScheme,
  taxable: Decimal.Value | { toString(): string },
  tax: Decimal.Value | { toString(): string },
  sign: 1 | -1,
): void {
  const key = `${taxRateBps}:${scheme}`;
  const bucket = buckets.get(key) ?? {
    taxRateBps,
    scheme,
    taxable: new Decimal(0),
    tax: new Decimal(0),
  };

  bucket.taxable = bucket.taxable.plus(amount(taxable).times(sign));
  bucket.tax = bucket.tax.plus(amount(tax).times(sign));
  buckets.set(key, bucket);
}

function snapshotScheme(snapshot: unknown): GstScheme {
  if (typeof snapshot === 'object' && snapshot !== null && 'gstScheme' in snapshot) {
    const scheme = (snapshot as { gstScheme?: unknown }).gstScheme;

    if (scheme === 'INTER_STATE') {
      return 'INTER_STATE';
    }
  }

  return 'INTRA_STATE';
}

function tenderBucket(
  tenders: Map<PaymentMethod, TenderTotals>,
  method: PaymentMethod,
): TenderTotals {
  const bucket = tenders.get(method);

  if (!bucket) {
    throw new Error(`Tender ${method} is not tracked.`);
  }

  return bucket;
}

async function computeReportTotals(
  database: Prisma.TransactionClient,
  organizationId: string,
  timezone: string,
  currency: string,
  dateKey: string,
  branch: { id: string; name: string; code: string } | null,
  range: { start: Date; end: Date },
): Promise<ComputedReport> {
  const branchId = branch?.id;
  const [sales, returns, voids, exchanges, expenses, pendingReturnCount] = await Promise.all([
    findReportSales(database, organizationId, range, branchId),
    findReportReturns(database, organizationId, range, branchId),
    findReportVoids(database, organizationId, range, branchId),
    findReportExchanges(database, organizationId, range, branchId),
    findReportExpenses(database, organizationId, dateKey, branchId),
    countPendingReturns(database, organizationId, branchId),
  ]);

  const tenders = new Map<PaymentMethod, TenderTotals>(
    PAYMENT_METHODS.map((method) => [
      method,
      { captured: new Decimal(0), refunded: new Decimal(0) },
    ]),
  );
  const taxBuckets = new Map<string, TaxBucket>();

  const salesTotals = {
    billCount: sales.length,
    itemCount: new Decimal(0),
    grossAmount: new Decimal(0),
    discountTotal: new Decimal(0),
    netAmount: new Decimal(0),
    taxTotal: new Decimal(0),
    total: new Decimal(0),
  };

  for (const sale of sales) {
    const scheme = snapshotScheme(sale.invoice?.snapshot);

    salesTotals.itemCount = sale.items.reduce(
      (total, item) => total.plus(amount(item.quantity)),
      salesTotals.itemCount,
    );
    salesTotals.grossAmount = salesTotals.grossAmount
      .plus(amount(sale.subtotal))
      .plus(amount(sale.discountTotal));
    salesTotals.discountTotal = salesTotals.discountTotal.plus(amount(sale.discountTotal));
    salesTotals.netAmount = salesTotals.netAmount.plus(amount(sale.subtotal));
    salesTotals.taxTotal = salesTotals.taxTotal.plus(amount(sale.taxTotal));
    salesTotals.total = salesTotals.total.plus(amount(sale.total));

    for (const item of sale.items) {
      addTax(taxBuckets, item.taxRateBps, scheme, item.netAmount, item.taxAmount, 1);
    }

    for (const payment of sale.payments) {
      tenderBucket(tenders, payment.method).captured = tenderBucket(
        tenders,
        payment.method,
      ).captured.plus(amount(payment.amount));
    }
  }

  const returnTotals = {
    count: returns.length,
    total: new Decimal(0),
    taxTotal: new Decimal(0),
    refundTotal: new Decimal(0),
  };

  for (const saleReturn of returns) {
    const scheme = snapshotScheme(saleReturn.creditNote?.snapshot);

    returnTotals.total = returnTotals.total.plus(amount(saleReturn.total));
    returnTotals.taxTotal = returnTotals.taxTotal.plus(amount(saleReturn.taxTotal));

    for (const item of saleReturn.items) {
      addTax(taxBuckets, item.taxRateBps, scheme, item.netAmount, item.taxAmount, -1);
    }

    for (const refund of saleReturn.refunds) {
      returnTotals.refundTotal = returnTotals.refundTotal.plus(amount(refund.amount));
      tenderBucket(tenders, refund.method).refunded = tenderBucket(
        tenders,
        refund.method,
      ).refunded.plus(amount(refund.amount));
    }
  }

  const voidTotals = {
    count: voids.length,
    total: new Decimal(0),
    taxTotal: new Decimal(0),
    refundTotal: new Decimal(0),
  };

  for (const saleVoid of voids) {
    const scheme = snapshotScheme(saleVoid.sale.invoice?.snapshot);

    voidTotals.total = voidTotals.total.plus(amount(saleVoid.total));
    voidTotals.taxTotal = voidTotals.taxTotal.plus(amount(saleVoid.taxTotal));

    for (const item of saleVoid.sale.items) {
      addTax(taxBuckets, item.taxRateBps, scheme, item.netAmount, item.taxAmount, -1);
    }

    for (const refund of saleVoid.refunds) {
      voidTotals.refundTotal = voidTotals.refundTotal.plus(amount(refund.amount));
      tenderBucket(tenders, refund.method).refunded = tenderBucket(
        tenders,
        refund.method,
      ).refunded.plus(amount(refund.amount));
    }
  }

  const exchangeTotals = {
    count: exchanges.length,
    returnTotal: new Decimal(0),
    replacementTotal: new Decimal(0),
    customerPaymentTotal: new Decimal(0),
    storeRefundTotal: new Decimal(0),
  };

  for (const exchange of exchanges) {
    exchangeTotals.returnTotal = exchangeTotals.returnTotal.plus(amount(exchange.returnTotal));
    exchangeTotals.replacementTotal = exchangeTotals.replacementTotal.plus(
      amount(exchange.replacementTotal),
    );
    exchangeTotals.customerPaymentTotal = exchangeTotals.customerPaymentTotal.plus(
      amount(exchange.customerPaymentTotal),
    );
    exchangeTotals.storeRefundTotal = exchangeTotals.storeRefundTotal.plus(
      amount(exchange.storeRefundTotal),
    );
  }

  const expenseTotals = {
    count: expenses.length,
    total: expenses.reduce((sum, expense) => sum.plus(amount(expense.amount)), new Decimal(0)),
    cashTotal: expenses
      .filter((expense) => expense.method === 'CASH')
      .reduce((sum, expense) => sum.plus(amount(expense.amount)), new Decimal(0)),
  };

  const taxes = [...taxBuckets.values()]
    .filter((bucket) => !bucket.taxable.isZero() || !bucket.tax.isZero())
    .sort(
      (left, right) =>
        left.taxRateBps - right.taxRateBps || left.scheme.localeCompare(right.scheme),
    );

  return {
    businessDate: dateKey,
    timezone,
    currency,
    branch,
    sales: salesTotals,
    returns: returnTotals,
    voids: voidTotals,
    exchanges: exchangeTotals,
    expenses: expenseTotals,
    netSales: salesTotals.total.minus(returnTotals.total).minus(voidTotals.total),
    tenders,
    taxes,
    pendingReturnCount,
  };
}

function taxRow(bucket: TaxBucket) {
  const cgst =
    bucket.scheme === 'INTRA_STATE' ? bucket.tax.dividedBy(2).toDecimalPlaces(4) : new Decimal(0);
  const sgst = bucket.scheme === 'INTRA_STATE' ? bucket.tax.minus(cgst) : new Decimal(0);
  const igst = bucket.scheme === 'INTER_STATE' ? bucket.tax : new Decimal(0);

  return {
    taxRateBps: bucket.taxRateBps,
    scheme: bucket.scheme,
    taxableAmount: formatMoney(bucket.taxable),
    taxAmount: formatMoney(bucket.tax),
    cgst: formatMoney(cgst),
    sgst: formatMoney(sgst),
    igst: formatMoney(igst),
  };
}

function toDayReport(computed: ComputedReport, generatedAt: Date): DayReport {
  return dayReportSchema.parse({
    businessDate: computed.businessDate,
    timezone: computed.timezone,
    currency: computed.currency,
    generatedAt: generatedAt.toISOString(),
    branch: computed.branch,
    sales: {
      billCount: computed.sales.billCount,
      itemCount: formatQuantity(computed.sales.itemCount),
      grossAmount: formatMoney(computed.sales.grossAmount),
      discountTotal: formatMoney(computed.sales.discountTotal),
      netAmount: formatMoney(computed.sales.netAmount),
      taxTotal: formatMoney(computed.sales.taxTotal),
      total: formatMoney(computed.sales.total),
    },
    returns: {
      count: computed.returns.count,
      total: formatMoney(computed.returns.total),
      taxTotal: formatMoney(computed.returns.taxTotal),
      refundTotal: formatMoney(computed.returns.refundTotal),
    },
    voids: {
      count: computed.voids.count,
      total: formatMoney(computed.voids.total),
      taxTotal: formatMoney(computed.voids.taxTotal),
      refundTotal: formatMoney(computed.voids.refundTotal),
    },
    exchanges: {
      count: computed.exchanges.count,
      returnTotal: formatMoney(computed.exchanges.returnTotal),
      replacementTotal: formatMoney(computed.exchanges.replacementTotal),
      customerPaymentTotal: formatMoney(computed.exchanges.customerPaymentTotal),
      storeRefundTotal: formatMoney(computed.exchanges.storeRefundTotal),
    },
    expenses: {
      count: computed.expenses.count,
      total: formatMoney(computed.expenses.total),
      cashTotal: formatMoney(computed.expenses.cashTotal),
    },
    netSales: formatMoney(computed.netSales),
    tenders: PAYMENT_METHODS.map((method) => {
      const bucket = tenderBucket(computed.tenders, method);

      return {
        method,
        captured: formatMoney(bucket.captured),
        refunded: formatMoney(bucket.refunded),
        net: formatMoney(bucket.captured.minus(bucket.refunded)),
      };
    }),
    taxes: computed.taxes.map(taxRow),
    pendingReturnCount: computed.pendingReturnCount,
  });
}

async function loadOrganization(organizationId: string) {
  const organization = await findOrganizationById(prisma, organizationId);

  if (!organization) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  return organization;
}

export async function getDayReport(
  tenant: TenantContext,
  query: DayReportQuery,
): Promise<DayReport> {
  const organization = await loadOrganization(tenant.organizationId);
  const businessDate = query.date ?? todayBusinessDate(organization.timezone);
  const branch = query.branchId
    ? await findReportBranch(prisma, tenant.organizationId, query.branchId)
    : null;

  if (query.branchId && !branch) {
    throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
  }

  const range = businessDayRange(businessDate, organization.timezone);
  const computed = await computeReportTotals(
    prisma,
    tenant.organizationId,
    organization.timezone,
    organization.currency,
    businessDate,
    branch,
    range,
  );

  return toDayReport(computed, new Date());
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

function optionalText(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function databaseDateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toDayCloseSummary(row: DayCloseSummaryRow): DayCloseSummary {
  return dayCloseSummarySchema.parse({
    id: row.id,
    closeNumber: row.closeNumber,
    branch: row.branch,
    businessDate: databaseDateKey(row.businessDate),
    currency: row.currency,
    billCount: row.billCount,
    salesTotal: formatMoney(row.salesTotal),
    returnsTotal: formatMoney(row.returnsTotal),
    voidsTotal: formatMoney(row.voidsTotal),
    netSales: formatMoney(row.netSales),
    expectedCash: formatMoney(row.expectedCash),
    countedCash: formatMoney(row.countedCash),
    cashVariance: formatMoney(row.cashVariance),
    notes: row.notes,
    closedBy: row.closedBy,
    closedAt: row.closedAt.toISOString(),
  });
}

function toDayClose(row: DayCloseRow): DayClose {
  return dayCloseSchema.parse({
    ...toDayCloseSummary(row),
    report: dayReportSchema.parse(row.snapshot),
  });
}

function replayDayClose(
  existing: NonNullable<Awaited<ReturnType<typeof findDayCloseByIdempotencyKey>>>,
  requestHash: string,
): ReplayResult<DayClose> {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different day close request.',
    );
  }

  return { value: toDayClose(existing), replay: true };
}

export async function createDayCloseRecord(
  tenant: TenantContext,
  actorUserId: string,
  idempotencyKey: string,
  input: CreateDayCloseRequest,
  metadata: RequestMetadata,
): Promise<ReplayResult<DayClose>> {
  const requestHash = hashRequest({
    branchId: input.branchId,
    businessDate: input.businessDate,
    countedCash: input.countedCash,
    notes: input.notes ?? null,
  });
  const existing = await findDayCloseByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );
  if (existing) {
    return replayDayClose(existing, requestHash);
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${`${tenant.organizationId}:day-close:${idempotencyKey}`}, 0)
        )::text AS "lock"
      `;

      const duplicate = await findDayCloseByIdempotencyKey(
        transaction,
        tenant.organizationId,
        idempotencyKey,
      );
      if (duplicate) {
        return replayDayClose(duplicate, requestHash);
      }

      const organization = await findOrganizationById(transaction, tenant.organizationId);
      if (!organization) {
        throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
      }

      const branch = await findReportBranch(transaction, tenant.organizationId, input.branchId);
      if (!branch) {
        throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
      }

      const today = todayBusinessDate(organization.timezone);
      if (input.businessDate > today) {
        throw new AppError(400, 'VALIDATION_ERROR', 'A future business date cannot be closed.', [
          { field: 'businessDate', code: 'INVALID', message: 'Choose today or an earlier date.' },
        ]);
      }

      const businessDate = new Date(`${input.businessDate}T00:00:00.000Z`);
      const alreadyClosed = await findDayCloseForBranchDate(
        transaction,
        tenant.organizationId,
        branch.id,
        businessDate,
      );
      if (alreadyClosed) {
        throw new AppError(
          409,
          'CONFLICT',
          `Business date ${input.businessDate} is already closed as ${alreadyClosed.closeNumber}.`,
        );
      }

      const range = businessDayRange(input.businessDate, organization.timezone);
      const computed = await computeReportTotals(
        transaction,
        tenant.organizationId,
        organization.timezone,
        organization.currency,
        input.businessDate,
        branch,
        range,
      );
      const report = toDayReport(computed, new Date());
      const expectedCash = tenderBucket(computed.tenders, 'CASH')
        .captured.minus(tenderBucket(computed.tenders, 'CASH').refunded)
        .minus(computed.expenses.cashTotal);
      const countedCash = amount(input.countedCash);
      const sequence = await allocateDayCloseNumber(transaction, tenant.organizationId);
      const closeNumber = `DC-${String(sequence).padStart(6, '0')}`;
      const closedAt = new Date();
      const data: CreateDayCloseData = {
        id: randomUUID(),
        organizationId: tenant.organizationId,
        branchId: branch.id,
        closeNumber,
        sequence,
        businessDate,
        currency: organization.currency,
        timezone: organization.timezone,
        billCount: computed.sales.billCount,
        salesTotal: formatMoney(computed.sales.total),
        returnsTotal: formatMoney(computed.returns.total),
        voidsTotal: formatMoney(computed.voids.total),
        netSales: formatMoney(computed.netSales),
        expectedCash: formatMoney(expectedCash),
        countedCash: formatMoney(countedCash),
        cashVariance: formatMoney(countedCash.minus(expectedCash)),
        notes: optionalText(input.notes),
        snapshot: report,
        idempotencyKey,
        requestHash,
        closedByUserId: actorUserId,
        closedAt,
      };
      const created = await createDayClose(transaction, data);

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.REPORT_DAY_CLOSED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'day_close',
        targetId: created.id,
        metadata: {
          closeNumber,
          branchId: branch.id,
          branchCode: branch.code,
          businessDate: input.businessDate,
          billCount: computed.sales.billCount,
          salesTotal: data.salesTotal,
          returnsTotal: data.returnsTotal,
          voidsTotal: data.voidsTotal,
          netSales: data.netSales,
          expensesTotal: formatMoney(computed.expenses.total),
          cashExpensesTotal: formatMoney(computed.expenses.cashTotal),
          expectedCash: data.expectedCash,
          countedCash: data.countedCash,
          cashVariance: data.cashVariance,
        },
        ...auditFields(metadata),
      });

      return { value: toDayClose(created), replay: false };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findDayCloseByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayDayClose(replay, requestHash);
      }

      const existingClose = await findDayCloseForBranchDate(
        prisma,
        tenant.organizationId,
        input.branchId,
        new Date(`${input.businessDate}T00:00:00.000Z`),
      );
      if (existingClose) {
        throw new AppError(
          409,
          'CONFLICT',
          `Business date ${input.businessDate} is already closed as ${existingClose.closeNumber}.`,
        );
      }
    }

    throw error;
  }
}

export async function getDayCloses(
  tenant: TenantContext,
  query: DayCloseListQuery,
): Promise<DayCloseSummary[]> {
  if (query.branchId) {
    const branch = await findReportBranch(prisma, tenant.organizationId, query.branchId);
    if (!branch) {
      throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
    }
  }

  const rows = await listDayCloses(prisma, tenant.organizationId, {
    ...(query.branchId ? { branchId: query.branchId } : {}),
    ...(query.from ? { from: new Date(`${query.from}T00:00:00.000Z`) } : {}),
    ...(query.to ? { to: new Date(`${query.to}T00:00:00.000Z`) } : {}),
    limit: query.limit,
  });

  return rows.map(toDayCloseSummary);
}

export async function getDayClose(tenant: TenantContext, dayCloseId: string): Promise<DayClose> {
  const row = await findDayCloseById(prisma, tenant.organizationId, dayCloseId);
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Day close not found.');
  }

  return toDayClose(row);
}

function formatCsvDateTime(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const lookup = new Map(parts.map((part) => [part.type, part.value]));

  return `${lookup.get('year')}-${lookup.get('month')}-${lookup.get('day')} ${lookup.get('hour')}:${lookup.get('minute')}`;
}

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }

  return value;
}

function csvDocument(rows: string[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export interface CsvDownload {
  filename: string;
  content: string;
}

interface ExportScope {
  organization: NonNullable<Awaited<ReturnType<typeof findOrganizationById>>>;
  branch: { id: string; name: string; code: string } | null;
  range: { start: Date; end: Date };
  branchLabel: string;
  fileBranch: string;
}

async function resolveExportScope(
  tenant: TenantContext,
  query: ReportExportQuery,
): Promise<ExportScope> {
  const organization = await loadOrganization(tenant.organizationId);
  const branch = query.branchId
    ? await findReportBranch(prisma, tenant.organizationId, query.branchId)
    : null;

  if (query.branchId && !branch) {
    throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
  }

  const start = businessDayRange(query.from, organization.timezone).start;
  const end = businessDayRange(query.to, organization.timezone).end;

  return {
    organization,
    branch,
    range: { start, end },
    branchLabel: branch ? `${branch.name} (${branch.code})` : 'All branches',
    fileBranch: branch ? branch.code.toLowerCase() : 'all-branches',
  };
}

export async function exportSalesCsv(
  tenant: TenantContext,
  query: ReportExportQuery,
): Promise<CsvDownload> {
  const scope = await resolveExportScope(tenant, query);
  const sales = await findSalesExportRows(
    prisma,
    tenant.organizationId,
    scope.range,
    query.branchId,
  );
  const rows: string[][] = [
    [
      'Invoice',
      'Completed at',
      'Branch',
      'Cashier',
      'Customer',
      'Sale status',
      'SKU',
      'Product',
      'Quantity',
      'Unit',
      'Gross amount',
      'Discount',
      'Net amount',
      'GST rate %',
      'GST amount',
      'Line total',
    ],
  ];

  for (const sale of sales) {
    for (const item of sale.items) {
      rows.push([
        sale.invoice?.invoiceNumber ?? '',
        formatCsvDateTime(sale.completedAt, scope.organization.timezone),
        `${sale.branch.name} (${sale.branch.code})`,
        sale.createdBy.displayName,
        sale.customer?.name ?? 'Walk-in',
        sale.status,
        item.sku,
        item.name,
        formatQuantity(item.quantity),
        item.unit,
        formatMoney(item.grossAmount),
        formatMoney(item.discountAmount),
        formatMoney(item.netAmount),
        (item.taxRateBps / 100).toFixed(2),
        formatMoney(item.taxAmount),
        formatMoney(item.lineTotal),
      ]);
    }
  }

  return {
    filename: `sales-${query.from}_to_${query.to}-${scope.fileBranch}.csv`,
    content: csvDocument(rows),
  };
}

export async function exportGstCsv(
  tenant: TenantContext,
  query: ReportExportQuery,
): Promise<CsvDownload> {
  const scope = await resolveExportScope(tenant, query);
  const computed = await computeReportTotals(
    prisma,
    tenant.organizationId,
    scope.organization.timezone,
    scope.organization.currency,
    query.from,
    scope.branch,
    scope.range,
  );
  const rows: string[][] = [
    ['Branch', 'GST rate %', 'Scheme', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Tax total'],
  ];
  const totals = {
    taxable: new Decimal(0),
    cgst: new Decimal(0),
    sgst: new Decimal(0),
    igst: new Decimal(0),
    tax: new Decimal(0),
  };

  for (const bucket of computed.taxes) {
    const row = taxRow(bucket);
    rows.push([
      scope.branchLabel,
      (bucket.taxRateBps / 100).toFixed(2),
      bucket.scheme === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST',
      row.taxableAmount,
      row.cgst,
      row.sgst,
      row.igst,
      row.taxAmount,
    ]);
    totals.taxable = totals.taxable.plus(amount(row.taxableAmount));
    totals.cgst = totals.cgst.plus(amount(row.cgst));
    totals.sgst = totals.sgst.plus(amount(row.sgst));
    totals.igst = totals.igst.plus(amount(row.igst));
    totals.tax = totals.tax.plus(amount(row.taxAmount));
  }

  rows.push([
    'TOTAL',
    '',
    '',
    formatMoney(totals.taxable),
    formatMoney(totals.cgst),
    formatMoney(totals.sgst),
    formatMoney(totals.igst),
    formatMoney(totals.tax),
  ]);

  return {
    filename: `gst-summary-${query.from}_to_${query.to}-${scope.fileBranch}.csv`,
    content: csvDocument(rows),
  };
}
