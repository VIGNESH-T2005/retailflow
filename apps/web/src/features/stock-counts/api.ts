import {
  stockCountEnvelopeSchema,
  stockCountsEnvelopeSchema,
  type CreateStockCountRequest,
  type PaginationMeta,
  type SaveStockCountCountsRequest,
  type StockCount,
  type StockCountStatus,
  type StockCountSummary,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export interface StockCountFilters {
  page: number;
  pageSize: number;
  status?: StockCountStatus;
  branchId?: string;
  q?: string;
}

export interface StockCountPage {
  items: StockCountSummary[];
  meta: PaginationMeta;
}

function stockCountQuery(filters: StockCountFilters): string {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.status) {
    params.set('status', filters.status);
  }

  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }

  if (filters.q) {
    params.set('q', filters.q);
  }

  return params.toString();
}

export async function fetchStockCounts(
  organizationId: string,
  filters: StockCountFilters,
  signal?: AbortSignal,
): Promise<StockCountPage> {
  const envelope = await apiRequest(
    `/orgs/${organizationId}/stock-counts?${stockCountQuery(filters)}`,
    {
      schema: stockCountsEnvelopeSchema,
      ...(signal ? { signal } : {}),
    },
  );

  return { items: envelope.data, meta: envelope.meta };
}

export async function fetchStockCount(
  organizationId: string,
  stockCountId: string,
  signal?: AbortSignal,
): Promise<StockCount> {
  const envelope = await apiRequest(`/orgs/${organizationId}/stock-counts/${stockCountId}`, {
    schema: stockCountEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function createStockCount(
  organizationId: string,
  idempotencyKey: string,
  input: CreateStockCountRequest,
): Promise<StockCount> {
  const envelope = await apiRequest(`/orgs/${organizationId}/stock-counts`, {
    schema: stockCountEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function saveStockCountCounts(
  organizationId: string,
  stockCountId: string,
  input: SaveStockCountCountsRequest,
): Promise<StockCount> {
  const envelope = await apiRequest(`/orgs/${organizationId}/stock-counts/${stockCountId}/counts`, {
    schema: stockCountEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}

async function transitionStockCount(
  organizationId: string,
  stockCountId: string,
  action: 'post' | 'cancel',
): Promise<StockCount> {
  const envelope = await apiRequest(
    `/orgs/${organizationId}/stock-counts/${stockCountId}/${action}`,
    {
      schema: stockCountEnvelopeSchema,
      method: 'POST',
    },
  );

  return envelope.data;
}

export function postStockCount(organizationId: string, stockCountId: string): Promise<StockCount> {
  return transitionStockCount(organizationId, stockCountId, 'post');
}

export function cancelStockCount(
  organizationId: string,
  stockCountId: string,
): Promise<StockCount> {
  return transitionStockCount(organizationId, stockCountId, 'cancel');
}
