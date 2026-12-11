import type { AuditLogEntry, AuditOutcome, PaginationMeta } from '@retailflow/contracts';
import { auditLogsEnvelopeSchema } from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export interface AuditLogFilters {
  page: number;
  pageSize: number;
  q?: string;
  action?: string;
  outcome?: AuditOutcome;
  from?: string;
  to?: string;
}

export interface AuditLogPage {
  items: AuditLogEntry[];
  meta: PaginationMeta;
}

function auditLogQuery(filters: AuditLogFilters): string {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.q) {
    params.set('q', filters.q);
  }

  if (filters.action) {
    params.set('action', filters.action);
  }

  if (filters.outcome) {
    params.set('outcome', filters.outcome);
  }

  if (filters.from) {
    params.set('from', filters.from);
  }

  if (filters.to) {
    params.set('to', filters.to);
  }

  return params.toString();
}

export async function fetchAuditLogs(
  organizationId: string,
  filters: AuditLogFilters,
  signal?: AbortSignal,
): Promise<AuditLogPage> {
  const envelope = await apiRequest(
    `/orgs/${organizationId}/audit-logs?${auditLogQuery(filters)}`,
    {
      schema: auditLogsEnvelopeSchema,
      ...(signal ? { signal } : {}),
    },
  );

  return { items: envelope.data, meta: envelope.meta };
}
