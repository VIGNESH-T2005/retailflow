import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const creditEntrySelect = {
  id: true,
  type: true,
  amount: true,
  balanceAfter: true,
  saleId: true,
  saleReturnId: true,
  paymentId: true,
  note: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true } },
  createdBy: { select: { id: true, displayName: true } },
} satisfies Prisma.CustomerCreditEntrySelect;

export function listCreditEntries(
  database: DatabaseClient,
  organizationId: string,
  customerId: string,
) {
  return database.customerCreditEntry.findMany({
    where: { organizationId, customerId },
    select: creditEntrySelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
}

export function sumCreditEntries(
  database: DatabaseClient,
  organizationId: string,
  customerIds: string[],
) {
  return database.customerCreditEntry.groupBy({
    by: ['customerId', 'type'],
    where: { organizationId, customerId: { in: customerIds } },
    _sum: { amount: true },
  });
}

export async function lockCustomerRow(
  database: DatabaseClient,
  organizationId: string,
  customerId: string,
): Promise<{ id: string; name: string } | null> {
  const rows = await database.$queryRaw<Array<{ id: string; name: string }>>`
    SELECT "id", "name"
      FROM "customers"
     WHERE "organization_id" = ${organizationId}::uuid
       AND "id" = ${customerId}::uuid
       FOR UPDATE
  `;

  return rows[0] ?? null;
}

export interface CreateCreditEntryData {
  organizationId: string;
  customerId: string;
  branchId: string;
  type: 'ISSUE' | 'REDEEM' | 'RESTORE';
  amount: string;
  balanceAfter: string;
  saleId: string | null;
  paymentId: string | null;
  saleReturnId: string | null;
  refundId: string | null;
  note: string | null;
  createdByUserId: string;
}

export function createCreditEntries(
  database: DatabaseClient,
  entries: CreateCreditEntryData[],
): Promise<{ count: number }> {
  return database.customerCreditEntry.createMany({ data: entries });
}

export type CreditEntryRow = Awaited<ReturnType<typeof listCreditEntries>>[number];
