import {
  type CreatePurchaseOrderRequest,
  type PurchaseOrder,
  type PurchaseOrderListQuery,
  type PurchaseOrderSummary,
  type UpdatePurchaseOrderRequest,
  calculatePurchase,
} from '@retailflow/contracts';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import { findTaxSetting, upsertTaxSetting } from '../sales/tax-setting.repository.js';
import { optionalText, parseDateOnly } from './purchase.helpers.js';
import { toPurchaseOrder, toPurchaseOrderSummary } from './purchase.mapper.js';
import {
  allocatePurchaseOrderNumber,
  createPurchaseOrder,
  createPurchaseOrderItems,
  deleteDraftPurchaseOrderItems,
  findPurchaseBranch,
  findPurchaseOrderById,
  findPurchaseProducts,
  findPurchaseSupplier,
  listPurchaseOrders,
  lockPurchaseOrderRow,
  updatePurchaseOrderHeader,
  updatePurchaseOrderStatus,
  type PurchaseProductRow,
} from './purchase-order.repository.js';

export interface PurchaseOrderListResult {
  items: PurchaseOrderSummary[];
  meta: ReturnType<typeof toPaginationMeta>;
}

interface PricedItem {
  product: PurchaseProductRow;
  quantity: string;
  unitCost: string;
}

function assertActiveSupplier<T extends { status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' }>(
  supplier: T | null,
): asserts supplier is T & { status: 'ACTIVE' } {
  if (!supplier) {
    throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
  }

  if (supplier.status !== 'ACTIVE') {
    throw new AppError(409, 'CONFLICT', 'This supplier is not active.');
  }
}

function priceItems(
  items: CreatePurchaseOrderRequest['items'],
  productsById: Map<string, PurchaseProductRow>,
): PricedItem[] {
  return items.map((item, index) => {
    const product = productsById.get(item.productId);
    if (!product) {
      throw new AppError(404, 'NOT_FOUND', 'One or more products were not found.', [
        {
          field: `items[${index}].productId`,
          code: 'PRODUCT_NOT_FOUND',
          message: 'This product does not exist or is not active.',
        },
      ]);
    }

    return {
      product,
      quantity: item.quantity,
      unitCost: item.unitCost ?? product.costPrice.toString(),
    };
  });
}

export async function getPurchaseOrders(
  tenant: TenantContext,
  query: PurchaseOrderListQuery,
): Promise<PurchaseOrderListResult> {
  const { items, total } = await listPurchaseOrders(prisma, tenant.organizationId, query);
  return {
    items: items.map(toPurchaseOrderSummary),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getPurchaseOrder(
  tenant: TenantContext,
  purchaseOrderId: string,
): Promise<PurchaseOrder> {
  const purchaseOrder = await findPurchaseOrderById(prisma, tenant.organizationId, purchaseOrderId);

  if (!purchaseOrder) {
    throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
  }

  return toPurchaseOrder(purchaseOrder);
}

export async function createPurchaseOrderDraft(
  tenant: TenantContext,
  actorUserId: string,
  input: CreatePurchaseOrderRequest,
  metadata: RequestMetadata,
): Promise<PurchaseOrder> {
  return prisma.$transaction(
    async (transaction) => {
      const organization = await findOrganizationById(transaction, tenant.organizationId);
      if (!organization) {
        throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
      }

      const branch = await findPurchaseBranch(transaction, tenant.organizationId, input.branchId);
      if (!branch) {
        throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
      }
      if (!branch.isActive) {
        throw new AppError(409, 'CONFLICT', 'Purchase orders cannot target an inactive branch.');
      }

      const supplier = await findPurchaseSupplier(
        transaction,
        tenant.organizationId,
        input.supplierId,
      );
      assertActiveSupplier(supplier);

      const productIds = [...new Set(input.items.map((item) => item.productId))];
      const products = await findPurchaseProducts(transaction, tenant.organizationId, productIds);
      const productsById = new Map(products.map((product) => [product.id, product]));
      const pricedItems = priceItems(input.items, productsById);

      let taxSetting = await findTaxSetting(transaction, tenant.organizationId);
      if (!taxSetting) {
        taxSetting = await upsertTaxSetting(transaction, tenant.organizationId, organization.name);
      }

      const calculated = calculatePurchase(
        {
          standardRateBps: taxSetting.standardRateBps,
          reducedRateBps: taxSetting.reducedRateBps,
          pricesIncludeTax: taxSetting.pricesIncludeTax,
        },
        pricedItems.map((item) => ({
          unitCost: item.unitCost,
          quantity: item.quantity,
          taxCategory: item.product.taxCategory,
        })),
      );

      const sequence = await allocatePurchaseOrderNumber(transaction, tenant.organizationId);
      const orderNumber = `PO-${String(sequence).padStart(6, '0')}`;
      const purchaseOrderId = randomUUID();

      await createPurchaseOrder(transaction, {
        id: purchaseOrderId,
        organizationId: tenant.organizationId,
        branchId: branch.id,
        supplierId: supplier.id,
        orderNumber,
        sequence,
        status: 'DRAFT',
        currency: organization.currency,
        subtotal: calculated.subtotal,
        taxTotal: calculated.taxTotal,
        total: calculated.total,
        expectedDate: input.expectedDate ? parseDateOnly(input.expectedDate) : null,
        notes: optionalText(input.notes),
        createdByUserId: actorUserId,
        orderedAt: null,
      });

      await createPurchaseOrderItems(
        transaction,
        pricedItems.map((item, index) => {
          const line = calculated.lines[index];
          if (!line) {
            throw new Error('Calculated purchase line was missing.');
          }

          return {
            organizationId: tenant.organizationId,
            purchaseOrderId,
            productId: item.product.id,
            name: item.product.name,
            sku: item.product.sku,
            unit: item.product.unit,
            quantityOrdered: line.quantity,
            unitCost: line.unitCost,
            taxCategory: line.taxCategory,
            taxRateBps: line.taxRateBps,
            taxAmount: line.taxAmount,
            lineTotal: line.lineTotal,
          };
        }),
      );

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.PURCHASE_ORDER_CREATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'purchase_order',
        targetId: purchaseOrderId,
        metadata: {
          orderNumber,
          branchId: branch.id,
          supplierId: supplier.id,
          itemCount: pricedItems.length,
          total: calculated.total,
        },
        ...auditFields(metadata),
      });

      const created = await findPurchaseOrderById(
        transaction,
        tenant.organizationId,
        purchaseOrderId,
      );
      if (!created) {
        throw new Error('Created purchase order could not be loaded.');
      }

      return toPurchaseOrder(created);
    },
    { timeout: 20_000 },
  );
}

export async function updatePurchaseOrder(
  tenant: TenantContext,
  actorUserId: string,
  purchaseOrderId: string,
  input: UpdatePurchaseOrderRequest,
  metadata: RequestMetadata,
): Promise<PurchaseOrder> {
  return prisma.$transaction(
    async (transaction) => {
      const locked = await lockPurchaseOrderRow(
        transaction,
        tenant.organizationId,
        purchaseOrderId,
      );

      if (locked.status !== 'DRAFT') {
        throw new AppError(409, 'CONFLICT', 'Only draft purchase orders can be edited.');
      }

      const organization = await findOrganizationById(transaction, tenant.organizationId);
      if (!organization) {
        throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
      }

      if (input.branchId !== undefined) {
        const branch = await findPurchaseBranch(transaction, tenant.organizationId, input.branchId);
        if (!branch) {
          throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
        }
        if (!branch.isActive) {
          throw new AppError(409, 'CONFLICT', 'Purchase orders cannot target an inactive branch.');
        }
      }

      if (input.supplierId !== undefined) {
        const supplier = await findPurchaseSupplier(
          transaction,
          tenant.organizationId,
          input.supplierId,
        );
        assertActiveSupplier(supplier);
      }

      let totals: { subtotal: string; taxTotal: string; total: string } | undefined;
      let pricedItems: PricedItem[] | undefined;

      if (input.items !== undefined) {
        const productIds = [...new Set(input.items.map((item) => item.productId))];
        const products = await findPurchaseProducts(transaction, tenant.organizationId, productIds);
        const productsById = new Map(products.map((product) => [product.id, product]));
        pricedItems = priceItems(input.items, productsById);

        let taxSetting = await findTaxSetting(transaction, tenant.organizationId);
        if (!taxSetting) {
          taxSetting = await upsertTaxSetting(
            transaction,
            tenant.organizationId,
            organization.name,
          );
        }

        const calculated = calculatePurchase(
          {
            standardRateBps: taxSetting.standardRateBps,
            reducedRateBps: taxSetting.reducedRateBps,
            pricesIncludeTax: taxSetting.pricesIncludeTax,
          },
          pricedItems.map((item) => ({
            unitCost: item.unitCost,
            quantity: item.quantity,
            taxCategory: item.product.taxCategory,
          })),
        );

        totals = {
          subtotal: calculated.subtotal,
          taxTotal: calculated.taxTotal,
          total: calculated.total,
        };

        await deleteDraftPurchaseOrderItems(transaction, tenant.organizationId, purchaseOrderId);

        await createPurchaseOrderItems(
          transaction,
          pricedItems.map((item, index) => {
            const line = calculated.lines[index];
            if (!line) {
              throw new Error('Calculated purchase line was missing.');
            }

            return {
              organizationId: tenant.organizationId,
              purchaseOrderId,
              productId: item.product.id,
              name: item.product.name,
              sku: item.product.sku,
              unit: item.product.unit,
              quantityOrdered: line.quantity,
              unitCost: line.unitCost,
              taxCategory: line.taxCategory,
              taxRateBps: line.taxRateBps,
              taxAmount: line.taxAmount,
              lineTotal: line.lineTotal,
            };
          }),
        );
      }

      await updatePurchaseOrderHeader(transaction, tenant.organizationId, purchaseOrderId, {
        ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
        ...(input.supplierId !== undefined ? { supplierId: input.supplierId } : {}),
        ...(input.expectedDate !== undefined
          ? { expectedDate: input.expectedDate ? parseDateOnly(input.expectedDate) : null }
          : {}),
        ...(input.notes !== undefined ? { notes: optionalText(input.notes) } : {}),
        ...totals,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.PURCHASE_ORDER_UPDATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'purchase_order',
        targetId: purchaseOrderId,
        metadata: {
          changedFields: Object.keys(input),
          ...(totals ? { total: totals.total } : {}),
        },
        ...auditFields(metadata),
      });

      const updated = await findPurchaseOrderById(
        transaction,
        tenant.organizationId,
        purchaseOrderId,
      );
      if (!updated) {
        throw new Error('Updated purchase order could not be loaded.');
      }

      return toPurchaseOrder(updated);
    },
    { timeout: 20_000 },
  );
}

export async function orderPurchaseOrder(
  tenant: TenantContext,
  actorUserId: string,
  purchaseOrderId: string,
  metadata: RequestMetadata,
): Promise<PurchaseOrder> {
  return prisma.$transaction(async (transaction) => {
    const locked = await lockPurchaseOrderRow(transaction, tenant.organizationId, purchaseOrderId);
    if (locked.status !== 'DRAFT') {
      throw new AppError(409, 'CONFLICT', 'Only draft purchase orders can be ordered.');
    }

    const orderedAt = new Date();
    await updatePurchaseOrderStatus(transaction, tenant.organizationId, purchaseOrderId, {
      status: 'ORDERED',
      orderedAt,
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.PURCHASE_ORDER_ORDERED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'purchase_order',
      targetId: purchaseOrderId,
      metadata: {
        orderNumber: locked.order_number,
        supplierId: locked.supplier_id,
      },
      ...auditFields(metadata),
    });

    const updated = await findPurchaseOrderById(
      transaction,
      tenant.organizationId,
      purchaseOrderId,
    );
    if (!updated) {
      throw new Error('Ordered purchase order could not be loaded.');
    }

    return toPurchaseOrder(updated);
  });
}

export async function cancelPurchaseOrder(
  tenant: TenantContext,
  actorUserId: string,
  purchaseOrderId: string,
  metadata: RequestMetadata,
): Promise<PurchaseOrder> {
  return prisma.$transaction(async (transaction) => {
    const locked = await lockPurchaseOrderRow(transaction, tenant.organizationId, purchaseOrderId);
    if (locked.status !== 'DRAFT' && locked.status !== 'ORDERED') {
      throw new AppError(
        409,
        'CONFLICT',
        'Only draft or ordered purchase orders can be cancelled.',
      );
    }

    await updatePurchaseOrderStatus(transaction, tenant.organizationId, purchaseOrderId, {
      status: 'CANCELLED',
      cancelledAt: new Date(),
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.PURCHASE_ORDER_CANCELLED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'purchase_order',
      targetId: purchaseOrderId,
      metadata: {
        orderNumber: locked.order_number,
        previousStatus: locked.status,
      },
      ...auditFields(metadata),
    });

    const updated = await findPurchaseOrderById(
      transaction,
      tenant.organizationId,
      purchaseOrderId,
    );
    if (!updated) {
      throw new Error('Cancelled purchase order could not be loaded.');
    }

    return toPurchaseOrder(updated);
  });
}
