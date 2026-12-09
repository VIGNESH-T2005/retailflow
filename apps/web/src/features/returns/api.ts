import {
  creditNoteEnvelopeSchema,
  saleExchangeEnvelopeSchema,
  saleExchangesEnvelopeSchema,
  saleReturnEnvelopeSchema,
  saleReturnableEnvelopeSchema,
  saleReturnsEnvelopeSchema,
  saleVoidEnvelopeSchema,
  salesEnvelopeSchema,
  type CreateSaleExchangeRequest,
  type CreateSaleReturnRequest,
  type CreateSaleVoidRequest,
  type CreditNote,
  type Sale,
  type SaleExchange,
  type SaleReturn,
  type SaleReturnable,
  type SaleReturnStatus,
  type SaleVoid,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export async function fetchReturnableSales(
  organizationId: string,
  signal?: AbortSignal,
): Promise<Sale[]> {
  const params = new URLSearchParams({ page: '1', pageSize: '20' });
  const envelope = await apiRequest(`/orgs/${organizationId}/sales?${params}`, {
    schema: salesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data.filter((sale) => sale.status === 'COMPLETED');
}

export async function fetchSaleReturnable(
  organizationId: string,
  saleId: string,
  signal?: AbortSignal,
): Promise<SaleReturnable> {
  const envelope = await apiRequest(`/orgs/${organizationId}/sales/${saleId}/returnable`, {
    schema: saleReturnableEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function createSaleReturn(
  organizationId: string,
  saleId: string,
  idempotencyKey: string,
  input: CreateSaleReturnRequest,
): Promise<SaleReturn> {
  const envelope = await apiRequest(`/orgs/${organizationId}/sales/${saleId}/returns`, {
    schema: saleReturnEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function fetchSaleReturns(
  organizationId: string,
  status?: SaleReturnStatus,
  signal?: AbortSignal,
): Promise<SaleReturn[]> {
  const params = new URLSearchParams({ page: '1', pageSize: '50' });
  if (status) {
    params.set('status', status);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/returns?${params}`, {
    schema: saleReturnsEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function approveSaleReturn(
  organizationId: string,
  saleReturnId: string,
  idempotencyKey: string,
): Promise<SaleReturn> {
  const envelope = await apiRequest(`/orgs/${organizationId}/returns/${saleReturnId}/approve`, {
    schema: saleReturnEnvelopeSchema,
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function rejectSaleReturn(
  organizationId: string,
  saleReturnId: string,
  idempotencyKey: string,
  reason: string,
): Promise<SaleReturn> {
  const envelope = await apiRequest(`/orgs/${organizationId}/returns/${saleReturnId}/reject`, {
    schema: saleReturnEnvelopeSchema,
    method: 'POST',
    body: { reason },
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function fetchCreditNote(
  organizationId: string,
  saleReturnId: string,
  signal?: AbortSignal,
): Promise<CreditNote> {
  const envelope = await apiRequest(`/orgs/${organizationId}/returns/${saleReturnId}/credit-note`, {
    schema: creditNoteEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchSaleExchanges(
  organizationId: string,
  saleId: string,
  signal?: AbortSignal,
): Promise<SaleExchange[]> {
  const envelope = await apiRequest(`/orgs/${organizationId}/sales/${saleId}/exchanges`, {
    schema: saleExchangesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function voidSale(
  organizationId: string,
  saleId: string,
  idempotencyKey: string,
  input: CreateSaleVoidRequest,
): Promise<SaleVoid> {
  const envelope = await apiRequest(`/orgs/${organizationId}/sales/${saleId}/void`, {
    schema: saleVoidEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function createSaleExchange(
  organizationId: string,
  saleId: string,
  idempotencyKey: string,
  input: CreateSaleExchangeRequest,
): Promise<SaleExchange> {
  const envelope = await apiRequest(`/orgs/${organizationId}/sales/${saleId}/exchanges`, {
    schema: saleExchangeEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}
