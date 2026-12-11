import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchAuditLogs, type AuditLogFilters } from './api';

export function useAuditLogs(organizationId: string | undefined, filters: AuditLogFilters) {
  return useQuery({
    queryKey: [
      'audit-logs',
      'list',
      organizationId,
      filters.page,
      filters.pageSize,
      filters.q ?? '',
      filters.action ?? '',
      filters.outcome ?? '',
      filters.from ?? '',
      filters.to ?? '',
    ],
    queryFn: ({ signal }) => fetchAuditLogs(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}
