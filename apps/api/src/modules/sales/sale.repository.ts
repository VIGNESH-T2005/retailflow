import type { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

const saleItemSelect = {
  id: true,
  productId: true,
  name: true,
  sku: true,
  barcode: true,
  hsnCode: true,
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
} satisfies Prisma.SaleItemSelect;

const paymentSelect = {
  id: true,
  method: true,
  status: true,
  amount: true,
  tenderedAmount: true,
  changeAmount: true,
  reference: true,
  createdAt: true,
} satisfies Prisma.PaymentSelect;

const invoiceSelect = {
  id: true,
  saleId: true,
  invoiceNumber: true,
  sequence: true,
  status: true,
  currency: true,
  issuedAt: true,
  snapshot: true,
} satisfies Prisma.InvoiceSelect;

const saleSelect = {
  id: true,
  status: true,
  currency: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  amountPaid: true,
  changeDue: true,
  pricesIncludeTax: true,
  notes: true,
  completedAt: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true } },
  customer: {
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      gstin: true,
      address: true,
    },
  },
  createdBy: { select: { id: true, displayName: true } },
  items: { select: saleItemSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  payments: { select: paymentSelect, orderBy: [{ sequence: 'asc' }, { id: 'asc' }] },
  invoice: { select: invoiceSelect },
} satisfies Prisma.SaleSelect;

export function findSaleById(database: DatabaseClient, organizationId: string, saleId: string) {
  return database.sale.findUnique({
    where: { organizationId_id: { organizationId, id: saleId } },
    select: saleSelect,
  });
}

export function updateSaleStatus(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
  status: 'COMPLETED' | 'VOIDED',
) {
  return database.sale.update({
    where: { organizationId_id: { organizationId, id: saleId } },
    data: { status },
    select: { id: true, status: true },
  });
}

export function updateInvoiceStatus(
  database: DatabaseClient,
  organizationId: string,
  saleId: string,
  status: 'ISSUED' | 'VOIDED',
) {
  return database.invoice.update({
    where: { organizationId_saleId: { organizationId, saleId } },
    data: { status },
    select: { id: true, status: true },
  });
}

export function findSaleByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.sale.findUnique({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey },
    },
    select: { ...saleSelect, requestHash: true },
  });
}

export interface SaleListFilters {
  page: number;
  pageSize: number;
  branchId?: string | undefined;
  customerId?: string | undefined;
}

export async function listSales(
  database: DatabaseClient,
  organizationId: string,
  filters: SaleListFilters,
) {
  const where: Prisma.SaleWhereInput = {
    organizationId,
    ...(filters.branchId ? { branchId: filters.branchId } : {}),
    ...(filters.customerId ? { customerId: filters.customerId } : {}),
  };

  const [items, total] = await Promise.all([
    database.sale.findMany({
      where,
      select: saleSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.sale.count({ where }),
  ]);

  return { items, total };
}

export interface CreateSaleData {
  id: string;
  organizationId: string;
  branchId: string;
  customerId: string | null;
  currency: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  amountPaid: string;
  changeDue: string;
  pricesIncludeTax: boolean;
  notes: string | null;
  idempotencyKey: string;
  requestHash: string;
  createdByUserId: string;
  completedAt: Date;
}

export function createSale(database: DatabaseClient, input: CreateSaleData) {
  return database.sale.create({
    data: input,
    select: { id: true },
  });
}

export interface CreateSaleItemData {
  organizationId: string;
  saleId: string;
  productId: string;
  name: string;
  sku: string;
  barcode: string | null;
  hsnCode: string | null;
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
  costPrice: string;
}

export function createSaleItems(
  database: DatabaseClient,
  items: CreateSaleItemData[],
): Promise<{ count: number }> {
  return database.saleItem.createMany({ data: items });
}

export interface CreatePaymentData {
  id: string;
  organizationId: string;
  saleId: string;
  method: 'CASH' | 'UPI' | 'CARD' | 'STORE_CREDIT';
  sequence: number;
  amount: string;
  tenderedAmount: string | null;
  changeAmount: string | null;
  reference: string | null;
  createdByUserId: string;
}

export function createPayments(
  database: DatabaseClient,
  payments: CreatePaymentData[],
): Promise<{ count: number }> {
  return database.payment.createMany({ data: payments });
}

export interface CreateInvoiceData {
  organizationId: string;
  saleId: string;
  invoiceNumber: string;
  sequence: number;
  status: 'ISSUED';
  currency: string;
  snapshot: Prisma.InputJsonValue;
  issuedAt: Date;
}

export function createInvoice(database: DatabaseClient, input: CreateInvoiceData) {
  return database.invoice.create({
    data: input,
    select: { id: true, invoiceNumber: true },
  });
}

export interface CreateSaleStockMovementData {
  organizationId: string;
  branchId: string;
  productId: string;
  saleId: string;
  quantityDelta: string;
  note: string;
  createdByUserId: string;
}

export function createSaleStockMovements(
  database: DatabaseClient,
  movements: CreateSaleStockMovementData[],
): Promise<{ count: number }> {
  return database.stockMovement.createMany({
    data: movements.map((movement) => ({
      ...movement,
      type: 'SALE',
    })),
  });
}

const checkoutProductSelect = {
  id: true,
  name: true,
  sku: true,
  barcode: true,
  hsnCode: true,
  unit: true,
  sellingPrice: true,
  costPrice: true,
  taxCategory: true,
  status: true,
} satisfies Prisma.ProductSelect;

export function findCheckoutProducts(
  database: DatabaseClient,
  organizationId: string,
  productIds: string[],
) {
  return database.product.findMany({
    where: { organizationId, id: { in: productIds }, status: 'ACTIVE' },
    select: checkoutProductSelect,
  });
}

export function findSaleBranch(database: DatabaseClient, organizationId: string, branchId: string) {
  return database.branch.findUnique({
    where: { organizationId_id: { organizationId, id: branchId } },
    select: { id: true, name: true, code: true, isActive: true },
  });
}

export function findSaleCustomer(
  database: DatabaseClient,
  organizationId: string,
  customerId: string,
) {
  return database.customer.findUnique({
    where: { organizationId_id: { organizationId, id: customerId } },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      gstin: true,
      address: true,
    },
  });
}

export type CheckoutProductRow = Awaited<ReturnType<typeof findCheckoutProducts>>[number];
export type SaleRow = Awaited<ReturnType<typeof listSales>>['items'][number];
export type SaleDetailRow = NonNullable<Awaited<ReturnType<typeof findSaleById>>>;
export type SaleWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findSaleByIdempotencyKey>>
>;
