import type {
  CreateProductRequest,
  PaginationMeta,
  Product,
  ProductListQuery,
  UpdateProductRequest,
} from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { formatMoney, formatQuantity } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { findCategoryById } from './category.repository.js';
import {
  createProduct,
  findActiveProductByBarcode,
  findProductByBarcode,
  findProductById,
  findProductBySku,
  listProducts,
  updateProduct,
  type ProductRow,
  type ProductUpdateData,
} from './product.repository.js';

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    barcode: row.barcode,
    hsnCode: row.hsnCode,
    category: row.category,
    costPrice: formatMoney(row.costPrice),
    sellingPrice: formatMoney(row.sellingPrice),
    taxCategory: row.taxCategory,
    unit: row.unit,
    status: row.status,
    reorderPoint: formatQuantity(row.reorderPoint),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertCategory(tenant: TenantContext, categoryId: string): Promise<void> {
  const category = await findCategoryById(prisma, tenant.organizationId, categoryId);
  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'Category not found.');
  }
}

export async function getProducts(
  tenant: TenantContext,
  query: ProductListQuery,
): Promise<{ items: Product[]; meta: PaginationMeta }> {
  const { items, total } = await listProducts(prisma, tenant.organizationId, query);
  return {
    items: items.map(toProduct),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getProduct(tenant: TenantContext, productId: string): Promise<Product> {
  const product = await findProductById(prisma, tenant.organizationId, productId);
  if (!product) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found.');
  }

  return toProduct(product);
}

export async function getProductByBarcode(
  tenant: TenantContext,
  barcode: string,
): Promise<Product> {
  const product = await findActiveProductByBarcode(prisma, tenant.organizationId, barcode);
  if (!product) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found.');
  }

  return toProduct(product);
}

export async function addProduct(
  tenant: TenantContext,
  actorUserId: string,
  input: CreateProductRequest,
  metadata: RequestMetadata,
): Promise<Product> {
  await assertCategory(tenant, input.categoryId);

  if (await findProductBySku(prisma, tenant.organizationId, input.sku)) {
    throw new AppError(409, 'CONFLICT', 'A product with this SKU already exists.');
  }

  if (input.barcode && (await findProductByBarcode(prisma, tenant.organizationId, input.barcode))) {
    throw new AppError(409, 'CONFLICT', 'A product with this barcode already exists.');
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const product = await createProduct(transaction, {
        organizationId: tenant.organizationId,
        categoryId: input.categoryId,
        name: input.name,
        sku: input.sku,
        barcode: input.barcode ?? null,
        hsnCode: input.hsnCode ?? null,
        costPrice: input.costPrice,
        sellingPrice: input.sellingPrice,
        taxCategory: input.taxCategory,
        unit: input.unit,
        status: input.status,
        reorderPoint: input.reorderPoint,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.PRODUCT_CREATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'product',
        targetId: product.id,
        metadata: { sku: product.sku, name: product.name },
        ...auditFields(metadata),
      });

      return toProduct(product);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'A product with this SKU or barcode already exists.');
    }

    throw error;
  }
}

export async function editProduct(
  tenant: TenantContext,
  actorUserId: string,
  productId: string,
  input: UpdateProductRequest,
  metadata: RequestMetadata,
): Promise<Product> {
  const existing = await findProductById(prisma, tenant.organizationId, productId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found.');
  }

  if (input.categoryId !== undefined) {
    await assertCategory(tenant, input.categoryId);
  }

  if (
    input.sku !== undefined &&
    (await findProductBySku(prisma, tenant.organizationId, input.sku, productId))
  ) {
    throw new AppError(409, 'CONFLICT', 'A product with this SKU already exists.');
  }

  if (
    typeof input.barcode === 'string' &&
    (await findProductByBarcode(prisma, tenant.organizationId, input.barcode, productId))
  ) {
    throw new AppError(409, 'CONFLICT', 'A product with this barcode already exists.');
  }

  const data: ProductUpdateData = {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.sku !== undefined ? { sku: input.sku } : {}),
    ...(input.barcode !== undefined ? { barcode: input.barcode } : {}),
    ...(input.hsnCode !== undefined ? { hsnCode: input.hsnCode } : {}),
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
    ...(input.costPrice !== undefined ? { costPrice: input.costPrice } : {}),
    ...(input.sellingPrice !== undefined ? { sellingPrice: input.sellingPrice } : {}),
    ...(input.taxCategory !== undefined ? { taxCategory: input.taxCategory } : {}),
    ...(input.unit !== undefined ? { unit: input.unit } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.reorderPoint !== undefined ? { reorderPoint: input.reorderPoint } : {}),
  };

  try {
    return await prisma.$transaction(async (transaction) => {
      const product = await updateProduct(transaction, tenant.organizationId, productId, data);

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.PRODUCT_UPDATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'product',
        targetId: product.id,
        metadata: { sku: product.sku, fields: Object.keys(input) },
        ...auditFields(metadata),
      });

      return toProduct(product);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'A product with this SKU or barcode already exists.');
    }

    throw error;
  }
}

export async function archiveProduct(
  tenant: TenantContext,
  actorUserId: string,
  productId: string,
  metadata: RequestMetadata,
): Promise<void> {
  const existing = await findProductById(prisma, tenant.organizationId, productId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found.');
  }

  await prisma.$transaction(async (transaction) => {
    await updateProduct(transaction, tenant.organizationId, productId, { status: 'ARCHIVED' });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.PRODUCT_ARCHIVED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'product',
      targetId: productId,
      metadata: { sku: existing.sku },
      ...auditFields(metadata),
    });
  });
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
