import type { UpdateTaxSettingRequest } from '@retailflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchBranches,
  fetchCustomers,
  fetchRecentSales,
  fetchTaxSetting,
  searchPosProducts,
  updateTaxSetting,
} from './api';

export function useBranches(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['pos', 'branches', organizationId],
    queryFn: ({ signal }) => fetchBranches(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 60_000,
  });
}

export function useTaxSetting(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['pos', 'tax-setting', organizationId],
    queryFn: ({ signal }) => fetchTaxSetting(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 60_000,
  });
}

export function useUpdateTaxSetting(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateTaxSettingRequest) => updateTaxSetting(organizationId ?? '', input),
    onSuccess: (setting) => {
      queryClient.setQueryData(['pos', 'tax-setting', organizationId], setting);
    },
  });
}

export function useProductSearch(
  organizationId: string | undefined,
  branchId: string | undefined,
  query: string,
) {
  return useQuery({
    queryKey: ['pos', 'products', organizationId, branchId, query.trim()],
    queryFn: ({ signal }) => searchPosProducts(organizationId ?? '', branchId ?? '', query, signal),
    enabled: Boolean(organizationId && branchId),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useCustomers(organizationId: string | undefined, query: string, enabled: boolean) {
  return useQuery({
    queryKey: ['pos', 'customers', organizationId, query.trim()],
    queryFn: ({ signal }) => fetchCustomers(organizationId ?? '', query, signal),
    enabled: Boolean(organizationId && enabled),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useRecentSales(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['sales', 'recent', organizationId],
    queryFn: ({ signal }) => fetchRecentSales(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 10_000,
  });
}
