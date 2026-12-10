import {
  inventoryLevelsEnvelopeSchema,
  stockAdjustmentEnvelopeSchema,
  stockMovementsEnvelopeSchema,
  type CreateStockAdjustmentRequest,
  type InventoryLevel,
  type PaginationMeta,
  type StockMovement,
  type StockMovementType,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export interface InventoryFilters {
  page: number;
  pageSize: number;
  branchId?: string;
  q?: string;
}

export interface MovementFilters {
  page: number;
  pageSize: number;
  branchId?: string;
  productId?: string;
  type?: StockMovementType;
}

export interface InventoryPage {
  items: InventoryLevel[];
  meta: PaginationMeta;
}

export interface MovementPage {
  items: StockMovement[];
  meta: PaginationMeta;
}

function movementQuery(filters: MovementFilters): string {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }

  if (filters.productId) {
    params.set('productId', filters.productId);
  }

  if (filters.type) {
    params.set('type', filters.type);
  }

  return params.toString();
}

export async function fetchInventory(
  organizationId: string,
  filters: InventoryFilters,
  lowStockOnly: boolean,
  signal?: AbortSignal,
): Promise<InventoryPage> {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }

  if (filters.q && !lowStockOnly) {
    params.set('q', filters.q);
  }

  const endpoint = lowStockOnly ? '/low-stock' : '';
  const envelope = await apiRequest(`/orgs/${organizationId}/inventory${endpoint}?${params}`, {
    schema: inventoryLevelsEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return { items: envelope.data, meta: envelope.meta };
}

export async function fetchStockMovements(
  organizationId: string,
  filters: MovementFilters,
  signal?: AbortSignal,
): Promise<MovementPage> {
  const envelope = await apiRequest(
    `/orgs/${organizationId}/inventory/movements?${movementQuery(filters)}`,
    {
      schema: stockMovementsEnvelopeSchema,
      ...(signal ? { signal } : {}),
    },
  );

  return { items: envelope.data, meta: envelope.meta };
}

export async function adjustStock(
  organizationId: string,
  input: CreateStockAdjustmentRequest,
): Promise<{ movement: StockMovement; level: InventoryLevel }> {
  const envelope = await apiRequest(`/orgs/${organizationId}/inventory/adjustments`, {
    schema: stockAdjustmentEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}
