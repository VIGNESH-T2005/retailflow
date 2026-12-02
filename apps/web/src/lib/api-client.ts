import { apiErrorResponseSchema, type ApiErrorDetail } from '@retailflow/contracts';
import type { z } from 'zod';
import { webEnv } from './env';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;
  readonly details: readonly ApiErrorDetail[] | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId?: string,
    details?: readonly ApiErrorDetail[],
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

interface ApiRequestOptions<T> extends Omit<RequestInit, 'body'> {
  schema: z.ZodType<T>;
  body?: unknown;
  allowStatuses?: readonly number[];
  timeoutMs?: number;
}

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${webEnv.apiBaseUrl}${normalizedPath}`;
}

function parseErrorPayload(payload: unknown, status: number): ApiRequestError | undefined {
  const parsed = apiErrorResponseSchema.safeParse(payload);

  if (parsed.success) {
    return new ApiRequestError(
      status,
      parsed.data.error.code,
      parsed.data.error.message,
      parsed.data.error.requestId,
      parsed.data.error.details,
    );
  }

  return undefined;
}

/**
 * Fetches JSON from the RetailFlow API, validates the payload against a shared
 * contract, and normalizes failures into a single error type.
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions<T>): Promise<T> {
  const {
    schema,
    body,
    allowStatuses = [],
    timeoutMs = 10_000,
    headers,
    signal,
    ...requestInit
  } = options;

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const abortFromCaller = (): void => {
    controller.abort(signal?.reason);
  };

  if (signal) {
    if (signal.aborted) {
      abortFromCaller();
    } else {
      signal.addEventListener('abort', abortFromCaller, { once: true });
    }
  }

  const requestHeaders = new Headers(headers);
  requestHeaders.set('Accept', 'application/json');

  if (body !== undefined) {
    requestHeaders.set('Content-Type', 'application/json');
  }

  let response: Response;

  try {
    response = await fetch(buildUrl(path), {
      credentials: 'include',
      ...requestInit,
      headers: requestHeaders,
      signal: controller.signal,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (timedOut) {
      throw new ApiRequestError(0, 'REQUEST_TIMEOUT', 'The API request timed out.');
    }

    if (signal?.aborted) {
      throw new ApiRequestError(0, 'REQUEST_ABORTED', 'The API request was cancelled.');
    }

    throw new ApiRequestError(
      0,
      'NETWORK_ERROR',
      'Could not reach the RetailFlow API.',
      undefined,
      [{ message: error instanceof Error ? error.message : 'Unknown network failure' }],
    );
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', abortFromCaller);
  }

  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok && !allowStatuses.includes(response.status)) {
    const apiError = parseErrorPayload(payload, response.status);

    if (apiError) {
      throw apiError;
    }

    throw new ApiRequestError(
      response.status,
      'INTERNAL_ERROR',
      `The API returned an unexpected ${response.status} response.`,
      response.headers.get('x-request-id') ?? undefined,
    );
  }

  const parsed = schema.safeParse(payload);

  if (!parsed.success) {
    throw new ApiRequestError(
      response.status,
      'INTERNAL_ERROR',
      'The API returned a response that did not match the shared contract.',
      response.headers.get('x-request-id') ?? undefined,
    );
  }

  return parsed.data;
}
