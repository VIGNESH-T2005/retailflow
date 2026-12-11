import type { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

const saleReturnItemSelect = {
  id: true,
  saleItemId: true,
  productId: true,
  name: true,
  sku: true,
  barcode: true,
  unit: true,
  quantity: true,
  unitPrice: true,
  grossAmount: true,
  discountAmount: true,
  netAmount: true,
  taxCategory: true,
  taxRateBps: true,
  taxAmount: true,
  lineTotal: true,
  disposition: true,
} satisfies Prisma.SaleReturnItemSelect;

const refundSelect = {
  id: true,
  method: true,
  amount: true,
  reference: true,
  createdAt: true,
} satisfies Prisma.RefundSelect;

const creditNoteSummarySelect = {
  id: true,
  creditNoteNumber: true,
  issuedAt: true,
} satisfies Prisma.CreditNoteSelect;

const saleReturnSelect = {
  id: true,
  returnNumber: true,
  status: true,
  saleId: true,
  currency: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  reason: true,
  refundDestination: true,
  notes: true,
  completedAt: true,
  rejectedAt: true,
  rejectionReason: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true } },
  sale: {
    select: {
      customer: { select: { id: true, name: true, phone: true, gstin: true } },
      invoice: {
        select: { invoiceNumber: true, issuedAt: true, status: true },
      },
    },
  },
  requestedBy: { select: { id: true, displayName: true } },
  decidedBy: { select: { id: true, displayName: true } },
  items: { select: saleReturnItemSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  refunds: { select: refundSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  creditNote: { select: creditNoteSummarySelect },
} satisfies Prisma.SaleReturnSelect;

export function findSaleReturnById(
  database: DatabaseClient,
  organizationId: string,
  saleReturnId: string,
) {
  return database.saleReturn.findUnique({
    where: { organizationId_id: { organizationId, id: saleReturnId } },
    select: saleReturnSelect,
  });
}

export function findSaleReturnByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.saleReturn.findUnique({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey },
    },
    select: { ...saleReturnSelect, requestHash: true },
  });
}

export function findSaleReturnByDecisionKey(
  database: DatabaseClient,
  organizationId: string,
  decisionIdempotencyKey: string,
) {
  return database.saleReturn.findUnique({
    where: {
      organizationId_decisionIdempotencyKey: { organizationId, decisionIdempotencyKey },
    },
    select: { ...saleReturnSelect, decisionRequestHash: true },
  });
}

export function findPendingReturnForSale(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
) {
  return database.saleReturn.findFirst({
    where: { organizationId, saleId, status: 'PENDING_APPROVAL' },
    select: { id: true, returnNumber: true },
  });
}

export function findBlockingReturnForSale(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
) {
  return database.saleReturn.findFirst({
    where: {
      organizationId,
      saleId,
      status: { in: ['PENDING_APPROVAL', 'COMPLETED'] },
    },
    select: { returnNumber: true, status: true },
  });
}

export interface SaleReturnListFilters {
  page: number;
  pageSize: number;
  saleId?: string | undefined;
  status?: 'PENDING_APPROVAL' | 'COMPLETED' | 'REJECTED' | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export async function listSaleReturns(
  database: DatabaseClient,
  organizationId: string,
  filters: SaleReturnListFilters,
) {
  const where: Prisma.SaleReturnWhereInput = {
    organizationId,
    ...(filters.saleId ? { saleId: filters.saleId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.from || filters.to
      ? {
          createdAt: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    database.saleReturn.findMany({
      where,
      select: saleReturnSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.saleReturn.count({ where }),
  ]);

  return { items, total };
}

export function listReturnsForSale(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
) {
  return database.saleReturn.findMany({
    where: { organizationId, saleId },
    select: saleReturnSelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
}

export interface CreateSaleReturnData {
  id: string;
  organizationId: string;
  saleId: string;
  branchId: string;
  returnNumber: string;
  sequence: number;
  status: 'PENDING_APPROVAL';
  currency: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  reason: 'DAMAGED' | 'EXPIRED' | 'WRONG_ITEM' | 'CHANGED_MIND' | 'QUALITY' | 'OTHER';
  refundDestination: 'ORIGINAL' | 'STORE_CREDIT';
  notes: string | null;
  idempotencyKey: string;
  requestHash: string;
  requestedByUserId: string;
}

export function createSaleReturn(database: DatabaseClient, input: CreateSaleReturnData) {
  return database.saleReturn.create({
    data: input,
    select: { id: true },
  });
}

export interface CreateSaleReturnItemData {
  organizationId: string;
  saleReturnId: string;
  saleItemId: string;
  productId: string;
  name: string;
  sku: string;
  barcode: string | null;
  unit: 'EACH' | 'KG' | 'G' | 'L' | 'ML' | 'PACK' | 'BOX';
  quantity: string;
  unitPrice: string;
  grossAmount: string;
  discountAmount: string;
  netAmount: string;
  taxCategory: 'STANDARD' | 'REDUCED' | 'ZERO' | 'EXEMPT';
  taxRateBps: number;
  taxAmount: string;
  lineTotal: string;
  disposition: 'RESTOCK' | 'WRITE_OFF';
}

export function createSaleReturnItems(
  database: DatabaseClient,
  items: CreateSaleReturnItemData[],
): Promise<{ count: number }> {
  return database.saleReturnItem.createMany({ data: items });
}

export interface CreateRefundData {
  id: string;
  organizationId: string;
  saleReturnId: string;
  saleId: string;
  originalPaymentId: string;
  method: 'CASH' | 'UPI' | 'CARD' | 'STORE_CREDIT';
  amount: string;
  reference: string | null;
  createdByUserId: string;
}

export function createRefunds(
  database: DatabaseClient,
  refunds: CreateRefundData[],
): Promise<{ count: number }> {
  return database.refund.createMany({ data: refunds });
}

export interface CreateCreditNoteData {
  organizationId: string;
  saleId: string;
  saleReturnId: string;
  creditNoteNumber: string;
  sequence: number;
  currency: string;
  snapshot: Prisma.InputJsonValue;
  issuedAt: Date;
}

export function createCreditNote(database: DatabaseClient, input: CreateCreditNoteData) {
  return database.creditNote.create({
    data: input,
    select: { id: true, creditNoteNumber: true, issuedAt: true },
  });
}

const creditNoteSelect = {
  id: true,
  saleId: true,
  saleReturnId: true,
  creditNoteNumber: true,
  sequence: true,
  status: true,
  currency: true,
  issuedAt: true,
  snapshot: true,
} satisfies Prisma.CreditNoteSelect;

export function findCreditNoteByReturnId(
  database: DatabaseClient,
  organizationId: string,
  saleReturnId: string,
) {
  return database.creditNote.findUnique({
    where: { organizationId_saleReturnId: { organizationId, saleReturnId } },
    select: creditNoteSelect,
  });
}

export function updateSaleReturnDecision(
  database: DatabaseClient,
  organizationId: string,
  saleReturnId: string,
  input:
    | {
        status: 'COMPLETED';
        decidedByUserId: string;
        decisionIdempotencyKey: string;
        decisionRequestHash: string;
        completedAt: Date;
        rejectedAt: null;
        rejectionReason: null;
      }
    | {
        status: 'REJECTED';
        decidedByUserId: string;
        decisionIdempotencyKey: string;
        decisionRequestHash: string;
        completedAt: null;
        rejectedAt: Date;
        rejectionReason: string;
      },
) {
  return database.saleReturn.update({
    where: { organizationId_id: { organizationId, id: saleReturnId } },
    data: input,
    select: saleReturnSelect,
  });
}

export async function lockSaleRow(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
): Promise<{ id: string; status: string } | null> {
  const rows = await database.$queryRaw<Array<{ id: string; status: string }>>`
    SELECT "id", "status"::text AS "status"
      FROM "sales"
     WHERE "organization_id" = ${organizationId}::uuid
       AND "id" = ${saleId}::uuid
       FOR UPDATE
  `;

  return rows[0] ?? null;
}

export async function lockSaleReturnRow(
  database: DatabaseClient,
  organizationId: string,
  saleReturnId: string,
): Promise<{ id: string; status: string } | null> {
  const rows = await database.$queryRaw<Array<{ id: string; status: string }>>`
    SELECT "id", "status"::text AS "status"
      FROM "sale_returns"
     WHERE "organization_id" = ${organizationId}::uuid
       AND "id" = ${saleReturnId}::uuid
       FOR UPDATE
  `;

  return rows[0] ?? null;
}

export function findCompletedReturnItemsForSale(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
) {
  return database.saleReturnItem.findMany({
    where: {
      organizationId,
      saleReturn: { is: { saleId, status: 'COMPLETED' } },
    },
    select: {
      saleItemId: true,
      quantity: true,
      grossAmount: true,
      discountAmount: true,
      netAmount: true,
      taxAmount: true,
      lineTotal: true,
    },
  });
}

export function findPendingReturnItemsForSale(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
) {
  return database.saleReturnItem.findMany({
    where: {
      organizationId,
      saleReturn: { is: { saleId, status: 'PENDING_APPROVAL' } },
    },
    select: { saleItemId: true, quantity: true },
  });
}

export function findPaymentsForRefund(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
) {
  return database.payment.findMany({
    where: { organizationId, saleId, status: 'CAPTURED' },
    select: {
      id: true,
      method: true,
      amount: true,
      reference: true,
      createdAt: true,
      refunds: { select: { amount: true } },
    },
    orderBy: [{ sequence: 'asc' }, { id: 'asc' }],
  });
}

export async function allocateReturnNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last_return_number: number }>>`
    UPDATE "tax_settings"
       SET "last_return_number" = "last_return_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
     WHERE "organization_id" = ${organizationId}::uuid
    RETURNING "last_return_number"
  `;

  const sequence = rows[0]?.last_return_number;
  if (!sequence) {
    throw new Error('Return number allocation did not return a sequence.');
  }

  return sequence;
}

export async function allocateCreditNoteNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<{ sequence: number; prefix: string }> {
  const rows = await database.$queryRaw<
    Array<{ last_credit_note_number: number; credit_note_prefix: string }>
  >`
    UPDATE "tax_settings"
       SET "last_credit_note_number" = "last_credit_note_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
     WHERE "organization_id" = ${organizationId}::uuid
    RETURNING "last_credit_note_number", "credit_note_prefix"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Credit note number allocation did not return a sequence.');
  }

  return { sequence: row.last_credit_note_number, prefix: row.credit_note_prefix };
}

export type SaleReturnRow = Awaited<ReturnType<typeof findSaleReturnById>>;
export type SaleReturnWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findSaleReturnByIdempotencyKey>>
>;
export type SaleReturnWithDecisionRow = NonNullable<
  Awaited<ReturnType<typeof findSaleReturnByDecisionKey>>
>;
export type CreditNoteRow = NonNullable<Awaited<ReturnType<typeof findCreditNoteByReturnId>>>;
