import type {
  CreateCategoryRequest,
  CreateProductRequest,
  UpdateCategoryRequest,
  UpdateProductRequest,
} from '@retailflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  archiveProduct,
  createCategory,
  createProduct,
  deleteCategory,
  fetchCategories,
  fetchProducts,
  updateCategory,
  updateProduct,
  type ProductFilters,
} from './api';

export function useCategories(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['catalog', 'categories', organizationId],
    queryFn: ({ signal }) => fetchCategories(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 30_000,
  });
}

export function useProducts(organizationId: string | undefined, filters: ProductFilters) {
  return useQuery({
    queryKey: [
      'catalog',
      'products',
      organizationId,
      filters.page,
      filters.pageSize,
      filters.q ?? '',
      filters.categoryId ?? '',
      filters.status ?? '',
    ],
    queryFn: ({ signal }) => fetchProducts(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useCreateProduct(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateProductRequest) => createProduct(organizationId ?? '', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateProduct(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: { productId: string; input: UpdateProductRequest }) =>
      updateProduct(organizationId ?? '', variables.productId, variables.input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['pos'] });
    },
  });
}

export function useArchiveProduct(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (productId: string) => archiveProduct(organizationId ?? '', productId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['pos'] });
    },
  });
}

export function useCreateCategory(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateCategoryRequest) => createCategory(organizationId ?? '', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useUpdateCategory(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: { categoryId: string; input: UpdateCategoryRequest }) =>
      updateCategory(organizationId ?? '', variables.categoryId, variables.input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useDeleteCategory(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (categoryId: string) => deleteCategory(organizationId ?? '', categoryId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}
