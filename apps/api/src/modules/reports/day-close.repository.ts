import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const dayCloseSummarySelect = {
  id: true,
  closeNumber: true,
  businessDate: true,
  currency: true,
  billCount: true,
  salesTotal: true,
  returnsTotal: true,
  voidsTotal: true,
  netSales: true,
  expectedCash: true,
  countedCash: true,
  cashVariance: true,
  notes: true,
  closedAt: true,
  branch: { select: { id: true, name: true, code: true } },
  closedBy: { select: { id: true, displayName: true } },
} satisfies Prisma.DayCloseSelect;

const dayCloseSelect = {
  ...dayCloseSummarySelect,
  timezone: true,
  sequence: true,
  snapshot: true,
} satisfies Prisma.DayCloseSelect;

export interface DayCloseListFilters {
  branchId?: string;
  from?: Date;
  to?: Date;
  limit: number;
}

export function findDayCloseByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.dayClose.findFirst({
    where: { organizationId, idempotencyKey },
    select: { ...dayCloseSelect, requestHash: true },
  });
}

export function findDayCloseById(
  database: DatabaseClient,
  organizationId: string,
  dayCloseId: string,
) {
  return database.dayClose.findUnique({
    where: { organizationId_id: { organizationId, id: dayCloseId } },
    select: dayCloseSelect,
  });
}

export function findDayCloseForBranchDate(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
  businessDate: Date,
) {
  return database.dayClose.findUnique({
    where: {
      organizationId_branchId_businessDate: { organizationId, branchId, businessDate },
    },
    select: { id: true, closeNumber: true },
  });
}

export function listDayCloses(
  database: DatabaseClient,
  organizationId: string,
  filters: DayCloseListFilters,
) {
  return database.dayClose.findMany({
    where: {
      organizationId,
      ...(filters.branchId ? { branchId: filters.branchId } : {}),
      ...(filters.from || filters.to
        ? {
            businessDate: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
    },
    select: dayCloseSummarySelect,
    orderBy: [{ businessDate: 'desc' }, { closedAt: 'desc' }],
    take: filters.limit,
  });
}

export async function allocateDayCloseNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last_day_close_number: number }>>`
    UPDATE "tax_settings"
       SET "last_day_close_number" = "last_day_close_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
     WHERE "organization_id" = ${organizationId}::uuid
    RETURNING "last_day_close_number"
  `;

  const sequence = rows[0]?.last_day_close_number;
  if (!sequence) {
    throw new Error('Day close number allocation did not return a sequence.');
  }

  return sequence;
}

export interface CreateDayCloseData {
  id: string;
  organizationId: string;
  branchId: string;
  closeNumber: string;
  sequence: number;
  businessDate: Date;
  currency: string;
  timezone: string;
  billCount: number;
  salesTotal: string;
  returnsTotal: string;
  voidsTotal: string;
  netSales: string;
  expectedCash: string;
  countedCash: string;
  cashVariance: string;
  notes: string | null;
  snapshot: Prisma.InputJsonValue;
  idempotencyKey: string;
  requestHash: string;
  closedByUserId: string;
  closedAt: Date;
}

export function createDayClose(database: DatabaseClient, data: CreateDayCloseData) {
  return database.dayClose.create({
    data,
    select: dayCloseSelect,
  });
}

export type DayCloseRow = NonNullable<Awaited<ReturnType<typeof findDayCloseById>>>;
export type DayCloseSummaryRow = Awaited<ReturnType<typeof listDayCloses>>[number];
