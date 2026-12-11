import {
  customerCreditEnvelopeSchema,
  customerEnvelopeSchema,
  customersEnvelopeSchema,
  type CreateCustomerRequest,
  type Customer,
  type CustomerCredit,
  type UpdateCustomerRequest,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export async function fetchCustomerDirectory(
  organizationId: string,
  query: string,
  signal?: AbortSignal,
): Promise<Customer[]> {
  const params = new URLSearchParams({ limit: '50' });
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

export async function createCustomer(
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

export async function updateCustomer(
  organizationId: string,
  customerId: string,
  input: UpdateCustomerRequest,
): Promise<Customer> {
  const envelope = await apiRequest(`/orgs/${organizationId}/customers/${customerId}`, {
    schema: customerEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}

export async function fetchCustomerCredit(
  organizationId: string,
  customerId: string,
  signal?: AbortSignal,
): Promise<CustomerCredit> {
  const envelope = await apiRequest(`/orgs/${organizationId}/customers/${customerId}/credit`, {
    schema: customerCreditEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}
