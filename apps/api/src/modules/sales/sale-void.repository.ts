import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const saleVoidSelect = {
  id: true,
  voidNumber: true,
  saleId: true,
  currency: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  reason: true,
  notes: true,
  completedAt: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true } },
  sale: {
    select: {
      customer: { select: { id: true, name: true, phone: true, gstin: true } },
      invoice: { select: { invoiceNumber: true } },
    },
  },
  voidedBy: { select: { id: true, displayName: true } },
  refunds: {
    select: {
      id: true,
      method: true,
      amount: true,
      reference: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.SaleVoidSelect;

const requestHashSelect = { requestHash: true } satisfies Prisma.SaleVoidSelect;

export function findSaleVoidById(
  database: DatabaseClient,
  organizationId: string,
  saleVoidId: string,
) {
  return database.saleVoid.findUnique({
    where: { organizationId_id: { organizationId, id: saleVoidId } },
    select: saleVoidSelect,
  });
}

export function findSaleVoidBySaleId(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
) {
  return database.saleVoid.findUnique({
    where: { organizationId_saleId: { organizationId, saleId } },
    select: saleVoidSelect,
  });
}

export function findSaleVoidByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.saleVoid.findUnique({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey },
    },
    select: { ...saleVoidSelect, ...requestHashSelect },
  });
}

export interface CreateSaleVoidData {
  id: string;
  organizationId: string;
  saleId: string;
  branchId: string;
  voidNumber: string;
  sequence: number;
  currency: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  reason: 'CUSTOMER_REQUEST' | 'PRICING_ERROR' | 'PAYMENT_ERROR' | 'DUPLICATE' | 'OTHER';
  notes: string | null;
  idempotencyKey: string;
  requestHash: string;
  voidedByUserId: string;
  completedAt: Date;
}

export function createSaleVoid(database: DatabaseClient, input: CreateSaleVoidData) {
  return database.saleVoid.create({
    data: input,
    select: { id: true },
  });
}

export interface CreateVoidRefundData {
  id: string;
  organizationId: string;
  saleVoidId: string;
  saleId: string;
  originalPaymentId: string;
  method: 'CASH' | 'UPI' | 'CARD' | 'STORE_CREDIT';
  amount: string;
  reference: string | null;
  createdByUserId: string;
}

export function createVoidRefunds(
  database: DatabaseClient,
  refunds: CreateVoidRefundData[],
): Promise<{ count: number }> {
  return database.refund.createMany({ data: refunds });
}

export async function allocateVoidNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last_void_number: number }>>`
    UPDATE "tax_settings"
       SET "last_void_number" = "last_void_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
     WHERE "organization_id" = ${organizationId}::uuid
    RETURNING "last_void_number"
  `;

  const sequence = rows[0]?.last_void_number;
  if (!sequence) {
    throw new Error('Void number allocation did not return a sequence.');
  }

  return sequence;
}

export type SaleVoidRow = NonNullable<Awaited<ReturnType<typeof findSaleVoidById>>>;
export type SaleVoidWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findSaleVoidByIdempotencyKey>>
>;
