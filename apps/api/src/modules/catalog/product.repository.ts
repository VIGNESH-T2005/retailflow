import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const productSelect = {
  id: true,
  name: true,
  sku: true,
  barcode: true,
  hsnCode: true,
  costPrice: true,
  sellingPrice: true,
  taxCategory: true,
  unit: true,
  status: true,
  reorderPoint: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
} satisfies Prisma.ProductSelect;

export function findProductById(
  database: DatabaseClient,
  organizationId: string,
  productId: string,
) {
  return database.product.findUnique({
    where: { id: productId, organizationId },
    select: productSelect,
  });
}

export function findActiveProductByBarcode(
  database: DatabaseClient,
  organizationId: string,
  barcode: string,
) {
  return database.product.findFirst({
    where: { organizationId, barcode, status: 'ACTIVE' },
    select: productSelect,
  });
}

export function findProductBySku(
  database: DatabaseClient,
  organizationId: string,
  sku: string,
  excludeProductId?: string,
) {
  return database.product.findFirst({
    where: {
      organizationId,
      sku,
      ...(excludeProductId ? { id: { not: excludeProductId } } : {}),
    },
    select: { id: true },
  });
}

export function findProductByBarcode(
  database: DatabaseClient,
  organizationId: string,
  barcode: string,
  excludeProductId?: string,
) {
  return database.product.findFirst({
    where: {
      organizationId,
      barcode,
      ...(excludeProductId ? { id: { not: excludeProductId } } : {}),
    },
    select: { id: true },
  });
}

export interface ProductListFilters {
  page: number;
  pageSize: number;
  q?: string | undefined;
  categoryId?: string | undefined;
  status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' | undefined;
}

export async function listProducts(
  database: DatabaseClient,
  organizationId: string,
  filters: ProductListFilters,
) {
  const where: Prisma.ProductWhereInput = {
    organizationId,
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.q
      ? {
          OR: [
            { name: { contains: filters.q, mode: 'insensitive' } },
            { sku: { contains: filters.q, mode: 'insensitive' } },
            { barcode: { contains: filters.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    database.product.findMany({
      where,
      select: productSelect,
      orderBy: { name: 'asc' },
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
    }),
    database.product.count({ where }),
  ]);

  return { items, total };
}

export function createProduct(
  database: DatabaseClient,
  input: {
    organizationId: string;
    categoryId: string;
    name: string;
    sku: string;
    barcode: string | null;
    hsnCode: string | null;
    costPrice: string;
    sellingPrice: string;
    taxCategory: 'STANDARD' | 'REDUCED' | 'ZERO' | 'EXEMPT';
    unit: 'EACH' | 'KG' | 'G' | 'L' | 'ML' | 'PACK' | 'BOX';
    status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
    reorderPoint: string;
  },
) {
  return database.product.create({
    data: input,
    select: productSelect,
  });
}

export interface ProductUpdateData {
  name?: string;
  sku?: string;
  barcode?: string | null;
  hsnCode?: string | null;
  categoryId?: string;
  costPrice?: string;
  sellingPrice?: string;
  taxCategory?: 'STANDARD' | 'REDUCED' | 'ZERO' | 'EXEMPT';
  unit?: 'EACH' | 'KG' | 'G' | 'L' | 'ML' | 'PACK' | 'BOX';
  status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  reorderPoint?: string;
}

export function updateProduct(
  database: DatabaseClient,
  organizationId: string,
  productId: string,
  input: ProductUpdateData,
) {
  return database.product.update({
    where: { id: productId, organizationId },
    data: input,
    select: productSelect,
  });
}

export type ProductRow = Awaited<ReturnType<typeof listProducts>>['items'][number];
