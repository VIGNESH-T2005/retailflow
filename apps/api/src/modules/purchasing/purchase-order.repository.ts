import { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

export const purchaseOrderItemSelect = {
  id: true,
  productId: true,
  name: true,
  sku: true,
  unit: true,
  quantityOrdered: true,
  quantityReceived: true,
  quantityReturned: true,
  unitCost: true,
  taxCategory: true,
  taxRateBps: true,
  taxAmount: true,
  lineTotal: true,
} satisfies Prisma.PurchaseOrderItemSelect;

export const purchaseReceiptItemSelect = {
  id: true,
  purchaseOrderItemId: true,
  productId: true,
  quantity: true,
  unitCost: true,
  purchaseOrderItem: { select: { name: true, sku: true, unit: true } },
} satisfies Prisma.PurchaseReceiptItemSelect;

export const purchaseReceiptSelect = {
  id: true,
  receiptNumber: true,
  purchaseOrderId: true,
  note: true,
  receivedAt: true,
  createdAt: true,
  supplier: { select: { id: true, name: true, status: true } },
  branch: { select: { id: true, name: true, code: true } },
  receivedBy: { select: { id: true, displayName: true } },
  items: {
    select: purchaseReceiptItemSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.PurchaseReceiptSelect;

export const supplierInvoiceItemSelect = {
  id: true,
  purchaseOrderItemId: true,
  productId: true,
  quantity: true,
  unitCost: true,
  taxRateBps: true,
  taxAmount: true,
  lineTotal: true,
  purchaseOrderItem: { select: { name: true, sku: true, unit: true } },
} satisfies Prisma.SupplierInvoiceItemSelect;

export const supplierInvoiceSelect = {
  id: true,
  supplierInvoiceNumber: true,
  purchaseOrderId: true,
  currency: true,
  invoiceDate: true,
  dueDate: true,
  subtotal: true,
  taxTotal: true,
  total: true,
  notes: true,
  createdAt: true,
  supplier: { select: { id: true, name: true, status: true } },
  createdBy: { select: { id: true, displayName: true } },
  items: {
    select: supplierInvoiceItemSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.SupplierInvoiceSelect;

export const purchaseReturnItemSelect = {
  id: true,
  purchaseOrderItemId: true,
  productId: true,
  quantity: true,
  unitCost: true,
  purchaseOrderItem: { select: { name: true, sku: true, unit: true } },
} satisfies Prisma.PurchaseReturnItemSelect;

export const purchaseReturnSelect = {
  id: true,
  returnNumber: true,
  purchaseOrderId: true,
  reason: true,
  note: true,
  returnedAt: true,
  createdAt: true,
  supplier: { select: { id: true, name: true, status: true } },
  branch: { select: { id: true, name: true, code: true } },
  createdBy: { select: { id: true, displayName: true } },
  items: {
    select: purchaseReturnItemSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.PurchaseReturnSelect;

export const purchaseOrderSummarySelect = {
  id: true,
  orderNumber: true,
  status: true,
  currency: true,
  subtotal: true,
  taxTotal: true,
  total: true,
  expectedDate: true,
  notes: true,
  orderedAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  supplier: { select: { id: true, name: true, status: true } },
  branch: { select: { id: true, name: true, code: true } },
  createdBy: { select: { id: true, displayName: true } },
} satisfies Prisma.PurchaseOrderSelect;

export const purchaseOrderDetailSelect = {
  ...purchaseOrderSummarySelect,
  items: {
    select: purchaseOrderItemSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
  receipts: {
    select: purchaseReceiptSelect,
    orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
  },
  invoices: {
    select: supplierInvoiceSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
  returns: {
    select: purchaseReturnSelect,
    orderBy: [{ returnedAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.PurchaseOrderSelect;

export interface PurchaseOrderListFilters {
  page: number;
  pageSize: number;
  q?: string | undefined;
  supplierId?: string | undefined;
  branchId?: string | undefined;
  status?: 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED' | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export async function listPurchaseOrders(
  database: DatabaseClient,
  organizationId: string,
  filters: PurchaseOrderListFilters,
) {
  const where: Prisma.PurchaseOrderWhereInput = {
    organizationId,
    ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
    ...(filters.branchId ? { branchId: filters.branchId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.q
      ? {
          OR: [
            { orderNumber: { contains: filters.q, mode: 'insensitive' } },
            { supplier: { name: { contains: filters.q, mode: 'insensitive' } } },
          ],
        }
      : {}),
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
    database.purchaseOrder.findMany({
      where,
      select: purchaseOrderSummarySelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.purchaseOrder.count({ where }),
  ]);

  return { items, total };
}

export function findPurchaseOrderById(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderId: string,
) {
  return database.purchaseOrder.findUnique({
    where: { organizationId_id: { organizationId, id: purchaseOrderId } },
    select: purchaseOrderDetailSelect,
  });
}

export interface LockedPurchaseOrderRow {
  id: string;
  status: 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
  branch_id: string;
  supplier_id: string;
  order_number: string;
  currency: string;
}

export async function lockPurchaseOrderRow(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderId: string,
): Promise<LockedPurchaseOrderRow> {
  const rows = await database.$queryRaw<LockedPurchaseOrderRow[]>`
    SELECT
      "id",
      "status"::text AS "status",
      "branch_id",
      "supplier_id",
      "order_number",
      "currency"
    FROM "purchase_orders"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "id" = ${purchaseOrderId}::uuid
    FOR UPDATE
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Purchase order lock did not return a row.');
  }

  return row;
}

export interface CreatePurchaseOrderData {
  id: string;
  organizationId: string;
  branchId: string;
  supplierId: string;
  orderNumber: string;
  sequence: number;
  status: 'DRAFT' | 'ORDERED';
  currency: string;
  subtotal: string;
  taxTotal: string;
  total: string;
  expectedDate: Date | null;
  notes: string | null;
  createdByUserId: string;
  orderedAt: Date | null;
}

export function createPurchaseOrder(database: DatabaseClient, input: CreatePurchaseOrderData) {
  return database.purchaseOrder.create({
    data: input,
    select: { id: true },
  });
}

export interface PurchaseOrderItemData {
  organizationId: string;
  purchaseOrderId: string;
  productId: string;
  name: string;
  sku: string;
  unit: 'EACH' | 'KG' | 'G' | 'L' | 'ML' | 'PACK' | 'BOX';
  quantityOrdered: string;
  unitCost: string;
  taxCategory: 'STANDARD' | 'REDUCED' | 'ZERO' | 'EXEMPT';
  taxRateBps: number;
  taxAmount: string;
  lineTotal: string;
}

export function createPurchaseOrderItems(
  database: DatabaseClient,
  items: PurchaseOrderItemData[],
): Promise<{ count: number }> {
  return database.purchaseOrderItem.createMany({ data: items });
}

export function deleteDraftPurchaseOrderItems(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderId: string,
): Promise<{ count: number }> {
  return database.purchaseOrderItem.deleteMany({
    where: { organizationId, purchaseOrderId },
  });
}

export interface UpdatePurchaseOrderHeaderData {
  branchId?: string;
  supplierId?: string;
  expectedDate?: Date | null;
  notes?: string | null;
  subtotal?: string;
  taxTotal?: string;
  total?: string;
}

export function updatePurchaseOrderHeader(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderId: string,
  input: UpdatePurchaseOrderHeaderData,
) {
  return database.purchaseOrder.update({
    where: { organizationId_id: { organizationId, id: purchaseOrderId } },
    data: input,
    select: { id: true },
  });
}

export function updatePurchaseOrderStatus(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderId: string,
  input: {
    status: 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
    orderedAt?: Date;
    cancelledAt?: Date;
  },
) {
  return database.purchaseOrder.update({
    where: { organizationId_id: { organizationId, id: purchaseOrderId } },
    data: input,
    select: { id: true, status: true },
  });
}

export function incrementPurchaseOrderItemReceived(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderItemId: string,
  quantity: string,
) {
  return database.purchaseOrderItem.update({
    where: { organizationId_id: { organizationId, id: purchaseOrderItemId } },
    data: { quantityReceived: { increment: quantity } },
    select: { id: true, quantityReceived: true, quantityOrdered: true },
  });
}

export function incrementPurchaseOrderItemReturned(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderItemId: string,
  quantity: string,
) {
  return database.purchaseOrderItem.update({
    where: { organizationId_id: { organizationId, id: purchaseOrderItemId } },
    data: { quantityReturned: { increment: quantity } },
    select: { id: true, quantityReturned: true, quantityReceived: true },
  });
}

const purchaseProductSelect = {
  id: true,
  name: true,
  sku: true,
  unit: true,
  costPrice: true,
  taxCategory: true,
  status: true,
} satisfies Prisma.ProductSelect;

export function findPurchaseProducts(
  database: DatabaseClient,
  organizationId: string,
  productIds: string[],
) {
  return database.product.findMany({
    where: { organizationId, id: { in: productIds }, status: 'ACTIVE' },
    select: purchaseProductSelect,
  });
}

export function findPurchaseBranch(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
) {
  return database.branch.findUnique({
    where: { organizationId_id: { organizationId, id: branchId } },
    select: { id: true, name: true, code: true, isActive: true },
  });
}

export function findPurchaseSupplier(
  database: DatabaseClient,
  organizationId: string,
  supplierId: string,
) {
  return database.supplier.findUnique({
    where: { organizationId_id: { organizationId, id: supplierId } },
    select: { id: true, name: true, status: true, paymentTermsDays: true },
  });
}

export function findPurchaseOrderItems(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderId: string,
) {
  return database.purchaseOrderItem.findMany({
    where: { organizationId, purchaseOrderId },
    select: purchaseOrderItemSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

export async function allocatePurchaseOrderNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last: number }>>`
    INSERT INTO "purchase_sequences" (
      "organization_id",
      "last_order_number",
      "last_receipt_number",
      "last_return_number",
      "updated_at"
    )
    VALUES (${organizationId}::uuid, 1, 0, 0, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id") DO UPDATE
       SET "last_order_number" = "purchase_sequences"."last_order_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
    RETURNING "last_order_number" AS "last"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Purchase order number allocation did not return a value.');
  }

  return row.last;
}

export async function allocatePurchaseReceiptNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last: number }>>`
    INSERT INTO "purchase_sequences" (
      "organization_id",
      "last_order_number",
      "last_receipt_number",
      "last_return_number",
      "updated_at"
    )
    VALUES (${organizationId}::uuid, 0, 1, 0, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id") DO UPDATE
       SET "last_receipt_number" = "purchase_sequences"."last_receipt_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
    RETURNING "last_receipt_number" AS "last"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Purchase receipt number allocation did not return a value.');
  }

  return row.last;
}

export async function allocatePurchaseReturnNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last: number }>>`
    INSERT INTO "purchase_sequences" (
      "organization_id",
      "last_order_number",
      "last_receipt_number",
      "last_return_number",
      "updated_at"
    )
    VALUES (${organizationId}::uuid, 0, 0, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id") DO UPDATE
       SET "last_return_number" = "purchase_sequences"."last_return_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
    RETURNING "last_return_number" AS "last"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Purchase return number allocation did not return a value.');
  }

  return row.last;
}

export async function findInvoicedQuantities(
  database: DatabaseClient,
  organizationId: string,
  purchaseOrderItemIds: string[],
): Promise<Map<string, string>> {
  if (purchaseOrderItemIds.length === 0) {
    return new Map();
  }

  const rows = await database.$queryRaw<Array<{ purchaseOrderItemId: string; quantity: string }>>`
    SELECT
      "purchase_order_item_id" AS "purchaseOrderItemId",
      SUM("quantity")::text AS "quantity"
    FROM "supplier_invoice_items"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "purchase_order_item_id" IN (${Prisma.join(purchaseOrderItemIds)})
    GROUP BY "purchase_order_item_id"
  `;

  return new Map(rows.map((row) => [row.purchaseOrderItemId, row.quantity]));
}

export interface CreatePurchaseReceiptData {
  id: string;
  organizationId: string;
  purchaseOrderId: string;
  supplierId: string;
  branchId: string;
  receiptNumber: string;
  sequence: number;
  note: string | null;
  idempotencyKey: string;
  requestHash: string;
  receivedByUserId: string;
  receivedAt: Date;
}

export function createPurchaseReceipt(database: DatabaseClient, input: CreatePurchaseReceiptData) {
  return database.purchaseReceipt.create({
    data: input,
    select: { id: true, receiptNumber: true },
  });
}

export interface CreatePurchaseReceiptItemData {
  organizationId: string;
  purchaseReceiptId: string;
  purchaseOrderItemId: string;
  productId: string;
  quantity: string;
  unitCost: string;
}

export function createPurchaseReceiptItems(
  database: DatabaseClient,
  items: CreatePurchaseReceiptItemData[],
): Promise<{ count: number }> {
  return database.purchaseReceiptItem.createMany({ data: items });
}

export interface CreatePurchaseStockMovementData {
  organizationId: string;
  branchId: string;
  productId: string;
  quantityDelta: string;
  note: string;
  createdByUserId: string;
}

export function createPurchaseReceiptStockMovements(
  database: DatabaseClient,
  purchaseReceiptId: string,
  movements: CreatePurchaseStockMovementData[],
): Promise<{ count: number }> {
  return database.stockMovement.createMany({
    data: movements.map((movement) => ({
      ...movement,
      type: 'RECEIPT',
      reason: 'RECEIPT',
      purchaseReceiptId,
    })),
  });
}

export function createPurchaseReturnStockMovements(
  database: DatabaseClient,
  purchaseReturnId: string,
  movements: CreatePurchaseStockMovementData[],
): Promise<{ count: number }> {
  return database.stockMovement.createMany({
    data: movements.map((movement) => ({
      ...movement,
      type: 'RETURN',
      reason: 'PURCHASE_RETURN',
      purchaseReturnId,
    })),
  });
}

export function findPurchaseReceiptById(
  database: DatabaseClient,
  organizationId: string,
  purchaseReceiptId: string,
) {
  return database.purchaseReceipt.findUnique({
    where: { organizationId_id: { organizationId, id: purchaseReceiptId } },
    select: purchaseReceiptSelect,
  });
}

export function findPurchaseReceiptByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.purchaseReceipt.findUnique({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey },
    },
    select: { ...purchaseReceiptSelect, requestHash: true },
  });
}

export interface CreateSupplierInvoiceData {
  id: string;
  organizationId: string;
  purchaseOrderId: string;
  supplierId: string;
  supplierInvoiceNumber: string;
  invoiceDate: Date;
  dueDate: Date | null;
  currency: string;
  subtotal: string;
  taxTotal: string;
  total: string;
  notes: string | null;
  createdByUserId: string;
}

export function createSupplierInvoice(database: DatabaseClient, input: CreateSupplierInvoiceData) {
  return database.supplierInvoice.create({
    data: input,
    select: { id: true },
  });
}

export interface CreateSupplierInvoiceItemData {
  organizationId: string;
  supplierInvoiceId: string;
  purchaseOrderItemId: string;
  productId: string;
  quantity: string;
  unitCost: string;
  taxRateBps: number;
  taxAmount: string;
  lineTotal: string;
}

export function createSupplierInvoiceItems(
  database: DatabaseClient,
  items: CreateSupplierInvoiceItemData[],
): Promise<{ count: number }> {
  return database.supplierInvoiceItem.createMany({ data: items });
}

export function findSupplierInvoiceById(
  database: DatabaseClient,
  organizationId: string,
  supplierInvoiceId: string,
) {
  return database.supplierInvoice.findUnique({
    where: { organizationId_id: { organizationId, id: supplierInvoiceId } },
    select: supplierInvoiceSelect,
  });
}

export function findSupplierInvoiceByNumber(
  database: DatabaseClient,
  organizationId: string,
  supplierId: string,
  supplierInvoiceNumber: string,
) {
  return database.supplierInvoice.findUnique({
    where: {
      organizationId_supplierId_supplierInvoiceNumber: {
        organizationId,
        supplierId,
        supplierInvoiceNumber,
      },
    },
    select: { id: true },
  });
}

export async function listSupplierInvoices(
  database: DatabaseClient,
  organizationId: string,
  filters: {
    page: number;
    pageSize: number;
    supplierId?: string | undefined;
    purchaseOrderId?: string | undefined;
  },
) {
  const where: Prisma.SupplierInvoiceWhereInput = {
    organizationId,
    ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
    ...(filters.purchaseOrderId ? { purchaseOrderId: filters.purchaseOrderId } : {}),
  };

  const [items, total] = await Promise.all([
    database.supplierInvoice.findMany({
      where,
      select: supplierInvoiceSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.supplierInvoice.count({ where }),
  ]);

  return { items, total };
}

export interface CreatePurchaseReturnData {
  id: string;
  organizationId: string;
  purchaseOrderId: string;
  supplierId: string;
  branchId: string;
  returnNumber: string;
  sequence: number;
  reason: 'DAMAGED' | 'EXPIRED' | 'WRONG_ITEM' | 'EXCESS' | 'QUALITY' | 'OTHER';
  note: string | null;
  idempotencyKey: string;
  requestHash: string;
  createdByUserId: string;
  returnedAt: Date;
}

export function createPurchaseReturn(database: DatabaseClient, input: CreatePurchaseReturnData) {
  return database.purchaseReturn.create({
    data: input,
    select: { id: true, returnNumber: true },
  });
}

export interface CreatePurchaseReturnItemData {
  organizationId: string;
  purchaseReturnId: string;
  purchaseOrderItemId: string;
  productId: string;
  quantity: string;
  unitCost: string;
}

export function createPurchaseReturnItems(
  database: DatabaseClient,
  items: CreatePurchaseReturnItemData[],
): Promise<{ count: number }> {
  return database.purchaseReturnItem.createMany({ data: items });
}

export function findPurchaseReturnById(
  database: DatabaseClient,
  organizationId: string,
  purchaseReturnId: string,
) {
  return database.purchaseReturn.findUnique({
    where: { organizationId_id: { organizationId, id: purchaseReturnId } },
    select: purchaseReturnSelect,
  });
}

export function findPurchaseReturnByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.purchaseReturn.findUnique({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey },
    },
    select: { ...purchaseReturnSelect, requestHash: true },
  });
}

export async function listPurchaseReturns(
  database: DatabaseClient,
  organizationId: string,
  filters: {
    page: number;
    pageSize: number;
    supplierId?: string | undefined;
    purchaseOrderId?: string | undefined;
  },
) {
  const where: Prisma.PurchaseReturnWhereInput = {
    organizationId,
    ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
    ...(filters.purchaseOrderId ? { purchaseOrderId: filters.purchaseOrderId } : {}),
  };

  const [items, total] = await Promise.all([
    database.purchaseReturn.findMany({
      where,
      select: purchaseReturnSelect,
      orderBy: [{ returnedAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.purchaseReturn.count({ where }),
  ]);

  return { items, total };
}

export type PurchaseOrderRow = Awaited<ReturnType<typeof listPurchaseOrders>>['items'][number];
export type PurchaseOrderDetailRow = NonNullable<Awaited<ReturnType<typeof findPurchaseOrderById>>>;
export type PurchaseOrderItemRow = PurchaseOrderDetailRow['items'][number];
export type PurchaseReceiptRow = NonNullable<Awaited<ReturnType<typeof findPurchaseReceiptById>>>;
export type PurchaseReceiptWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findPurchaseReceiptByIdempotencyKey>>
>;
export type SupplierInvoiceRow = NonNullable<Awaited<ReturnType<typeof findSupplierInvoiceById>>>;
export type PurchaseReturnRow = NonNullable<Awaited<ReturnType<typeof findPurchaseReturnById>>>;
export type PurchaseReturnWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findPurchaseReturnByIdempotencyKey>>
>;
export type PurchaseProductRow = Awaited<ReturnType<typeof findPurchaseProducts>>[number];
