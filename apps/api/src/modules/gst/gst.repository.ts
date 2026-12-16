import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const gstInvoiceSelect = {
  id: true,
  invoiceNumber: true,
  issuedAt: true,
  snapshot: true,
} satisfies Prisma.InvoiceSelect;

const gstCreditNoteSelect = {
  id: true,
  creditNoteNumber: true,
  issuedAt: true,
  snapshot: true,
} satisfies Prisma.CreditNoteSelect;

const gstReturnSummarySelect = {
  id: true,
  returnNumber: true,
  periodStart: true,
  periodEnd: true,
  currency: true,
  timezone: true,
  invoiceCount: true,
  creditNoteCount: true,
  taxableTotal: true,
  cgstTotal: true,
  sgstTotal: true,
  igstTotal: true,
  taxTotal: true,
  invoiceValue: true,
  filedAt: true,
  branch: { select: { id: true, name: true, code: true } },
  filedBy: { select: { id: true, displayName: true } },
} satisfies Prisma.GstReturnSelect;

const gstReturnSelect = {
  ...gstReturnSummarySelect,
  sequence: true,
  snapshot: true,
} satisfies Prisma.GstReturnSelect;

export function findGstInvoices(
  database: DatabaseClient,
  organizationId: string,
  range: { start: Date; end: Date },
  branchId?: string,
) {
  return database.invoice.findMany({
    where: {
      organizationId,
      status: 'ISSUED',
      issuedAt: { gte: range.start, lt: range.end },
      ...(branchId ? { sale: { branchId } } : {}),
    },
    select: gstInvoiceSelect,
    orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }],
  });
}

export function findGstCreditNotes(
  database: DatabaseClient,
  organizationId: string,
  range: { start: Date; end: Date },
  branchId?: string,
) {
  return database.creditNote.findMany({
    where: {
      organizationId,
      status: 'ISSUED',
      issuedAt: { gte: range.start, lt: range.end },
      saleReturn: { is: { status: 'COMPLETED' } },
      ...(branchId ? { sale: { branchId } } : {}),
    },
    select: gstCreditNoteSelect,
    orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }],
  });
}

export function findGstReturnByPeriod(
  database: DatabaseClient,
  organizationId: string,
  branchId: string | null,
  periodStart: Date,
) {
  return database.gstReturn.findFirst({
    where: { organizationId, branchId, periodStart },
    select: gstReturnSummarySelect,
  });
}

export function findGstReturnByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.gstReturn.findFirst({
    where: { organizationId, idempotencyKey },
    select: { ...gstReturnSelect, requestHash: true },
  });
}

export function findGstReturnById(
  database: DatabaseClient,
  organizationId: string,
  gstReturnId: string,
) {
  return database.gstReturn.findUnique({
    where: { organizationId_id: { organizationId, id: gstReturnId } },
    select: gstReturnSelect,
  });
}

export interface GstReturnListFilters {
  branchId?: string;
  limit: number;
}

export function listGstReturns(
  database: DatabaseClient,
  organizationId: string,
  filters: GstReturnListFilters,
) {
  return database.gstReturn.findMany({
    where: {
      organizationId,
      ...(filters.branchId ? { branchId: filters.branchId } : {}),
    },
    select: gstReturnSummarySelect,
    orderBy: [{ periodStart: 'desc' }, { filedAt: 'desc' }, { id: 'desc' }],
    take: filters.limit,
  });
}

export async function allocateGstReturnNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last_gst_return_number: number }>>`
    UPDATE "tax_settings"
       SET "last_gst_return_number" = "last_gst_return_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
     WHERE "organization_id" = ${organizationId}::uuid
    RETURNING "last_gst_return_number"
  `;

  const sequence = rows[0]?.last_gst_return_number;
  if (!sequence) {
    throw new Error('GST return number allocation did not return a sequence.');
  }

  return sequence;
}

export interface CreateGstReturnData {
  id: string;
  organizationId: string;
  branchId: string | null;
  returnNumber: string;
  sequence: number;
  periodStart: Date;
  periodEnd: Date;
  currency: string;
  timezone: string;
  invoiceCount: number;
  creditNoteCount: number;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  taxTotal: string;
  invoiceValue: string;
  snapshot: Prisma.InputJsonValue;
  idempotencyKey: string;
  requestHash: string;
  filedByUserId: string;
  filedAt: Date;
}

export function createGstReturn(database: DatabaseClient, data: CreateGstReturnData) {
  return database.gstReturn.create({
    data,
    select: gstReturnSelect,
  });
}

export type GstReturnRow = NonNullable<Awaited<ReturnType<typeof findGstReturnById>>>;
export type GstReturnSummaryRow = Awaited<ReturnType<typeof listGstReturns>>[number];
export type GstReturnWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findGstReturnByIdempotencyKey>>
>;
