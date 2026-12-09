import type { SaleReturnStatus } from '@retailflow/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  fetchCreditNote,
  fetchReturnableSales,
  fetchSaleExchanges,
  fetchSaleReturnable,
  fetchSaleReturns,
} from './api';

export function useReturnableSales(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['returns', 'sales', organizationId],
    queryFn: ({ signal }) => fetchReturnableSales(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 10_000,
  });
}

export function useSaleReturnable(organizationId: string | undefined, saleId: string | undefined) {
  return useQuery({
    queryKey: ['returns', 'returnable', organizationId, saleId],
    queryFn: ({ signal }) => fetchSaleReturnable(organizationId ?? '', saleId ?? '', signal),
    enabled: Boolean(organizationId && saleId),
    staleTime: 5_000,
  });
}

export function useSaleReturns(organizationId: string | undefined, status?: SaleReturnStatus) {
  return useQuery({
    queryKey: ['returns', 'list', organizationId, status],
    queryFn: ({ signal }) => fetchSaleReturns(organizationId ?? '', status, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 5_000,
  });
}

export function useCreditNote(organizationId: string | undefined, saleReturnId: string | null) {
  return useQuery({
    queryKey: ['returns', 'credit-note', organizationId, saleReturnId],
    queryFn: ({ signal }) => fetchCreditNote(organizationId ?? '', saleReturnId ?? '', signal),
    enabled: Boolean(organizationId && saleReturnId),
    staleTime: 60_000,
  });
}

export function useSaleExchanges(organizationId: string | undefined, saleId: string | undefined) {
  return useQuery({
    queryKey: ['returns', 'exchanges', organizationId, saleId],
    queryFn: ({ signal }) => fetchSaleExchanges(organizationId ?? '', saleId ?? '', signal),
    enabled: Boolean(organizationId && saleId),
    staleTime: 10_000,
  });
}
