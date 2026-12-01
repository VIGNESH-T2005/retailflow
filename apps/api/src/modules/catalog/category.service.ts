import type { Category, CreateCategoryRequest, UpdateCategoryRequest } from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { normalizeNameKey } from '../../lib/decimal.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import {
  countProductsInCategory,
  createCategory,
  deleteCategory,
  findCategoryById,
  findCategoryByNameKey,
  listCategories,
  updateCategory,
  type CategoryRow,
} from './category.repository.js';

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    productCount: row._count.products,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getCategories(tenant: TenantContext, query?: string): Promise<Category[]> {
  const categories = await listCategories(prisma, tenant.organizationId, query);
  return categories.map(toCategory);
}

export async function getCategory(tenant: TenantContext, categoryId: string): Promise<Category> {
  const category = await findCategoryById(prisma, tenant.organizationId, categoryId);
  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Category not found.');
  }

  return toCategory(category);
}

export async function addCategory(
  tenant: TenantContext,
  actorUserId: string,
  input: CreateCategoryRequest,
  metadata: RequestMetadata,
): Promise<Category> {
  const nameKey = normalizeNameKey(input.name);
  if (await findCategoryByNameKey(prisma, tenant.organizationId, nameKey)) {
    throw new AppError(409, 'CONFLICT', 'A category with this name already exists.');
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const category = await createCategory(transaction, {
        organizationId: tenant.organizationId,
        name: input.name,
        nameKey,
        description: input.description ?? null,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.CATEGORY_CREATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'category',
        targetId: category.id,
        metadata: { name: category.name },
        ...auditFields(metadata),
      });

      return toCategory(category);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'A category with this name already exists.');
    }

    throw error;
  }
}

export async function editCategory(
  tenant: TenantContext,
  actorUserId: string,
  categoryId: string,
  input: UpdateCategoryRequest,
  metadata: RequestMetadata,
): Promise<Category> {
  const existing = await findCategoryById(prisma, tenant.organizationId, categoryId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Category not found.');
  }

  const nameKey = input.name ? normalizeNameKey(input.name) : undefined;
  if (
    nameKey &&
    (await findCategoryByNameKey(prisma, tenant.organizationId, nameKey, categoryId))
  ) {
    throw new AppError(409, 'CONFLICT', 'A category with this name already exists.');
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const category = await updateCategory(transaction, tenant.organizationId, categoryId, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(nameKey !== undefined ? { nameKey } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.CATEGORY_UPDATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'category',
        targetId: category.id,
        metadata: { name: category.name },
        ...auditFields(metadata),
      });

      return toCategory(category);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'A category with this name already exists.');
    }

    throw error;
  }
}

export async function removeCategory(
  tenant: TenantContext,
  actorUserId: string,
  categoryId: string,
  metadata: RequestMetadata,
): Promise<void> {
  const existing = await findCategoryById(prisma, tenant.organizationId, categoryId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Category not found.');
  }

  if ((await countProductsInCategory(prisma, tenant.organizationId, categoryId)) > 0) {
    throw new AppError(
      409,
      'CONFLICT',
      'This category still contains products. Move or archive them first.',
    );
  }

  try {
    await prisma.$transaction(async (transaction) => {
      await deleteCategory(transaction, tenant.organizationId, categoryId);

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.CATEGORY_DELETED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'category',
        targetId: categoryId,
        metadata: { name: existing.name },
        ...auditFields(metadata),
      });
    });
  } catch (error) {
    if (isForeignKeyConstraintError(error)) {
      throw new AppError(
        409,
        'CONFLICT',
        'This category still contains products. Move or archive them first.',
      );
    }

    throw error;
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return getPrismaErrorCode(error) === 'P2002';
}

function isForeignKeyConstraintError(error: unknown): boolean {
  const code = getPrismaErrorCode(error);
  return code === 'P2003' || code === 'P2014';
}

function getPrismaErrorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? (error as { code?: string }).code
    : undefined;
}
