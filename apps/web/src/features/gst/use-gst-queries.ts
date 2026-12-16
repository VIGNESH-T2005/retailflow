import type { FileGstReturnRequest } from '@retailflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchGstPreview, fetchGstReturns, fileGstReturn } from './api';

export function useGstPreview(
  organizationId: string | undefined,
  period: string,
  branchId?: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ['gst', 'summary', organizationId, period, branchId ?? 'all'],
    queryFn: ({ signal }) =>
      fetchGstPreview(organizationId ?? '', { period, ...(branchId ? { branchId } : {}) }, signal),
    enabled: Boolean(organizationId && period && enabled),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useGstReturns(
  organizationId: string | undefined,
  filters: { branchId?: string; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: ['gst', 'returns', organizationId, filters.branchId ?? 'all', filters.limit ?? 24],
    queryFn: ({ signal }) => fetchGstReturns(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId && enabled),
    placeholderData: keepPreviousData,
    staleTime: 5_000,
  });
}

export function useFileGstReturn(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: { idempotencyKey: string; input: FileGstReturnRequest }) =>
      fileGstReturn(organizationId ?? '', variables.idempotencyKey, variables.input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['gst'] });
    },
  });
}
