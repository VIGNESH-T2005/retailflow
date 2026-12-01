import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const categorySelect = {
  id: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { products: true } },
} satisfies Prisma.CategorySelect;

export function findCategoryById(
  database: DatabaseClient,
  organizationId: string,
  categoryId: string,
) {
  return database.category.findUnique({
    where: { id: categoryId, organizationId },
    select: categorySelect,
  });
}

export function findCategoryByNameKey(
  database: DatabaseClient,
  organizationId: string,
  nameKey: string,
  excludeCategoryId?: string,
) {
  return database.category.findFirst({
    where: {
      organizationId,
      nameKey,
      ...(excludeCategoryId ? { id: { not: excludeCategoryId } } : {}),
    },
    select: { id: true },
  });
}

export function listCategories(database: DatabaseClient, organizationId: string, query?: string) {
  return database.category.findMany({
    where: {
      organizationId,
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: 'insensitive' as const } },
              { description: { contains: query, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    },
    select: categorySelect,
    orderBy: { name: 'asc' },
  });
}

export function createCategory(
  database: DatabaseClient,
  input: {
    organizationId: string;
    name: string;
    nameKey: string;
    description: string | null;
  },
) {
  return database.category.create({
    data: input,
    select: categorySelect,
  });
}

export function updateCategory(
  database: DatabaseClient,
  organizationId: string,
  categoryId: string,
  input: {
    name?: string;
    nameKey?: string;
    description?: string | null;
  },
) {
  return database.category.update({
    where: { id: categoryId, organizationId },
    data: input,
    select: categorySelect,
  });
}

export function deleteCategory(
  database: DatabaseClient,
  organizationId: string,
  categoryId: string,
): Promise<void> {
  return database.category
    .delete({ where: { id: categoryId, organizationId }, select: { id: true } })
    .then(() => undefined);
}

export function countProductsInCategory(
  database: DatabaseClient,
  organizationId: string,
  categoryId: string,
): Promise<number> {
  return database.product.count({ where: { organizationId, categoryId } });
}

export type CategoryRow = Awaited<ReturnType<typeof listCategories>>[number];
