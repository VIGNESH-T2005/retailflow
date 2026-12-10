import {
  apiErrorResponseSchema,
  dayCloseEnvelopeSchema,
  dayClosesEnvelopeSchema,
  dayReportEnvelopeSchema,
  type CreateDayCloseRequest,
  type DayClose,
  type DayCloseSummary,
  type DayReport,
} from '@retailflow/contracts';
import { ApiRequestError, apiRequest } from '@/lib/api-client';
import { webEnv } from '@/lib/env';

export interface DayReportFilters {
  date: string;
  branchId?: string;
}

export interface DayCloseFilters {
  branchId?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export async function fetchDayReport(
  organizationId: string,
  filters: DayReportFilters,
  signal?: AbortSignal,
): Promise<DayReport> {
  const params = new URLSearchParams({ date: filters.date });
  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/reports/day?${params}`, {
    schema: dayReportEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchDayCloses(
  organizationId: string,
  filters: DayCloseFilters,
  signal?: AbortSignal,
): Promise<DayCloseSummary[]> {
  const params = new URLSearchParams({ limit: String(filters.limit ?? 30) });
  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }
  if (filters.from) {
    params.set('from', filters.from);
  }
  if (filters.to) {
    params.set('to', filters.to);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/reports/day-closes?${params}`, {
    schema: dayClosesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function createDayClose(
  organizationId: string,
  idempotencyKey: string,
  input: CreateDayCloseRequest,
): Promise<DayClose> {
  const envelope = await apiRequest(`/orgs/${organizationId}/reports/day-closes`, {
    schema: dayCloseEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

function filenameFromDisposition(disposition: string | null): string | undefined {
  if (!disposition) {
    return undefined;
  }

  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return match?.[1];
}

async function throwDownloadError(response: Response): Promise<never> {
  let payload: unknown = null;

  try {
    payload = await response.json();
  } catch {
    // The export endpoint normally returns JSON errors; keep the status fallback otherwise.
  }

  const parsed = apiErrorResponseSchema.safeParse(payload);
  if (parsed.success) {
    throw new ApiRequestError(
      response.status,
      parsed.data.error.code,
      parsed.data.error.message,
      parsed.data.error.requestId,
      parsed.data.error.details,
    );
  }

  throw new ApiRequestError(
    response.status,
    'INTERNAL_ERROR',
    `The export could not be downloaded (${response.status}).`,
    response.headers.get('x-request-id') ?? undefined,
  );
}

/**
 * Fetches an authenticated CSV export and hands it to the browser as a file.
 * Fetching first (rather than linking directly) keeps API errors inside the
 * page instead of navigating the cashier to a JSON error document.
 */
export async function downloadReportCsv(
  organizationId: string,
  kind: 'sales' | 'gst',
  filters: { from: string; to: string; branchId?: string },
): Promise<string> {
  const params = new URLSearchParams({ from: filters.from, to: filters.to });
  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }

  const response = await fetch(
    `${webEnv.apiBaseUrl}/orgs/${organizationId}/reports/exports/${kind}.csv?${params}`,
    {
      credentials: 'include',
      headers: { Accept: 'text/csv' },
    },
  );

  if (!response.ok) {
    return throwDownloadError(response);
  }

  const filename = filenameFromDisposition(response.headers.get('content-disposition'));
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = filename ?? `${kind}.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return anchor.download;
}
