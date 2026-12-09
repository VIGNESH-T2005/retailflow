import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const saleExchangeSelect = {
  id: true,
  exchangeNumber: true,
  originalSaleId: true,
  replacementSaleId: true,
  saleReturnId: true,
  currency: true,
  returnTotal: true,
  replacementTotal: true,
  customerPaymentTotal: true,
  storeRefundTotal: true,
  settlementType: true,
  reason: true,
  notes: true,
  completedAt: true,
  createdAt: true,
  originalSale: {
    select: { invoice: { select: { invoiceNumber: true } } },
  },
  replacementSale: {
    select: { invoice: { select: { invoiceNumber: true } } },
  },
  saleReturn: {
    select: {
      returnNumber: true,
      creditNote: { select: { creditNoteNumber: true } },
    },
  },
  createdBy: { select: { id: true, displayName: true } },
} satisfies Prisma.SaleExchangeSelect;

const requestHashSelect = { requestHash: true } satisfies Prisma.SaleExchangeSelect;

export function findSaleExchangeById(
  database: DatabaseClient,
  organizationId: string,
  saleExchangeId: string,
) {
  return database.saleExchange.findUnique({
    where: { organizationId_id: { organizationId, id: saleExchangeId } },
    select: saleExchangeSelect,
  });
}

export function findSaleExchangeByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.saleExchange.findUnique({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey },
    },
    select: { ...saleExchangeSelect, ...requestHashSelect },
  });
}

export function listSaleExchangesForSale(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
) {
  return database.saleExchange.findMany({
    where: { organizationId, originalSaleId: saleId },
    select: saleExchangeSelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
}

export interface CreateSaleExchangeData {
  id: string;
  organizationId: string;
  originalSaleId: string;
  replacementSaleId: string;
  saleReturnId: string;
  exchangeNumber: string;
  sequence: number;
  currency: string;
  returnTotal: string;
  replacementTotal: string;
  customerPaymentTotal: string;
  storeRefundTotal: string;
  settlementType: 'CUSTOMER_PAYS' | 'STORE_REFUNDS' | 'EVEN';
  reason: 'DAMAGED' | 'EXPIRED' | 'WRONG_ITEM' | 'CHANGED_MIND' | 'QUALITY' | 'OTHER';
  notes: string | null;
  idempotencyKey: string;
  requestHash: string;
  createdByUserId: string;
  completedAt: Date;
}

export function createSaleExchange(database: DatabaseClient, input: CreateSaleExchangeData) {
  return database.saleExchange.create({
    data: input,
    select: { id: true },
  });
}

export async function allocateExchangeNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last_exchange_number: number }>>`
    UPDATE "tax_settings"
       SET "last_exchange_number" = "last_exchange_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
     WHERE "organization_id" = ${organizationId}::uuid
    RETURNING "last_exchange_number"
  `;

  const sequence = rows[0]?.last_exchange_number;
  if (!sequence) {
    throw new Error('Exchange number allocation did not return a sequence.');
  }

  return sequence;
}

export type SaleExchangeRow = NonNullable<Awaited<ReturnType<typeof findSaleExchangeById>>>;
export type SaleExchangeWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findSaleExchangeByIdempotencyKey>>
>;
