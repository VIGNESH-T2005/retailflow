import {
  purchaseOrderEnvelopeSchema,
  purchaseOrdersEnvelopeSchema,
  purchaseReceiptEnvelopeSchema,
  purchaseReturnEnvelopeSchema,
  purchaseReturnsEnvelopeSchema,
  supplierEnvelopeSchema,
  suppliersEnvelopeSchema,
  supplierInvoiceEnvelopeSchema,
  supplierInvoicesEnvelopeSchema,
  type CreatePurchaseOrderRequest,
  type CreatePurchaseReceiptRequest,
  type CreatePurchaseReturnRequest,
  type CreateSupplierInvoiceRequest,
  type CreateSupplierRequest,
  type PurchaseOrder,
  type PurchaseOrderSummary,
  type PurchaseReturn,
  type PurchaseReceipt,
  type Supplier,
  type SupplierInvoice,
  type UpdateSupplierRequest,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export async function fetchSuppliers(
  organizationId: string,
  query: string,
  signal?: AbortSignal,
): Promise<Supplier[]> {
  const params = new URLSearchParams({ page: '1', pageSize: '100' });
  const trimmed = query.trim();
  if (trimmed) {
    params.set('q', trimmed);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/suppliers?${params}`, {
    schema: suppliersEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function registerSupplier(
  organizationId: string,
  input: CreateSupplierRequest,
): Promise<Supplier> {
  const envelope = await apiRequest(`/orgs/${organizationId}/suppliers`, {
    schema: supplierEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function updateSupplier(
  organizationId: string,
  supplierId: string,
  input: UpdateSupplierRequest,
): Promise<Supplier> {
  const envelope = await apiRequest(`/orgs/${organizationId}/suppliers/${supplierId}`, {
    schema: supplierEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}

export async function fetchSupplierInvoices(
  organizationId: string,
  supplierId: string | undefined,
  signal?: AbortSignal,
): Promise<SupplierInvoice[]> {
  const params = new URLSearchParams({ page: '1', pageSize: '100' });
  if (supplierId) {
    params.set('supplierId', supplierId);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/purchase-invoices?${params}`, {
    schema: supplierInvoicesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchPurchaseReturns(
  organizationId: string,
  supplierId: string | undefined,
  signal?: AbortSignal,
): Promise<PurchaseReturn[]> {
  const params = new URLSearchParams({ page: '1', pageSize: '100' });
  if (supplierId) {
    params.set('supplierId', supplierId);
  }

  const envelope = await apiRequest(`/orgs/${organizationId}/purchase-returns?${params}`, {
    schema: purchaseReturnsEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchPurchaseOrders(
  organizationId: string,
  signal?: AbortSignal,
): Promise<PurchaseOrderSummary[]> {
  const params = new URLSearchParams({ page: '1', pageSize: '100' });
  const envelope = await apiRequest(`/orgs/${organizationId}/purchases?${params}`, {
    schema: purchaseOrdersEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchPurchaseOrder(
  organizationId: string,
  purchaseOrderId: string,
  signal?: AbortSignal,
): Promise<PurchaseOrder> {
  const envelope = await apiRequest(`/orgs/${organizationId}/purchases/${purchaseOrderId}`, {
    schema: purchaseOrderEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function createPurchaseOrder(
  organizationId: string,
  input: CreatePurchaseOrderRequest,
): Promise<PurchaseOrder> {
  const envelope = await apiRequest(`/orgs/${organizationId}/purchases`, {
    schema: purchaseOrderEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function markPurchaseOrderOrdered(
  organizationId: string,
  purchaseOrderId: string,
): Promise<PurchaseOrder> {
  const envelope = await apiRequest(`/orgs/${organizationId}/purchases/${purchaseOrderId}/order`, {
    schema: purchaseOrderEnvelopeSchema,
    method: 'POST',
  });

  return envelope.data;
}

export async function cancelPurchaseOrder(
  organizationId: string,
  purchaseOrderId: string,
): Promise<PurchaseOrder> {
  const envelope = await apiRequest(`/orgs/${organizationId}/purchases/${purchaseOrderId}/cancel`, {
    schema: purchaseOrderEnvelopeSchema,
    method: 'POST',
  });

  return envelope.data;
}

export async function receivePurchaseOrder(
  organizationId: string,
  purchaseOrderId: string,
  idempotencyKey: string,
  input: CreatePurchaseReceiptRequest,
): Promise<PurchaseReceipt> {
  const envelope = await apiRequest(
    `/orgs/${organizationId}/purchases/${purchaseOrderId}/receipts`,
    {
      schema: purchaseReceiptEnvelopeSchema,
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    },
  );

  return envelope.data;
}

export async function recordSupplierInvoice(
  organizationId: string,
  purchaseOrderId: string,
  input: CreateSupplierInvoiceRequest,
): Promise<SupplierInvoice> {
  const envelope = await apiRequest(
    `/orgs/${organizationId}/purchases/${purchaseOrderId}/invoices`,
    {
      schema: supplierInvoiceEnvelopeSchema,
      method: 'POST',
      body: input,
    },
  );

  return envelope.data;
}

export async function returnPurchaseItems(
  organizationId: string,
  purchaseOrderId: string,
  idempotencyKey: string,
  input: CreatePurchaseReturnRequest,
): Promise<PurchaseReturn> {
  const envelope = await apiRequest(
    `/orgs/${organizationId}/purchases/${purchaseOrderId}/returns`,
    {
      schema: purchaseReturnEnvelopeSchema,
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    },
  );

  return envelope.data;
}
