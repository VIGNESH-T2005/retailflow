import {
  branchesEnvelopeSchema,
  customerEnvelopeSchema,
  customersEnvelopeSchema,
  posProductEnvelopeSchema,
  posProductsEnvelopeSchema,
  saleEnvelopeSchema,
  salesEnvelopeSchema,
  taxSettingEnvelopeSchema,
  type CheckoutRequest,
  type CreateCustomerRequest,
  type Customer,
  type PosProduct,
  type Sale,
  type TaxSetting,
  type UpdateTaxSettingRequest,
} from '@retailflow/contracts';
import type { Branch } from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export async function fetchBranches(
  organizationId: string,
  signal?: AbortSignal,
): Promise<Branch[]> {
  const envelope = await apiRequest(`/orgs/${organizationId}/branches`, {
    schema: branchesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchTaxSetting(
  organizationId: string,
  signal?: AbortSignal,
): Promise<TaxSetting> {
  const envelope = await apiRequest(`/orgs/${organizationId}/tax-settings`, {
    schema: taxSettingEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function updateTaxSetting(
  organizationId: string,
  input: UpdateTaxSettingRequest,
): Promise<TaxSetting> {
  const envelope = await apiRequest(`/orgs/${organizationId}/tax-settings`, {
    schema: taxSettingEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}

export async function searchPosProducts(
  organizationId: string,
  branchId: string,
  query: string,
  signal?: AbortSignal,
): Promise<PosProduct[]> {
  const params = new URLSearchParams({ branchId, limit: '18' });
  const trimmed = query.trim();

  if (trimmed) {
    params.set('q', trimmed);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/pos/products/search?${params}`, {
    schema: posProductsEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchPosProductByBarcode(
  organizationId: string,
  branchId: string,
  barcode: string,
  signal?: AbortSignal,
): Promise<PosProduct> {
  const params = new URLSearchParams({ branchId });
  const envelope = await apiRequest(
    `/orgs/${organizationId}/pos/products/barcode/${encodeURIComponent(barcode)}?${params}`,
    {
      schema: posProductEnvelopeSchema,
      ...(signal ? { signal } : {}),
    },
  );

  return envelope.data;
}

export async function fetchCustomers(
  organizationId: string,
  query: string,
  signal?: AbortSignal,
): Promise<Customer[]> {
  const params = new URLSearchParams({ limit: '20' });
  const trimmed = query.trim();

  if (trimmed) {
    params.set('q', trimmed);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/customers?${params}`, {
    schema: customersEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function createCustomerRequest(
  organizationId: string,
  input: CreateCustomerRequest,
): Promise<Customer> {
  const envelope = await apiRequest(`/orgs/${organizationId}/customers`, {
    schema: customerEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function checkout(
  organizationId: string,
  idempotencyKey: string,
  input: CheckoutRequest,
): Promise<Sale> {
  const envelope = await apiRequest(`/orgs/${organizationId}/sales`, {
    schema: saleEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function fetchRecentSales(
  organizationId: string,
  signal?: AbortSignal,
): Promise<Sale[]> {
  const params = new URLSearchParams({ page: '1', pageSize: '12' });
  const envelope = await apiRequest(`/orgs/${organizationId}/sales?${params}`, {
    schema: salesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}
