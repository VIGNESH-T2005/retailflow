import type { CreateStockCountRequest, SaveStockCountCountsRequest } from '@retailflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelStockCount,
  createStockCount,
  fetchStockCount,
  fetchStockCounts,
  postStockCount,
  saveStockCountCounts,
  type StockCountFilters,
} from './api';

export function useStockCounts(organizationId: string | undefined, filters: StockCountFilters) {
  return useQuery({
    queryKey: [
      'stock-counts',
      'list',
      organizationId,
      filters.page,
      filters.pageSize,
      filters.status ?? '',
      filters.branchId ?? '',
      filters.q ?? '',
    ],
    queryFn: ({ signal }) => fetchStockCounts(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useStockCount(organizationId: string | undefined, stockCountId: string | null) {
  return useQuery({
    queryKey: ['stock-counts', 'detail', organizationId, stockCountId],
    queryFn: ({ signal }) => fetchStockCount(organizationId ?? '', stockCountId ?? '', signal),
    enabled: Boolean(organizationId && stockCountId),
    staleTime: 5_000,
  });
}

function useInvalidateStockCounts(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: ['stock-counts'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({
      queryKey: ['pos', 'products', organizationId],
    });
  };
}

export function useCreateStockCount(organizationId: string | undefined) {
  const invalidate = useInvalidateStockCounts(organizationId);

  return useMutation({
    mutationFn: (input: CreateStockCountRequest) =>
      createStockCount(organizationId ?? '', crypto.randomUUID(), input),
    onSuccess: invalidate,
  });
}

export function useSaveStockCountCounts(organizationId: string | undefined) {
  const invalidate = useInvalidateStockCounts(organizationId);

  return useMutation({
    mutationFn: ({
      stockCountId,
      input,
    }: {
      stockCountId: string;
      input: SaveStockCountCountsRequest;
    }) => saveStockCountCounts(organizationId ?? '', stockCountId, input),
    onSuccess: invalidate,
  });
}

export function usePostStockCount(organizationId: string | undefined) {
  const invalidate = useInvalidateStockCounts(organizationId);

  return useMutation({
    mutationFn: (stockCountId: string) => postStockCount(organizationId ?? '', stockCountId),
    onSuccess: invalidate,
  });
}

export function useCancelStockCount(organizationId: string | undefined) {
  const invalidate = useInvalidateStockCounts(organizationId);

  return useMutation({
    mutationFn: (stockCountId: string) => cancelStockCount(organizationId ?? '', stockCountId),
    onSuccess: invalidate,
  });
}
