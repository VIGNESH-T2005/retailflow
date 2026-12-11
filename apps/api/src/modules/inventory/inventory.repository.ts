import { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

const inventoryLevelSelect = {
  id: true,
  quantity: true,
  updatedAt: true,
  branch: { select: { id: true, name: true, code: true } },
  product: {
    select: {
      id: true,
      name: true,
      sku: true,
      barcode: true,
      unit: true,
      status: true,
      reorderPoint: true,
    },
  },
} satisfies Prisma.InventoryLevelSelect;

const stockMovementSelect = {
  id: true,
  type: true,
  reason: true,
  quantityDelta: true,
  quantityAfter: true,
  note: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true } },
  product: { select: { id: true, name: true, sku: true, barcode: true, unit: true } },
  createdBy: { select: { id: true, displayName: true } },
} satisfies Prisma.StockMovementSelect;

export interface InventoryListFilters {
  page: number;
  pageSize: number;
  branchId?: string | undefined;
  productId?: string | undefined;
  q?: string | undefined;
}

export async function listInventoryLevels(
  database: DatabaseClient,
  organizationId: string,
  filters: InventoryListFilters,
) {
  const where: Prisma.InventoryLevelWhereInput = {
    organizationId,
    ...(filters.branchId ? { branchId: filters.branchId } : {}),
    ...(filters.productId ? { productId: filters.productId } : {}),
    ...(filters.q
      ? {
          product: {
            is: {
              OR: [
                { name: { contains: filters.q, mode: 'insensitive' } },
                { sku: { contains: filters.q, mode: 'insensitive' } },
                { barcode: { contains: filters.q, mode: 'insensitive' } },
              ],
            },
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    database.inventoryLevel.findMany({
      where,
      select: inventoryLevelSelect,
      orderBy: [{ branch: { name: 'asc' } }, { product: { name: 'asc' } }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.inventoryLevel.count({ where }),
  ]);

  return { items, total };
}

export function findInventoryLevel(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
  productId: string,
) {
  return database.inventoryLevel.findUnique({
    where: {
      organizationId_branchId_productId: { organizationId, branchId, productId },
    },
    select: inventoryLevelSelect,
  });
}

export async function lockInventoryLevel(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
  productId: string,
): Promise<{ quantity: string }> {
  // A no-op conflict update acquires the row lock and makes a missing level
  // appear atomically, so the adjustment transaction never races provisioning.
  const rows = await database.$queryRaw<Array<{ quantity: string }>>`
    INSERT INTO "inventory_levels" (
      "id",
      "organization_id",
      "branch_id",
      "product_id",
      "quantity",
      "created_at",
      "updated_at"
    )
    VALUES (
      gen_random_uuid(),
      ${organizationId}::uuid,
      ${branchId}::uuid,
      ${productId}::uuid,
      0,
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP
    )
    ON CONFLICT ("organization_id", "branch_id", "product_id")
    DO UPDATE SET "updated_at" = "inventory_levels"."updated_at"
    RETURNING "quantity"::text AS "quantity"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Inventory level lock did not return a row.');
  }

  return row;
}

export function createStockMovement(
  database: DatabaseClient,
  input: {
    organizationId: string;
    branchId: string;
    productId: string;
    type:
      | 'ADJUSTMENT'
      | 'SALE'
      | 'RETURN'
      | 'RECEIPT'
      | 'TRANSFER_IN'
      | 'TRANSFER_OUT'
      | 'OPENING_BALANCE';
    reason:
      | 'STOCK_COUNT'
      | 'DAMAGE'
      | 'LOSS'
      | 'RECEIPT'
      | 'CUSTOMER_RETURN'
      | 'PURCHASE_RETURN'
      | 'CORRECTION'
      | 'OTHER'
      | null;
    quantityDelta: string;
    note: string | null;
    createdByUserId: string | null;
    purchaseReceiptId?: string | undefined;
    purchaseReturnId?: string | undefined;
    saleReturnId?: string | undefined;
    saleVoidId?: string | undefined;
    stockTransferId?: string | undefined;
    stockTransferItemId?: string | undefined;
    stockCountId?: string | undefined;
    stockCountItemId?: string | undefined;
  },
) {
  const data: Prisma.StockMovementUncheckedCreateInput = {
    organizationId: input.organizationId,
    branchId: input.branchId,
    productId: input.productId,
    type: input.type,
    reason: input.reason,
    quantityDelta: input.quantityDelta,
    note: input.note,
    createdByUserId: input.createdByUserId,
    ...(input.purchaseReceiptId ? { purchaseReceiptId: input.purchaseReceiptId } : {}),
    ...(input.purchaseReturnId ? { purchaseReturnId: input.purchaseReturnId } : {}),
    ...(input.saleReturnId ? { saleReturnId: input.saleReturnId } : {}),
    ...(input.saleVoidId ? { saleVoidId: input.saleVoidId } : {}),
    ...(input.stockTransferId ? { stockTransferId: input.stockTransferId } : {}),
    ...(input.stockTransferItemId ? { stockTransferItemId: input.stockTransferItemId } : {}),
    ...(input.stockCountId ? { stockCountId: input.stockCountId } : {}),
    ...(input.stockCountItemId ? { stockCountItemId: input.stockCountItemId } : {}),
  };

  return database.stockMovement.create({
    data,
    select: stockMovementSelect,
  });
}

export interface MovementListFilters {
  page: number;
  pageSize: number;
  branchId?: string | undefined;
  productId?: string | undefined;
  type?:
    | 'ADJUSTMENT'
    | 'SALE'
    | 'RETURN'
    | 'RECEIPT'
    | 'TRANSFER_IN'
    | 'TRANSFER_OUT'
    | 'OPENING_BALANCE'
    | undefined;
  reason?:
    | 'STOCK_COUNT'
    | 'DAMAGE'
    | 'LOSS'
    | 'RECEIPT'
    | 'CUSTOMER_RETURN'
    | 'PURCHASE_RETURN'
    | 'CORRECTION'
    | 'OTHER'
    | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export async function listStockMovements(
  database: DatabaseClient,
  organizationId: string,
  filters: MovementListFilters,
) {
  const where: Prisma.StockMovementWhereInput = {
    organizationId,
    ...(filters.branchId ? { branchId: filters.branchId } : {}),
    ...(filters.productId ? { productId: filters.productId } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.reason ? { reason: filters.reason } : {}),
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
    database.stockMovement.findMany({
      where,
      select: stockMovementSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.stockMovement.count({ where }),
  ]);

  return { items, total };
}

interface LowStockRow {
  id: string;
  branch_id: string;
  branch_name: string;
  branch_code: string;
  product_id: string;
  product_name: string;
  sku: string;
  barcode: string | null;
  unit: string;
  quantity: string;
  reorder_point: string;
  updated_at: Date;
}

export async function listLowStockLevels(
  database: DatabaseClient,
  organizationId: string,
  branchId: string | undefined,
  page: number,
  pageSize: number,
): Promise<{ items: LowStockRow[]; total: number }> {
  const branchFilter = branchId
    ? Prisma.sql`AND level."branch_id" = ${branchId}::uuid`
    : Prisma.empty;

  const [items, counts] = await Promise.all([
    database.$queryRaw<LowStockRow[]>`
      SELECT
        level."id",
        level."branch_id",
        branch."name" AS "branch_name",
        branch."code" AS "branch_code",
        level."product_id",
        product."name" AS "product_name",
        product."sku",
        product."barcode",
        product."unit"::text AS "unit",
        level."quantity"::text AS "quantity",
        product."reorder_point"::text AS "reorder_point",
        level."updated_at"
      FROM "inventory_levels" AS level
      JOIN "branches" AS branch
        ON branch."organization_id" = level."organization_id"
       AND branch."id" = level."branch_id"
      JOIN "products" AS product
        ON product."organization_id" = level."organization_id"
       AND product."id" = level."product_id"
      WHERE level."organization_id" = ${organizationId}::uuid
        AND branch."is_active" = true
        AND product."status" = 'ACTIVE'
        AND product."reorder_point" > 0
        AND level."quantity" <= product."reorder_point"
        ${branchFilter}
      ORDER BY (product."reorder_point" - level."quantity") DESC,
               product."name" ASC,
               branch."name" ASC
      LIMIT ${pageSize}
      OFFSET ${paginationOffset(page, pageSize)}
    `,
    database.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS "count"
      FROM "inventory_levels" AS level
      JOIN "branches" AS branch
        ON branch."organization_id" = level."organization_id"
       AND branch."id" = level."branch_id"
      JOIN "products" AS product
        ON product."organization_id" = level."organization_id"
       AND product."id" = level."product_id"
      WHERE level."organization_id" = ${organizationId}::uuid
        AND branch."is_active" = true
        AND product."status" = 'ACTIVE'
        AND product."reorder_point" > 0
        AND level."quantity" <= product."reorder_point"
        ${branchFilter}
    `,
  ]);

  return { items, total: counts[0]?.count ?? 0 };
}

export type InventoryLevelRow = Awaited<ReturnType<typeof listInventoryLevels>>['items'][number];
export type StockMovementRow = Awaited<ReturnType<typeof listStockMovements>>['items'][number];
export type { LowStockRow };
