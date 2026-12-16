import {
  apiErrorResponseSchema,
  gstReturnEnvelopeSchema,
  gstReturnPreviewEnvelopeSchema,
  gstReturnsEnvelopeSchema,
  type FileGstReturnRequest,
  type GstReturn,
  type GstReturnPreview,
  type GstReturnSummary,
} from '@retailflow/contracts';
import { ApiRequestError, apiRequest } from '@/lib/api-client';
import { webEnv } from '@/lib/env';

export interface GstPeriodFilters {
  period: string;
  branchId?: string;
}

export interface GstReturnFilters {
  branchId?: string;
  limit?: number;
}

function appendFilters(params: URLSearchParams, filters: GstPeriodFilters): void {
  params.set('period', filters.period);
  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }
}

export async function fetchGstPreview(
  organizationId: string,
  filters: GstPeriodFilters,
  signal?: AbortSignal,
): Promise<GstReturnPreview> {
  const params = new URLSearchParams();
  appendFilters(params, filters);

  const envelope = await apiRequest(`/orgs/${organizationId}/gst/summary?${params}`, {
    schema: gstReturnPreviewEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchGstReturns(
  organizationId: string,
  filters: GstReturnFilters,
  signal?: AbortSignal,
): Promise<GstReturnSummary[]> {
  const params = new URLSearchParams({ limit: String(filters.limit ?? 24) });
  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/gst/returns?${params}`, {
    schema: gstReturnsEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fileGstReturn(
  organizationId: string,
  idempotencyKey: string,
  input: FileGstReturnRequest,
): Promise<GstReturn> {
  const envelope = await apiRequest(`/orgs/${organizationId}/gst/returns`, {
    schema: gstReturnEnvelopeSchema,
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

/** Fetches the authenticated GST summary CSV and hands it to the browser as a file. */
export async function downloadGstSummaryCsv(
  organizationId: string,
  filters: GstPeriodFilters,
): Promise<string> {
  const params = new URLSearchParams();
  appendFilters(params, filters);

  const response = await fetch(
    `${webEnv.apiBaseUrl}/orgs/${organizationId}/gst/exports/summary.csv?${params}`,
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
  anchor.download = filename ?? `gst-summary-${filters.period}.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return anchor.download;
}
