import {
  categoriesEnvelopeSchema,
  categoryEnvelopeSchema,
  productEnvelopeSchema,
  productsEnvelopeSchema,
  type Category,
  type CreateCategoryRequest,
  type CreateProductRequest,
  type PaginationMeta,
  type Product,
  type ProductStatus,
  type UpdateCategoryRequest,
  type UpdateProductRequest,
} from '@retailflow/contracts';
import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

const noContentSchema = z.null();

export interface ProductFilters {
  page: number;
  pageSize: number;
  q?: string;
  categoryId?: string;
  status?: ProductStatus;
}

export interface ProductPage {
  items: Product[];
  meta: PaginationMeta;
}

function productQuery(filters: ProductFilters): string {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.q) {
    params.set('q', filters.q);
  }

  if (filters.categoryId) {
    params.set('categoryId', filters.categoryId);
  }

  if (filters.status) {
    params.set('status', filters.status);
  }

  return params.toString();
}

export async function fetchProducts(
  organizationId: string,
  filters: ProductFilters,
  signal?: AbortSignal,
): Promise<ProductPage> {
  const envelope = await apiRequest(`/orgs/${organizationId}/products?${productQuery(filters)}`, {
    schema: productsEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return { items: envelope.data, meta: envelope.meta };
}

export async function fetchCategories(
  organizationId: string,
  signal?: AbortSignal,
): Promise<Category[]> {
  const envelope = await apiRequest(`/orgs/${organizationId}/categories`, {
    schema: categoriesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function createProduct(
  organizationId: string,
  input: CreateProductRequest,
): Promise<Product> {
  const envelope = await apiRequest(`/orgs/${organizationId}/products`, {
    schema: productEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function updateProduct(
  organizationId: string,
  productId: string,
  input: UpdateProductRequest,
): Promise<Product> {
  const envelope = await apiRequest(`/orgs/${organizationId}/products/${productId}`, {
    schema: productEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}

export async function archiveProduct(organizationId: string, productId: string): Promise<void> {
  await apiRequest(`/orgs/${organizationId}/products/${productId}`, {
    schema: noContentSchema,
    method: 'DELETE',
  });
}

export async function createCategory(
  organizationId: string,
  input: CreateCategoryRequest,
): Promise<Category> {
  const envelope = await apiRequest(`/orgs/${organizationId}/categories`, {
    schema: categoryEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function updateCategory(
  organizationId: string,
  categoryId: string,
  input: UpdateCategoryRequest,
): Promise<Category> {
  const envelope = await apiRequest(`/orgs/${organizationId}/categories/${categoryId}`, {
    schema: categoryEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}

export async function deleteCategory(organizationId: string, categoryId: string): Promise<void> {
  await apiRequest(`/orgs/${organizationId}/categories/${categoryId}`, {
    schema: noContentSchema,
    method: 'DELETE',
  });
}
