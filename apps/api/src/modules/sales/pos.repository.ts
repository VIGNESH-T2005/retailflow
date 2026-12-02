import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const posProductSelect = {
  id: true,
  name: true,
  sku: true,
  barcode: true,
  sellingPrice: true,
  taxCategory: true,
  unit: true,
  category: { select: { id: true, name: true } },
  inventoryLevels: {
    select: { quantity: true },
    take: 1,
  },
} satisfies Prisma.ProductSelect;

export function searchPosProducts(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
  query: string | undefined,
  limit: number,
) {
  return database.product.findMany({
    where: {
      organizationId,
      status: 'ACTIVE',
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: 'insensitive' } },
              { sku: { contains: query, mode: 'insensitive' } },
              { barcode: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    select: {
      ...posProductSelect,
      inventoryLevels: {
        where: { organizationId, branchId },
        select: { quantity: true },
        take: 1,
      },
    },
    orderBy: [{ name: 'asc' }],
    take: limit,
  });
}

export function findPosProductByBarcode(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
  barcode: string,
) {
  return database.product.findFirst({
    where: { organizationId, barcode, status: 'ACTIVE' },
    select: {
      ...posProductSelect,
      inventoryLevels: {
        where: { organizationId, branchId },
        select: { quantity: true },
        take: 1,
      },
    },
  });
}

export type PosProductRow = Awaited<ReturnType<typeof searchPosProducts>>[number];
