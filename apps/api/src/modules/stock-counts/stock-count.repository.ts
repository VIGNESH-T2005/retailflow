import type { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

const actorSelect = {
  id: true,
  displayName: true,
} satisfies Prisma.UserSelect;

export const stockCountItemSelect = {
  id: true,
  productId: true,
  name: true,
  sku: true,
  unit: true,
  expectedQuantity: true,
  countedQuantity: true,
} satisfies Prisma.StockCountItemSelect;

export const stockCountSelect = {
  id: true,
  countNumber: true,
  status: true,
  note: true,
  branch: { select: { id: true, name: true, code: true } },
  createdBy: { select: actorSelect },
  postedBy: { select: actorSelect },
  cancelledBy: { select: actorSelect },
  createdAt: true,
  updatedAt: true,
  postedAt: true,
  cancelledAt: true,
  items: {
    select: stockCountItemSelect,
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.StockCountSelect;

export type StockCountRow = Prisma.StockCountGetPayload<{
  select: typeof stockCountSelect;
}>;

export type StockCountItemRow = Prisma.StockCountItemGetPayload<{
  select: typeof stockCountItemSelect;
}>;

export type StockCountWithIdempotencyRow = StockCountRow & { requestHash: string };

export interface StockCountListFilters {
  page: number;
  pageSize: number;
  status?: 'DRAFT' | 'POSTED' | 'CANCELLED' | undefined;
  branchId?: string | undefined;
  q?: string | undefined;
}

export async function listStockCounts(
  database: DatabaseClient,
  organizationId: string,
  filters: StockCountListFilters,
): Promise<{ items: StockCountRow[]; total: number }> {
  const and: Prisma.StockCountWhereInput[] = [];

  if (filters.q) {
    and.push({
      OR: [
        { countNumber: { contains: filters.q, mode: 'insensitive' } },
        { note: { contains: filters.q, mode: 'insensitive' } },
        { branch: { name: { contains: filters.q, mode: 'insensitive' } } },
      ],
    });
  }

  const where: Prisma.StockCountWhereInput = {
    organizationId,
    ...(filters.branchId ? { branchId: filters.branchId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(and.length > 0 ? { AND: and } : {}),
  };

  const [items, total] = await Promise.all([
    database.stockCount.findMany({
      where,
      select: stockCountSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.stockCount.count({ where }),
  ]);

  return { items, total };
}

export function findStockCountById(
  database: DatabaseClient,
  organizationId: string,
  stockCountId: string,
) {
  return database.stockCount.findUnique({
    where: { organizationId_id: { organizationId, id: stockCountId } },
    select: stockCountSelect,
  });
}

export function findStockCountByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.stockCount.findUnique({
    where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
    select: { ...stockCountSelect, requestHash: true },
  });
}

export function findStockCountBranch(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
) {
  return database.branch.findUnique({
    where: { organizationId_id: { organizationId, id: branchId } },
    select: { id: true, name: true, code: true, isActive: true },
  });
}

export function findStockCountProducts(
  database: DatabaseClient,
  organizationId: string,
  productIds: string[],
) {
  return database.product.findMany({
    where: { organizationId, id: { in: productIds } },
    select: { id: true, name: true, sku: true, unit: true },
  });
}

export function findStockCountInventoryLevels(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
  productIds: string[],
) {
  return database.inventoryLevel.findMany({
    where: { organizationId, branchId, productId: { in: productIds } },
    select: { productId: true, quantity: true },
  });
}

export interface LockedStockCountRow {
  id: string;
  status: 'DRAFT' | 'POSTED' | 'CANCELLED';
  count_number: string;
  branch_id: string;
}

export async function lockStockCountRow(
  database: DatabaseClient,
  organizationId: string,
  stockCountId: string,
): Promise<LockedStockCountRow | null> {
  const rows = await database.$queryRaw<LockedStockCountRow[]>`
    SELECT
      "id",
      "status"::text AS "status",
      "count_number",
      "branch_id"
    FROM "stock_counts"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "id" = ${stockCountId}::uuid
    FOR UPDATE
  `;

  return rows[0] ?? null;
}

export async function allocateStockCountNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last: number }>>`
    INSERT INTO "stock_count_sequences" (
      "organization_id",
      "last_count_number",
      "updated_at"
    )
    VALUES (${organizationId}::uuid, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id") DO UPDATE
       SET "last_count_number" = "stock_count_sequences"."last_count_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
    RETURNING "last_count_number" AS "last"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Stock count number allocation did not return a value.');
  }

  return row.last;
}

export interface CreateStockCountData {
  id: string;
  organizationId: string;
  branchId: string;
  countNumber: string;
  sequence: number;
  note: string | null;
  idempotencyKey: string;
  requestHash: string;
  createdByUserId: string;
}

export function createStockCount(database: DatabaseClient, input: CreateStockCountData) {
  return database.stockCount.create({
    data: input,
    select: { id: true },
  });
}

export interface CreateStockCountItemData {
  organizationId: string;
  stockCountId: string;
  productId: string;
  name: string;
  sku: string;
  unit: 'EACH' | 'KG' | 'G' | 'L' | 'ML' | 'PACK' | 'BOX';
  expectedQuantity: string;
}

export function createStockCountItems(
  database: DatabaseClient,
  items: CreateStockCountItemData[],
): Promise<{ count: number }> {
  return database.stockCountItem.createMany({ data: items });
}

export function updateStockCountItemCountedQuantity(
  database: DatabaseClient,
  organizationId: string,
  stockCountItemId: string,
  countedQuantity: string | null,
) {
  return database.stockCountItem.update({
    where: { organizationId_id: { organizationId, id: stockCountItemId } },
    data: { countedQuantity },
    select: { id: true },
  });
}

export function updateStockCountStatus(
  database: DatabaseClient,
  organizationId: string,
  stockCountId: string,
  data: Prisma.StockCountUncheckedUpdateInput,
) {
  return database.stockCount.update({
    where: { organizationId_id: { organizationId, id: stockCountId } },
    data,
    select: { id: true },
  });
}
