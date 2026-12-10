import type { CreateStockAdjustmentRequest, StockMovementType } from '@retailflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adjustStock, fetchInventory, fetchStockMovements, type InventoryFilters } from './api';

export function useInventory(
  organizationId: string | undefined,
  filters: InventoryFilters,
  lowStockOnly: boolean,
) {
  return useQuery({
    queryKey: [
      'inventory',
      'levels',
      organizationId,
      filters.page,
      filters.pageSize,
      filters.branchId ?? '',
      filters.q ?? '',
      lowStockOnly ? 'low' : 'all',
    ],
    queryFn: ({ signal }) => fetchInventory(organizationId ?? '', filters, lowStockOnly, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useStockMovements(
  organizationId: string | undefined,
  filters: {
    page: number;
    pageSize: number;
    branchId?: string;
    productId?: string;
    type?: StockMovementType;
  },
) {
  return useQuery({
    queryKey: [
      'inventory',
      'movements',
      organizationId,
      filters.page,
      filters.pageSize,
      filters.branchId ?? '',
      filters.productId ?? '',
      filters.type ?? '',
    ],
    queryFn: ({ signal }) => fetchStockMovements(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 5_000,
  });
}

export function useAdjustStock(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateStockAdjustmentRequest) => adjustStock(organizationId ?? '', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
