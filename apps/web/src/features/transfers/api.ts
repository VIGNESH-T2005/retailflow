import {
  stockTransferEnvelopeSchema,
  stockTransfersEnvelopeSchema,
  type CreateStockTransferRequest,
  type PaginationMeta,
  type StockTransfer,
  type StockTransferStatus,
  type StockTransferSummary,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export interface TransferFilters {
  page: number;
  pageSize: number;
  status?: StockTransferStatus;
  branchId?: string;
  q?: string;
}

export interface TransferPage {
  items: StockTransferSummary[];
  meta: PaginationMeta;
}

function transferQuery(filters: TransferFilters): string {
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

export async function fetchTransfers(
  organizationId: string,
  filters: TransferFilters,
  signal?: AbortSignal,
): Promise<TransferPage> {
  const envelope = await apiRequest(`/orgs/${organizationId}/transfers?${transferQuery(filters)}`, {
    schema: stockTransfersEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return { items: envelope.data, meta: envelope.meta };
}

export async function fetchTransfer(
  organizationId: string,
  transferId: string,
  signal?: AbortSignal,
): Promise<StockTransfer> {
  const envelope = await apiRequest(`/orgs/${organizationId}/transfers/${transferId}`, {
    schema: stockTransferEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function createTransfer(
  organizationId: string,
  idempotencyKey: string,
  input: CreateStockTransferRequest,
): Promise<StockTransfer> {
  const envelope = await apiRequest(`/orgs/${organizationId}/transfers`, {
    schema: stockTransferEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

async function transitionTransfer(
  organizationId: string,
  transferId: string,
  action: 'dispatch' | 'receive' | 'cancel',
): Promise<StockTransfer> {
  const envelope = await apiRequest(`/orgs/${organizationId}/transfers/${transferId}/${action}`, {
    schema: stockTransferEnvelopeSchema,
    method: 'POST',
  });

  return envelope.data;
}

export function dispatchTransfer(
  organizationId: string,
  transferId: string,
): Promise<StockTransfer> {
  return transitionTransfer(organizationId, transferId, 'dispatch');
}

export function receiveTransfer(
  organizationId: string,
  transferId: string,
): Promise<StockTransfer> {
  return transitionTransfer(organizationId, transferId, 'receive');
}

export function cancelTransfer(organizationId: string, transferId: string): Promise<StockTransfer> {
  return transitionTransfer(organizationId, transferId, 'cancel');
}
