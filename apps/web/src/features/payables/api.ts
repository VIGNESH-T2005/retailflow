import {
  payablesEnvelopeSchema,
  supplierPaymentEnvelopeSchema,
  supplierPaymentsEnvelopeSchema,
  type PaginationMeta,
  type Payable,
  type PayableFilter,
  type PayablesSummary,
  type RecordSupplierPaymentRequest,
  type SupplierPayment,
  type SupplierPaymentStatus,
  type VoidSupplierPaymentRequest,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export interface PayableFilters {
  page: number;
  pageSize: number;
  status?: PayableFilter | undefined;
  supplierId?: string | undefined;
  q?: string | undefined;
}

export interface PayablesResponse {
  data: Payable[];
  meta: PaginationMeta;
  summary: PayablesSummary;
}

export interface SupplierPaymentFilters {
  page: number;
  pageSize: number;
  supplierId?: string | undefined;
  supplierInvoiceId?: string | undefined;
  status?: SupplierPaymentStatus | undefined;
}

export interface SupplierPaymentsResponse {
  data: SupplierPayment[];
  meta: PaginationMeta;
}

function payableParams(filters: PayableFilters): URLSearchParams {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.status) {
    params.set('status', filters.status);
  }
  if (filters.supplierId) {
    params.set('supplierId', filters.supplierId);
  }
  if (filters.q) {
    params.set('q', filters.q);
  }

  return params;
}

export async function fetchPayables(
  organizationId: string,
  filters: PayableFilters,
  signal?: AbortSignal,
): Promise<PayablesResponse> {
  return apiRequest(`/orgs/${organizationId}/payables?${payableParams(filters)}`, {
    schema: payablesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });
}

export async function fetchSupplierPayments(
  organizationId: string,
  filters: SupplierPaymentFilters,
  signal?: AbortSignal,
): Promise<SupplierPaymentsResponse> {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.supplierId) {
    params.set('supplierId', filters.supplierId);
  }
  if (filters.supplierInvoiceId) {
    params.set('supplierInvoiceId', filters.supplierInvoiceId);
  }
  if (filters.status) {
    params.set('status', filters.status);
  }

  return apiRequest(`/orgs/${organizationId}/supplier-payments?${params}`, {
    schema: supplierPaymentsEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });
}

export async function recordSupplierPayment(
  organizationId: string,
  idempotencyKey: string,
  input: RecordSupplierPaymentRequest,
): Promise<SupplierPayment> {
  const envelope = await apiRequest(`/orgs/${organizationId}/supplier-payments`, {
    schema: supplierPaymentEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function voidSupplierPayment(
  organizationId: string,
  supplierPaymentId: string,
  idempotencyKey: string,
  input: VoidSupplierPaymentRequest,
): Promise<SupplierPayment> {
  const envelope = await apiRequest(
    `/orgs/${organizationId}/supplier-payments/${supplierPaymentId}/void`,
    {
      schema: supplierPaymentEnvelopeSchema,
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    },
  );

  return envelope.data;
}
