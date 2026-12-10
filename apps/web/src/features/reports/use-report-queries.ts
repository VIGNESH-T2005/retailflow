import type { CreateDayCloseRequest } from '@retailflow/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createDayClose, fetchDayCloses, fetchDayReport } from './api';

export function useDayReport(organizationId: string | undefined, date: string, branchId?: string) {
  return useQuery({
    queryKey: ['reports', 'day', organizationId, date, branchId ?? 'all'],
    queryFn: ({ signal }) =>
      fetchDayReport(organizationId ?? '', { date, ...(branchId ? { branchId } : {}) }, signal),
    enabled: Boolean(organizationId && date),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useDayCloses(
  organizationId: string | undefined,
  filters: { branchId?: string; from?: string; to?: string; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: [
      'reports',
      'day-closes',
      organizationId,
      filters.branchId ?? 'all',
      filters.from ?? '',
      filters.to ?? '',
      filters.limit ?? 30,
    ],
    queryFn: ({ signal }) => fetchDayCloses(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId && enabled),
    placeholderData: keepPreviousData,
    staleTime: 5_000,
  });
}

export function useCreateDayClose(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: { idempotencyKey: string; input: CreateDayCloseRequest }) =>
      createDayClose(organizationId ?? '', variables.idempotencyKey, variables.input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}
