import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  fetchPurchaseOrder,
  fetchPurchaseOrders,
  fetchPurchaseReturns,
  fetchSupplierInvoices,
  fetchSuppliers,
} from './api';

export function useSuppliers(organizationId: string | undefined, query: string) {
  return useQuery({
    queryKey: ['suppliers', organizationId, query.trim()],
    queryFn: ({ signal }) => fetchSuppliers(organizationId ?? '', query, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function usePurchaseOrders(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['purchases', 'list', organizationId],
    queryFn: ({ signal }) => fetchPurchaseOrders(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 10_000,
  });
}

export function usePurchaseOrder(
  organizationId: string | undefined,
  purchaseOrderId: string | undefined,
) {
  return useQuery({
    queryKey: ['purchases', 'detail', organizationId, purchaseOrderId],
    queryFn: ({ signal }) =>
      fetchPurchaseOrder(organizationId ?? '', purchaseOrderId ?? '', signal),
    enabled: Boolean(organizationId && purchaseOrderId),
    staleTime: 5_000,
  });
}

export function useSupplierInvoices(
  organizationId: string | undefined,
  supplierId: string | undefined,
) {
  return useQuery({
    queryKey: ['purchases', 'invoices', organizationId, supplierId],
    queryFn: ({ signal }) => fetchSupplierInvoices(organizationId ?? '', supplierId, signal),
    enabled: Boolean(organizationId),
    staleTime: 15_000,
  });
}

export function usePurchaseReturns(
  organizationId: string | undefined,
  supplierId: string | undefined,
) {
  return useQuery({
    queryKey: ['purchases', 'returns', organizationId, supplierId],
    queryFn: ({ signal }) => fetchPurchaseReturns(organizationId ?? '', supplierId, signal),
    enabled: Boolean(organizationId),
    staleTime: 15_000,
  });
}
