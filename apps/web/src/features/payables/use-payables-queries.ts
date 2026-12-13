import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  fetchPayables,
  fetchSupplierPayments,
  type PayableFilters,
  type SupplierPaymentFilters,
} from './api';

export function usePayables(organizationId: string | undefined, filters: PayableFilters) {
  return useQuery({
    queryKey: ['payables', 'list', organizationId, filters],
    queryFn: ({ signal }) => fetchPayables(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useSupplierPayments(
  organizationId: string | undefined,
  filters: SupplierPaymentFilters,
) {
  return useQuery({
    queryKey: ['payables', 'payments', organizationId, filters],
    queryFn: ({ signal }) => fetchSupplierPayments(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useSupplierOutstandingPayables(
  organizationId: string | undefined,
  supplierId: string | undefined,
) {
  return useQuery({
    queryKey: ['payables', 'outstanding', organizationId, supplierId],
    queryFn: ({ signal }) =>
      fetchPayables(
        organizationId ?? '',
        {
          page: 1,
          pageSize: 100,
          status: 'OUTSTANDING',
          ...(supplierId ? { supplierId } : {}),
        },
        signal,
      ),
    enabled: Boolean(organizationId && supplierId),
    staleTime: 5_000,
  });
}
