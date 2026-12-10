import type { CreateStockTransferRequest } from '@retailflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelTransfer,
  createTransfer,
  dispatchTransfer,
  fetchTransfer,
  fetchTransfers,
  receiveTransfer,
  type TransferFilters,
} from './api';

export function useTransfers(organizationId: string | undefined, filters: TransferFilters) {
  return useQuery({
    queryKey: [
      'transfers',
      'list',
      organizationId,
      filters.page,
      filters.pageSize,
      filters.status ?? '',
      filters.branchId ?? '',
      filters.q ?? '',
    ],
    queryFn: ({ signal }) => fetchTransfers(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useTransfer(organizationId: string | undefined, transferId: string | null) {
  return useQuery({
    queryKey: ['transfers', 'detail', organizationId, transferId],
    queryFn: ({ signal }) => fetchTransfer(organizationId ?? '', transferId ?? '', signal),
    enabled: Boolean(organizationId && transferId),
    staleTime: 5_000,
  });
}

function useInvalidateTransfers(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: ['transfers'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({
      queryKey: ['pos', 'products', organizationId],
    });
  };
}

export function useCreateTransfer(organizationId: string | undefined) {
  const invalidate = useInvalidateTransfers(organizationId);

  return useMutation({
    mutationFn: (input: CreateStockTransferRequest) =>
      createTransfer(organizationId ?? '', crypto.randomUUID(), input),
    onSuccess: invalidate,
  });
}

export function useDispatchTransfer(organizationId: string | undefined) {
  const invalidate = useInvalidateTransfers(organizationId);

  return useMutation({
    mutationFn: (transferId: string) => dispatchTransfer(organizationId ?? '', transferId),
    onSuccess: invalidate,
  });
}

export function useReceiveTransfer(organizationId: string | undefined) {
  const invalidate = useInvalidateTransfers(organizationId);

  return useMutation({
    mutationFn: (transferId: string) => receiveTransfer(organizationId ?? '', transferId),
    onSuccess: invalidate,
  });
}

export function useCancelTransfer(organizationId: string | undefined) {
  const invalidate = useInvalidateTransfers(organizationId);

  return useMutation({
    mutationFn: (transferId: string) => cancelTransfer(organizationId ?? '', transferId),
    onSuccess: invalidate,
  });
}
