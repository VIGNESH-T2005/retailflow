import type { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

const actorSelect = {
  id: true,
  displayName: true,
} satisfies Prisma.UserSelect;

export const stockTransferItemSelect = {
  id: true,
  productId: true,
  name: true,
  sku: true,
  unit: true,
  quantity: true,
} satisfies Prisma.StockTransferItemSelect;

export const stockTransferSelect = {
  id: true,
  transferNumber: true,
  status: true,
  note: true,
  fromBranch: { select: { id: true, name: true, code: true } },
  toBranch: { select: { id: true, name: true, code: true } },
  createdBy: { select: actorSelect },
  dispatchedBy: { select: actorSelect },
  receivedBy: { select: actorSelect },
  cancelledBy: { select: actorSelect },
  createdAt: true,
  updatedAt: true,
  dispatchedAt: true,
  receivedAt: true,
  cancelledAt: true,
  items: {
    select: stockTransferItemSelect,
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.StockTransferSelect;

export type StockTransferRow = Prisma.StockTransferGetPayload<{
  select: typeof stockTransferSelect;
}>;

export type StockTransferItemQuantityRow = Prisma.StockTransferItemGetPayload<{
  select: typeof stockTransferItemSelect;
}>;

export type StockTransferWithIdempotencyRow = StockTransferRow & { requestHash: string };

export interface StockTransferListFilters {
  page: number;
  pageSize: number;
  status?: 'DRAFT' | 'DISPATCHED' | 'RECEIVED' | 'CANCELLED' | undefined;
  branchId?: string | undefined;
  q?: string | undefined;
}

export async function listStockTransfers(
  database: DatabaseClient,
  organizationId: string,
  filters: StockTransferListFilters,
): Promise<{ items: StockTransferRow[]; total: number }> {
  const and: Prisma.StockTransferWhereInput[] = [];

  if (filters.branchId) {
    and.push({
      OR: [{ fromBranchId: filters.branchId }, { toBranchId: filters.branchId }],
    });
  }

  if (filters.q) {
    and.push({
      OR: [
        { transferNumber: { contains: filters.q, mode: 'insensitive' } },
        { note: { contains: filters.q, mode: 'insensitive' } },
        { fromBranch: { name: { contains: filters.q, mode: 'insensitive' } } },
        { toBranch: { name: { contains: filters.q, mode: 'insensitive' } } },
      ],
    });
  }

  const where: Prisma.StockTransferWhereInput = {
    organizationId,
    ...(filters.status ? { status: filters.status } : {}),
    ...(and.length > 0 ? { AND: and } : {}),
  };

  const [items, total] = await Promise.all([
    database.stockTransfer.findMany({
      where,
      select: stockTransferSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.stockTransfer.count({ where }),
  ]);

  return { items, total };
}

export function findStockTransferById(
  database: DatabaseClient,
  organizationId: string,
  stockTransferId: string,
) {
  return database.stockTransfer.findUnique({
    where: { organizationId_id: { organizationId, id: stockTransferId } },
    select: stockTransferSelect,
  });
}

export function findStockTransferByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.stockTransfer.findUnique({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey },
    },
    select: { ...stockTransferSelect, requestHash: true },
  });
}

export function findTransferBranch(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
) {
  return database.branch.findUnique({
    where: { organizationId_id: { organizationId, id: branchId } },
    select: { id: true, name: true, code: true, isActive: true },
  });
}

export function findTransferProducts(
  database: DatabaseClient,
  organizationId: string,
  productIds: string[],
) {
  return database.product.findMany({
    where: { organizationId, id: { in: productIds } },
    select: { id: true, name: true, sku: true, unit: true, status: true },
  });
}

export interface LockedStockTransferRow {
  id: string;
  status: 'DRAFT' | 'DISPATCHED' | 'RECEIVED' | 'CANCELLED';
  transfer_number: string;
  from_branch_id: string;
  to_branch_id: string;
}

export async function lockStockTransferRow(
  database: DatabaseClient,
  organizationId: string,
  stockTransferId: string,
): Promise<LockedStockTransferRow | null> {
  const rows = await database.$queryRaw<LockedStockTransferRow[]>`
    SELECT
      "id",
      "status"::text AS "status",
      "transfer_number",
      "from_branch_id",
      "to_branch_id"
    FROM "stock_transfers"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "id" = ${stockTransferId}::uuid
    FOR UPDATE
  `;

  return rows[0] ?? null;
}

export async function allocateStockTransferNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last: number }>>`
    INSERT INTO "stock_transfer_sequences" (
      "organization_id",
      "last_transfer_number",
      "updated_at"
    )
    VALUES (${organizationId}::uuid, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id") DO UPDATE
       SET "last_transfer_number" = "stock_transfer_sequences"."last_transfer_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
    RETURNING "last_transfer_number" AS "last"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Stock transfer number allocation did not return a value.');
  }

  return row.last;
}

export interface CreateStockTransferData {
  id: string;
  organizationId: string;
  fromBranchId: string;
  toBranchId: string;
  transferNumber: string;
  sequence: number;
  note: string | null;
  idempotencyKey: string;
  requestHash: string;
  createdByUserId: string;
}

export function createStockTransfer(database: DatabaseClient, input: CreateStockTransferData) {
  return database.stockTransfer.create({
    data: input,
    select: { id: true },
  });
}

export interface CreateStockTransferItemData {
  organizationId: string;
  stockTransferId: string;
  productId: string;
  name: string;
  sku: string;
  unit: 'EACH' | 'KG' | 'G' | 'L' | 'ML' | 'PACK' | 'BOX';
  quantity: string;
}

export function createStockTransferItems(
  database: DatabaseClient,
  items: CreateStockTransferItemData[],
): Promise<{ count: number }> {
  return database.stockTransferItem.createMany({ data: items });
}

export function updateStockTransferStatus(
  database: DatabaseClient,
  organizationId: string,
  stockTransferId: string,
  data: Prisma.StockTransferUncheckedUpdateInput,
) {
  return database.stockTransfer.update({
    where: { organizationId_id: { organizationId, id: stockTransferId } },
    data,
    select: { id: true },
  });
}

export interface TransferStockMovementData {
  organizationId: string;
  branchId: string;
  productId: string;
  stockTransferId: string;
  stockTransferItemId: string;
  quantityDelta: string;
  note: string;
  createdByUserId: string;
}

export function createTransferStockMovements(
  database: DatabaseClient,
  type: 'TRANSFER_OUT' | 'TRANSFER_IN',
  movements: TransferStockMovementData[],
): Promise<{ count: number }> {
  return database.stockMovement.createMany({
    data: movements.map((movement) => ({
      organizationId: movement.organizationId,
      branchId: movement.branchId,
      productId: movement.productId,
      type,
      reason: 'CORRECTION',
      quantityDelta: movement.quantityDelta,
      note: movement.note,
      createdByUserId: movement.createdByUserId,
      stockTransferId: movement.stockTransferId,
      stockTransferItemId: movement.stockTransferItemId,
    })),
  });
}
