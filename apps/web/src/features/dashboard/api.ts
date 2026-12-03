import {
  inventoryLevelsEnvelopeSchema,
  salesEnvelopeSchema,
  type InventoryLevel,
  type Sale,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export async function fetchDashboardSales(
  organizationId: string,
  signal?: AbortSignal,
): Promise<Sale[]> {
  const params = new URLSearchParams({ page: '1', pageSize: '50' });
  const envelope = await apiRequest(`/orgs/${organizationId}/sales?${params}`, {
    schema: salesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchLowStock(
  organizationId: string,
  signal?: AbortSignal,
): Promise<{ items: InventoryLevel[]; total: number }> {
  const params = new URLSearchParams({ page: '1', pageSize: '8' });
  const envelope = await apiRequest(`/orgs/${organizationId}/inventory/low-stock?${params}`, {
    schema: inventoryLevelsEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return {
    items: envelope.data,
    total: envelope.meta.total,
  };
}
