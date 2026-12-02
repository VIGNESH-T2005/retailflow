import type { PosProduct } from '@retailflow/contracts';
import { formatMoney, formatQuantity } from '../../lib/decimal.js';
import { AppError } from '../../lib/app-error.js';
import { prisma } from '../../lib/prisma.js';
import type { TenantContext } from '../../types/auth.js';
import {
  findPosProductByBarcode,
  searchPosProducts,
  type PosProductRow,
} from './pos.repository.js';

function toPosProduct(row: PosProductRow): PosProduct {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    barcode: row.barcode,
    category: row.category,
    sellingPrice: formatMoney(row.sellingPrice),
    taxCategory: row.taxCategory,
    unit: row.unit,
    availableQuantity: formatQuantity(row.inventoryLevels[0]?.quantity ?? 0),
  };
}

async function assertActiveBranch(tenant: TenantContext, branchId: string): Promise<void> {
  const branch = await prisma.branch.findUnique({
    where: { organizationId_id: { organizationId: tenant.organizationId, id: branchId } },
    select: { id: true, isActive: true },
  });

  if (!branch) {
    throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
  }

  if (!branch.isActive) {
    throw new AppError(409, 'CONFLICT', 'This branch is inactive.');
  }
}

export async function searchProducts(
  tenant: TenantContext,
  branchId: string,
  query: string | undefined,
  limit: number,
): Promise<PosProduct[]> {
  await assertActiveBranch(tenant, branchId);
  const products = await searchPosProducts(prisma, tenant.organizationId, branchId, query, limit);

  return products.map(toPosProduct);
}

export async function getProductByBarcode(
  tenant: TenantContext,
  branchId: string,
  barcode: string,
): Promise<PosProduct> {
  await assertActiveBranch(tenant, branchId);
  const product = await findPosProductByBarcode(prisma, tenant.organizationId, branchId, barcode);

  if (!product) {
    throw new AppError(404, 'NOT_FOUND', 'No active product matches this barcode.');
  }

  return toPosProduct(product);
}
