import {
  creditNoteSnapshotSchema,
  formatMoney,
  formatQuantity,
  gstReturnPreviewSchema,
  gstReturnSchema,
  gstReturnSnapshotSchema,
  gstReturnSummarySchema,
  invoiceSnapshotSchema,
  type FileGstReturnRequest,
  type GstAmountSummary,
  type GstHsnRow,
  type GstPartySummary,
  type GstPeriodQuery,
  type GstRateRow,
  type GstReturn,
  type GstReturnListQuery,
  type GstReturnPreview,
  type GstReturnSnapshot,
  type GstReturnSummary,
} from '@retailflow/contracts';
import { Decimal } from 'decimal.js';
import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import {
  businessMonthRange,
  todayBusinessDate,
  type BusinessMonthRange,
} from '../../lib/business-time.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import { findReportBranch } from '../reports/report.repository.js';
import {
  allocateGstReturnNumber,
  createGstReturn,
  findGstCreditNotes,
  findGstInvoices,
  findGstReturnById,
  findGstReturnByIdempotencyKey,
  findGstReturnByPeriod,
  listGstReturns,
  type CreateGstReturnData,
  type GstReturnRow,
  type GstReturnSummaryRow,
  type GstReturnWithIdempotencyRow,
} from './gst.repository.js';

type GstScheme = 'INTRA_STATE' | 'INTER_STATE';

interface AmountBucket {
  taxable: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  tax: Decimal;
}

interface HsnBucket extends AmountBucket {
  quantity: Decimal;
}

interface PartyBucket extends AmountBucket {
  invoiceCount: number;
  creditNoteCount: number;
}

interface ComputedGst {
  invoiceCount: number;
  creditNoteCount: number;
  totals: AmountBucket;
  b2b: PartyBucket;
  b2c: PartyBucket;
  creditNotes: AmountBucket;
  creditNoteCountTotal: number;
  rates: Map<number, AmountBucket>;
  hsn: Map<string | null, HsnBucket>;
}

interface ReplayResult<T> {
  value: T;
  replay: boolean;
}

function emptyBucket(): AmountBucket {
  return {
    taxable: new Decimal(0),
    cgst: new Decimal(0),
    sgst: new Decimal(0),
    igst: new Decimal(0),
    tax: new Decimal(0),
  };
}

function emptyParty(): PartyBucket {
  return { ...emptyBucket(), invoiceCount: 0, creditNoteCount: 0 };
}

function emptyHsn(): HsnBucket {
  return { ...emptyBucket(), quantity: new Decimal(0) };
}

function amount(value: Decimal.Value | { toString(): string }): Decimal {
  return new Decimal(value.toString());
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

function snapshotHasGstin(snapshot: unknown): boolean {
  if (typeof snapshot !== 'object' || snapshot === null || !('customer' in snapshot)) {
    return false;
  }

  const customer = (snapshot as { customer?: { gstin?: unknown } | null }).customer;
  return typeof customer?.gstin === 'string' && customer.gstin.trim().length > 0;
}

function snapshotHsnCode(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function applySignedTax(
  bucket: AmountBucket,
  taxable: Decimal,
  tax: Decimal,
  scheme: GstScheme,
  sign: 1 | -1,
): void {
  const signedTaxable = taxable.times(sign);
  const signedTax = tax.times(sign);
  const cgst =
    scheme === 'INTRA_STATE' ? signedTax.dividedBy(2).toDecimalPlaces(4) : new Decimal(0);
  const sgst = scheme === 'INTRA_STATE' ? signedTax.minus(cgst) : new Decimal(0);
  const igst = scheme === 'INTER_STATE' ? signedTax : new Decimal(0);

  bucket.taxable = bucket.taxable.plus(signedTaxable);
  bucket.cgst = bucket.cgst.plus(cgst);
  bucket.sgst = bucket.sgst.plus(sgst);
  bucket.igst = bucket.igst.plus(igst);
  bucket.tax = bucket.tax.plus(signedTax);
}

function ensureRateBucket(rates: Map<number, AmountBucket>, taxRateBps: number): AmountBucket {
  const existing = rates.get(taxRateBps);
  if (existing) {
    return existing;
  }

  const bucket = emptyBucket();
  rates.set(taxRateBps, bucket);
  return bucket;
}

function ensureHsnBucket(hsn: Map<string | null, HsnBucket>, hsnCode: string | null): HsnBucket {
  const existing = hsn.get(hsnCode);
  if (existing) {
    return existing;
  }

  const bucket = emptyHsn();
  hsn.set(hsnCode, bucket);
  return bucket;
}

function hasAmounts(bucket: AmountBucket): boolean {
  return !(
    bucket.taxable.isZero() &&
    bucket.cgst.isZero() &&
    bucket.sgst.isZero() &&
    bucket.igst.isZero() &&
    bucket.tax.isZero()
  );
}

function amountSummary(bucket: AmountBucket): GstAmountSummary {
  return {
    taxableAmount: formatMoney(bucket.taxable),
    cgst: formatMoney(bucket.cgst),
    sgst: formatMoney(bucket.sgst),
    igst: formatMoney(bucket.igst),
    taxAmount: formatMoney(bucket.tax),
    invoiceValue: formatMoney(bucket.taxable.plus(bucket.tax)),
  };
}

function partySummary(bucket: PartyBucket): GstPartySummary {
  return {
    ...amountSummary(bucket),
    invoiceCount: bucket.invoiceCount,
    creditNoteCount: bucket.creditNoteCount,
  };
}

async function computeGst(
  database: Prisma.TransactionClient,
  organizationId: string,
  range: { start: Date; end: Date },
  branchId?: string,
): Promise<ComputedGst> {
  const [invoices, creditNotes] = await Promise.all([
    findGstInvoices(database, organizationId, range, branchId),
    findGstCreditNotes(database, organizationId, range, branchId),
  ]);

  const computed: ComputedGst = {
    invoiceCount: invoices.length,
    creditNoteCount: creditNotes.length,
    totals: emptyBucket(),
    b2b: emptyParty(),
    b2c: emptyParty(),
    creditNotes: emptyBucket(),
    creditNoteCountTotal: creditNotes.length,
    rates: new Map(),
    hsn: new Map(),
  };

  for (const invoice of invoices) {
    const snapshot = invoiceSnapshotSchema.parse(invoice.snapshot);
    const scheme = snapshotScheme(snapshot);
    const party = snapshotHasGstin(snapshot) ? computed.b2b : computed.b2c;
    party.invoiceCount += 1;

    for (const item of snapshot.items) {
      const taxable = amount(item.netAmount);
      const tax = amount(item.taxAmount);
      const hsnCode = snapshotHsnCode(item.hsnCode);
      const rateBucket = ensureRateBucket(computed.rates, item.taxRateBps);
      const hsnBucket = ensureHsnBucket(computed.hsn, hsnCode);

      applySignedTax(computed.totals, taxable, tax, scheme, 1);
      applySignedTax(party, taxable, tax, scheme, 1);
      applySignedTax(rateBucket, taxable, tax, scheme, 1);
      applySignedTax(hsnBucket, taxable, tax, scheme, 1);
      hsnBucket.quantity = hsnBucket.quantity.plus(amount(item.quantity));
    }
  }

  for (const creditNote of creditNotes) {
    const snapshot = creditNoteSnapshotSchema.parse(creditNote.snapshot);
    const scheme = snapshotScheme(snapshot);
    const party = snapshotHasGstin(snapshot) ? computed.b2b : computed.b2c;
    party.creditNoteCount += 1;

    for (const item of snapshot.items) {
      const taxable = amount(item.netAmount);
      const tax = amount(item.taxAmount);
      const hsnCode = snapshotHsnCode(item.hsnCode);
      const rateBucket = ensureRateBucket(computed.rates, item.taxRateBps);
      const hsnBucket = ensureHsnBucket(computed.hsn, hsnCode);

      applySignedTax(computed.totals, taxable, tax, scheme, -1);
      applySignedTax(party, taxable, tax, scheme, -1);
      applySignedTax(rateBucket, taxable, tax, scheme, -1);
      applySignedTax(hsnBucket, taxable, tax, scheme, -1);
      applySignedTax(computed.creditNotes, taxable, tax, scheme, -1);
      hsnBucket.quantity = hsnBucket.quantity.minus(amount(item.quantity));
    }
  }

  return computed;
}

function toSnapshot(
  organization: { currency: string; timezone: string },
  range: BusinessMonthRange,
  branch: { id: string; name: string; code: string } | null,
  computed: ComputedGst,
  generatedAt: Date,
): GstReturnSnapshot {
  const rates: GstRateRow[] = [...computed.rates.entries()]
    .filter(([, bucket]) => hasAmounts(bucket))
    .sort(([left], [right]) => left - right)
    .map(([taxRateBps, bucket]) => ({
      taxRateBps,
      taxableAmount: formatMoney(bucket.taxable),
      cgst: formatMoney(bucket.cgst),
      sgst: formatMoney(bucket.sgst),
      igst: formatMoney(bucket.igst),
      taxAmount: formatMoney(bucket.tax),
    }));

  const hsn: GstHsnRow[] = [...computed.hsn.entries()]
    .filter(([, bucket]) => hasAmounts(bucket) || !bucket.quantity.isZero())
    .sort(([left], [right]) => {
      if (left === right) {
        return 0;
      }
      if (left === null) {
        return 1;
      }
      if (right === null) {
        return -1;
      }
      return left.localeCompare(right);
    })
    .map(([hsnCode, bucket]) => ({
      hsnCode,
      quantity: formatQuantity(bucket.quantity),
      taxableAmount: formatMoney(bucket.taxable),
      cgst: formatMoney(bucket.cgst),
      sgst: formatMoney(bucket.sgst),
      igst: formatMoney(bucket.igst),
      taxAmount: formatMoney(bucket.tax),
    }));

  return gstReturnSnapshotSchema.parse({
    period: range.period,
    periodStart: range.periodStart,
    periodEnd: range.periodEnd,
    timezone: organization.timezone,
    currency: organization.currency,
    generatedAt: generatedAt.toISOString(),
    branch,
    invoiceCount: computed.invoiceCount,
    creditNoteCount: computed.creditNoteCount,
    totals: amountSummary(computed.totals),
    b2b: partySummary(computed.b2b),
    b2c: partySummary(computed.b2c),
    creditNotes: {
      ...amountSummary(computed.creditNotes),
      count: computed.creditNoteCountTotal,
    },
    rates,
    hsn,
  });
}

function databaseDateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toGstReturnSummary(row: GstReturnSummaryRow): GstReturnSummary {
  const periodStart = databaseDateKey(row.periodStart);

  return gstReturnSummarySchema.parse({
    id: row.id,
    returnNumber: row.returnNumber,
    period: periodStart.slice(0, 7),
    periodStart,
    periodEnd: databaseDateKey(row.periodEnd),
    currency: row.currency,
    timezone: row.timezone,
    branch: row.branch,
    invoiceCount: row.invoiceCount,
    creditNoteCount: row.creditNoteCount,
    taxableTotal: formatMoney(row.taxableTotal),
    cgstTotal: formatMoney(row.cgstTotal),
    sgstTotal: formatMoney(row.sgstTotal),
    igstTotal: formatMoney(row.igstTotal),
    taxTotal: formatMoney(row.taxTotal),
    invoiceValue: formatMoney(row.invoiceValue),
    filedBy: row.filedBy,
    filedAt: row.filedAt.toISOString(),
  });
}

function toGstReturn(row: GstReturnRow): GstReturn {
  return gstReturnSchema.parse({
    ...toGstReturnSummary(row),
    snapshot: gstReturnSnapshotSchema.parse(row.snapshot),
  });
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

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function periodDateRange(range: BusinessMonthRange): { periodStart: Date; periodEnd: Date } {
  return {
    periodStart: new Date(`${range.periodStart}T00:00:00.000Z`),
    periodEnd: new Date(`${range.periodEnd}T00:00:00.000Z`),
  };
}

async function loadOrganization(organizationId: string) {
  const organization = await findOrganizationById(prisma, organizationId);

  if (!organization) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  return organization;
}

export async function getGstPreview(
  tenant: TenantContext,
  query: GstPeriodQuery,
): Promise<GstReturnPreview> {
  const organization = await loadOrganization(tenant.organizationId);
  const branch = query.branchId
    ? await findReportBranch(prisma, tenant.organizationId, query.branchId)
    : null;

  if (query.branchId && !branch) {
    throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
  }

  const range = businessMonthRange(query.period, organization.timezone);
  const [computed, filed] = await Promise.all([
    computeGst(prisma, tenant.organizationId, range, branch?.id),
    findGstReturnByPeriod(
      prisma,
      tenant.organizationId,
      branch?.id ?? null,
      periodDateRange(range).periodStart,
    ),
  ]);
  const snapshot = toSnapshot(organization, range, branch, computed, new Date());

  return gstReturnPreviewSchema.parse({
    ...snapshot,
    filedReturn: filed ? toGstReturnSummary(filed) : null,
  });
}

function replayGstReturn(
  existing: GstReturnWithIdempotencyRow,
  requestHash: string,
): ReplayResult<GstReturn> {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different GST return request.',
    );
  }

  return { value: toGstReturn(existing), replay: true };
}

export async function fileGstReturn(
  tenant: TenantContext,
  actorUserId: string,
  idempotencyKey: string,
  input: FileGstReturnRequest,
  metadata: RequestMetadata,
): Promise<ReplayResult<GstReturn>> {
  const requestHash = hashRequest({
    period: input.period,
    branchId: input.branchId ?? null,
  });
  const existing = await findGstReturnByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );
  if (existing) {
    return replayGstReturn(existing, requestHash);
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${`${tenant.organizationId}:gst-return:${idempotencyKey}`}, 0)
        )::text AS "lock"
      `;

      const duplicate = await findGstReturnByIdempotencyKey(
        transaction,
        tenant.organizationId,
        idempotencyKey,
      );
      if (duplicate) {
        return replayGstReturn(duplicate, requestHash);
      }

      const organization = await findOrganizationById(transaction, tenant.organizationId);
      if (!organization) {
        throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
      }

      const branch = input.branchId
        ? await findReportBranch(transaction, tenant.organizationId, input.branchId)
        : null;
      if (input.branchId && !branch) {
        throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
      }

      const currentPeriod = todayBusinessDate(organization.timezone).slice(0, 7);
      if (input.period > currentPeriod) {
        throw new AppError(400, 'VALIDATION_ERROR', 'A future GST period cannot be filed.', [
          {
            field: 'period',
            code: 'INVALID',
            message: 'Choose the current month or an earlier period.',
          },
        ]);
      }

      const range = businessMonthRange(input.period, organization.timezone);
      const periodScope = branch?.id ?? 'all-branches';
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${`${tenant.organizationId}:gst-period:${periodScope}:${range.periodStart}`}, 0)
        )::text AS "lock"
      `;

      const { periodStart, periodEnd } = periodDateRange(range);
      const alreadyFiled = await findGstReturnByPeriod(
        transaction,
        tenant.organizationId,
        branch?.id ?? null,
        periodStart,
      );
      if (alreadyFiled) {
        throw new AppError(
          409,
          'CONFLICT',
          `GST return for ${input.period}${branch ? ` at ${branch.name}` : ''} is already filed as ${alreadyFiled.returnNumber}.`,
        );
      }

      const filedAt = new Date();
      const computed = await computeGst(transaction, tenant.organizationId, range, branch?.id);
      const snapshot = toSnapshot(organization, range, branch, computed, filedAt);
      const sequence = await allocateGstReturnNumber(transaction, tenant.organizationId);
      const returnNumber = `GST-${String(sequence).padStart(6, '0')}`;
      const data: CreateGstReturnData = {
        id: randomUUID(),
        organizationId: tenant.organizationId,
        branchId: branch?.id ?? null,
        returnNumber,
        sequence,
        periodStart,
        periodEnd,
        currency: organization.currency,
        timezone: organization.timezone,
        invoiceCount: snapshot.invoiceCount,
        creditNoteCount: snapshot.creditNoteCount,
        taxableTotal: snapshot.totals.taxableAmount,
        cgstTotal: snapshot.totals.cgst,
        sgstTotal: snapshot.totals.sgst,
        igstTotal: snapshot.totals.igst,
        taxTotal: snapshot.totals.taxAmount,
        invoiceValue: snapshot.totals.invoiceValue,
        snapshot,
        idempotencyKey,
        requestHash,
        filedByUserId: actorUserId,
        filedAt,
      };
      const created = await createGstReturn(transaction, data);

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.GST_RETURN_FILED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'gst_return',
        targetId: created.id,
        metadata: {
          returnNumber,
          period: input.period,
          branchId: branch?.id ?? null,
          branchCode: branch?.code ?? null,
          invoiceCount: snapshot.invoiceCount,
          creditNoteCount: snapshot.creditNoteCount,
          taxableTotal: data.taxableTotal,
          cgstTotal: data.cgstTotal,
          sgstTotal: data.sgstTotal,
          igstTotal: data.igstTotal,
          taxTotal: data.taxTotal,
          invoiceValue: data.invoiceValue,
        },
        ...auditFields(metadata),
      });

      return { value: toGstReturn(created), replay: false };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findGstReturnByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayGstReturn(replay, requestHash);
      }

      const organization = await loadOrganization(tenant.organizationId);
      const range = businessMonthRange(input.period, organization.timezone);
      const existingReturn = await findGstReturnByPeriod(
        prisma,
        tenant.organizationId,
        input.branchId ?? null,
        periodDateRange(range).periodStart,
      );
      if (existingReturn) {
        throw new AppError(
          409,
          'CONFLICT',
          `GST return for ${input.period} is already filed as ${existingReturn.returnNumber}.`,
        );
      }
    }

    throw error;
  }
}

export async function getGstReturns(
  tenant: TenantContext,
  query: GstReturnListQuery,
): Promise<GstReturnSummary[]> {
  if (query.branchId) {
    const branch = await findReportBranch(prisma, tenant.organizationId, query.branchId);
    if (!branch) {
      throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
    }
  }

  const rows = await listGstReturns(prisma, tenant.organizationId, {
    ...(query.branchId ? { branchId: query.branchId } : {}),
    limit: query.limit,
  });

  return rows.map(toGstReturnSummary);
}

export async function getGstReturn(tenant: TenantContext, gstReturnId: string): Promise<GstReturn> {
  const row = await findGstReturnById(prisma, tenant.organizationId, gstReturnId);
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'GST return not found.');
  }

  return toGstReturn(row);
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

export interface GstCsvDownload {
  filename: string;
  content: string;
}

export async function exportGstSummaryCsv(
  tenant: TenantContext,
  query: GstPeriodQuery,
): Promise<GstCsvDownload> {
  const organization = await loadOrganization(tenant.organizationId);
  const branch = query.branchId
    ? await findReportBranch(prisma, tenant.organizationId, query.branchId)
    : null;

  if (query.branchId && !branch) {
    throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
  }

  const range = businessMonthRange(query.period, organization.timezone);
  const computed = await computeGst(prisma, tenant.organizationId, range, branch?.id);
  const snapshot = toSnapshot(organization, range, branch, computed, new Date());
  const branchLabel = branch ? `${branch.name} (${branch.code})` : 'All branches';
  const rows: string[][] = [
    [
      'Section',
      'Period',
      'Branch',
      'Category',
      'Rate %',
      'HSN',
      'Quantity',
      'Invoices',
      'Credit notes',
      'Taxable value',
      'CGST',
      'SGST',
      'IGST',
      'Tax total',
      'Invoice value',
    ],
  ];

  rows.push([
    'Summary',
    snapshot.period,
    branchLabel,
    '',
    '',
    '',
    '',
    String(snapshot.invoiceCount),
    String(snapshot.creditNoteCount),
    snapshot.totals.taxableAmount,
    snapshot.totals.cgst,
    snapshot.totals.sgst,
    snapshot.totals.igst,
    snapshot.totals.taxAmount,
    snapshot.totals.invoiceValue,
  ]);

  for (const [section, summary] of [
    ['B2B', snapshot.b2b],
    ['B2C', snapshot.b2c],
  ] as const) {
    rows.push([
      section,
      snapshot.period,
      branchLabel,
      section,
      '',
      '',
      '',
      String(summary.invoiceCount),
      String(summary.creditNoteCount),
      summary.taxableAmount,
      summary.cgst,
      summary.sgst,
      summary.igst,
      summary.taxAmount,
      summary.invoiceValue,
    ]);
  }

  rows.push([
    'Credit notes',
    snapshot.period,
    branchLabel,
    'Credit notes',
    '',
    '',
    '',
    '',
    String(snapshot.creditNotes.count),
    snapshot.creditNotes.taxableAmount,
    snapshot.creditNotes.cgst,
    snapshot.creditNotes.sgst,
    snapshot.creditNotes.igst,
    snapshot.creditNotes.taxAmount,
    snapshot.creditNotes.invoiceValue,
  ]);

  for (const rate of snapshot.rates) {
    rows.push([
      'Rate',
      snapshot.period,
      branchLabel,
      '',
      (rate.taxRateBps / 100).toFixed(2),
      '',
      '',
      '',
      '',
      rate.taxableAmount,
      rate.cgst,
      rate.sgst,
      rate.igst,
      rate.taxAmount,
      formatMoney(amount(rate.taxableAmount).plus(rate.taxAmount)),
    ]);
  }

  for (const hsn of snapshot.hsn) {
    rows.push([
      'HSN',
      snapshot.period,
      branchLabel,
      '',
      '',
      hsn.hsnCode ?? 'Unclassified',
      hsn.quantity,
      '',
      '',
      hsn.taxableAmount,
      hsn.cgst,
      hsn.sgst,
      hsn.igst,
      hsn.taxAmount,
      formatMoney(amount(hsn.taxableAmount).plus(hsn.taxAmount)),
    ]);
  }

  return {
    filename: `gst-summary-${query.period}-${branch ? branch.code.toLowerCase() : 'all-branches'}.csv`,
    content: csvDocument(rows),
  };
}
