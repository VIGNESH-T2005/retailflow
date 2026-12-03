import { useQuery } from '@tanstack/react-query';
import { fetchDashboardSales, fetchLowStock } from './api';

export function useDashboardSales(organizationId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['dashboard', 'sales', organizationId],
    queryFn: ({ signal }) => fetchDashboardSales(organizationId ?? '', signal),
    enabled: Boolean(organizationId) && enabled,
    staleTime: 15_000,
  });
}

export function useLowStock(organizationId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['dashboard', 'low-stock', organizationId],
    queryFn: ({ signal }) => fetchLowStock(organizationId ?? '', signal),
    enabled: Boolean(organizationId) && enabled,
    staleTime: 30_000,
  });
}
