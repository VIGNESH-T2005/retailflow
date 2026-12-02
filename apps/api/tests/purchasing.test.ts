import {
  apiErrorResponseSchema,
  purchaseOrderEnvelopeSchema,
  purchaseReceiptEnvelopeSchema,
  purchaseReturnEnvelopeSchema,
  purchaseReturnsEnvelopeSchema,
  supplierEnvelopeSchema,
  supplierInvoiceEnvelopeSchema,
  supplierInvoicesEnvelopeSchema,
  suppliersEnvelopeSchema,
  type PurchaseOrder,
  type Supplier,
} from '@retailflow/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import {
  createCategory,
  createOrganization,
  createProduct,
  getBranch,
  registerUser,
  resetDatabase,
  type RegisteredUser,
  type TestAgent,
} from './helpers.js';

interface StoreFixture {
  owner: RegisteredUser;
  organizationId: string;
  branchId: string;
}

async function createStore(
  slug = 'riverside-market',
  name = 'Riverside Market',
  email = 'owner@example.test',
): Promise<StoreFixture> {
  const owner = await registerUser(email, 'Olivia Owner');
  const organization = await createOrganization(owner.agent, name, slug);
  const branch = await getBranch(owner.agent, organization.id, 'MAIN');
  return { owner, organizationId: organization.id, branchId: branch.id };
}

async function addMember(
  ownerAgent: TestAgent,
  organizationId: string,
  email: string,
  roleKey: 'manager' | 'cashier',
): Promise<void> {
  await ownerAgent
    .post(`/api/v1/orgs/${organizationId}/members`)
    .send({ email, roleKey })
    .expect(201);
}

async function createSupplier(
  agent: TestAgent,
  organizationId: string,
  overrides: Partial<{
    name: string;
    contactName: string;
    phone: string;
    email: string;
    gstin: string;
    address: string;
    paymentTermsDays: number;
    notes: string;
    status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  }> = {},
): Promise<Supplier> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/suppliers`)
    .send({
      name: 'Hudson Valley Produce',
      contactName: 'Dana Whitfield',
      phone: '5550102001',
      email: 'orders@hudsonvalleyproduce.test',
      gstin: '27AAPFU0939F1ZV',
      address: '42 Orchard Lane, Kingston',
      paymentTermsDays: 30,
      ...overrides,
    })
    .expect(201);

  return supplierEnvelopeSchema.parse(response.body).data;
}

async function createDraftOrder(
  store: StoreFixture,
  supplierId: string,
  productId: string,
  quantity = '10',
  unitCost = '10.0000',
): Promise<PurchaseOrder> {
  const response = await store.owner.agent
    .post(`/api/v1/orgs/${store.organizationId}/purchases`)
    .send({
      branchId: store.branchId,
      supplierId,
      expectedDate: '2026-12-10',
      notes: 'Weekly replenishment.',
      items: [{ productId, quantity, unitCost }],
    })
    .expect(201);

  return purchaseOrderEnvelopeSchema.parse(response.body).data;
}

async function orderPurchaseOrder(
  store: StoreFixture,
  purchaseOrderId: string,
): Promise<PurchaseOrder> {
  const response = await store.owner.agent
    .post(`/api/v1/orgs/${store.organizationId}/purchases/${purchaseOrderId}/order`)
    .expect(200);

  return purchaseOrderEnvelopeSchema.parse(response.body).data;
}

async function receive(
  store: StoreFixture,
  purchaseOrderId: string,
  idempotencyKey: string,
  quantity: string,
  expectedStatus = 201,
  agent: TestAgent = store.owner.agent,
) {
  const orderResponse = await agent
    .get(`/api/v1/orgs/${store.organizationId}/purchases/${purchaseOrderId}`)
    .expect(200);
  const order = purchaseOrderEnvelopeSchema.parse(orderResponse.body).data;
  const item = order.items[0];

  if (!item) {
    throw new Error('Purchase order has no items.');
  }

  return agent
    .post(`/api/v1/orgs/${store.organizationId}/purchases/${purchaseOrderId}/receipts`)
    .set('Idempotency-Key', idempotencyKey)
    .send({ items: [{ purchaseOrderItemId: item.id, quantity }] })
    .expect(expectedStatus);
}

async function getPurchaseOrder(
  store: StoreFixture,
  purchaseOrderId: string,
): Promise<PurchaseOrder> {
  const response = await store.owner.agent
    .get(`/api/v1/orgs/${store.organizationId}/purchases/${purchaseOrderId}`)
    .expect(200);
  return purchaseOrderEnvelopeSchema.parse(response.body).data;
}

async function addStock(
  agent: TestAgent,
  store: StoreFixture,
  productId: string,
  quantity: string,
): Promise<void> {
  await agent
    .post(`/api/v1/orgs/${store.organizationId}/inventory/adjustments`)
    .send({
      branchId: store.branchId,
      productId,
      quantityDelta: quantity,
      reason: 'STOCK_COUNT',
    })
    .expect(201);
}

async function createProductFixture(store: StoreFixture) {
  const category = await createCategory(store.owner.agent, store.organizationId, 'Produce');
  return createProduct(store.owner.agent, store.organizationId, {
    name: 'Arabica Coffee',
    sku: 'COF-001',
    categoryId: category.id,
    costPrice: '10.0000',
    sellingPrice: '20.0000',
    taxCategory: 'STANDARD',
  });
}

describe('Purchasing', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('registers suppliers and enforces permissions and tenant isolation', async () => {
    const store = await createStore();
    const supplier = await createSupplier(store.owner.agent, store.organizationId);

    expect(supplier).toMatchObject({
      name: 'Hudson Valley Produce',
      contactName: 'Dana Whitfield',
      paymentTermsDays: 30,
      status: 'ACTIVE',
    });

    const duplicate = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/suppliers`)
      .send({ name: '  hudson   valley produce ' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicate.body).error.code).toBe('CONFLICT');

    const listed = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/suppliers?q=hudson`)
      .expect(200);
    expect(suppliersEnvelopeSchema.parse(listed.body).data).toHaveLength(1);

    const updated = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/suppliers/${supplier.id}`)
      .send({ paymentTermsDays: 45, phone: '5550109999', notes: 'Call before delivery.' })
      .expect(200);
    expect(supplierEnvelopeSchema.parse(updated.body).data).toMatchObject({
      paymentTermsDays: 45,
      phone: '5550109999',
      notes: 'Call before delivery.',
    });

    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/suppliers`).expect(403);
    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/suppliers`)
      .send({ name: 'Cashier Supplier' })
      .expect(403);

    const outsider = await registerUser('outsider@example.test', 'Outsider User');
    await outsider.agent.get(`/api/v1/orgs/${store.organizationId}/suppliers`).expect(404);

    const otherStore = await createStore(
      'summit-outdoors',
      'Summit Outdoors',
      'other@example.test',
    );
    const otherSupplier = await createSupplier(otherStore.owner.agent, otherStore.organizationId);
    expect(otherSupplier.name).toBe('Hudson Valley Produce');
    await store.owner.agent.get(`/api/v1/orgs/${otherStore.organizationId}/suppliers`).expect(404);
  });

  it('runs the purchase lifecycle through receiving, invoicing, and returns', async () => {
    const store = await createStore();
    const supplier = await createSupplier(store.owner.agent, store.organizationId);
    const product = await createProductFixture(store);

    const draft = await createDraftOrder(store, supplier.id, product.id);
    expect(draft).toMatchObject({
      status: 'DRAFT',
      orderNumber: 'PO-000001',
      subtotal: '100.0000',
      taxTotal: '18.0000',
      total: '118.0000',
    });
    expect(draft.items[0]).toMatchObject({
      quantityOrdered: '10.000',
      quantityReceived: '0.000',
      quantityOutstanding: '10.000',
      unitCost: '10.0000',
    });

    const edited = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}`)
      .send({ items: [{ productId: product.id, quantity: '12', unitCost: '10.0000' }] })
      .expect(200);
    const editedOrder = purchaseOrderEnvelopeSchema.parse(edited.body).data;
    expect(editedOrder).toMatchObject({
      subtotal: '120.0000',
      taxTotal: '21.6000',
      total: '141.6000',
    });

    const ordered = await orderPurchaseOrder(store, draft.id);
    expect(ordered.status).toBe('ORDERED');
    expect(ordered.orderedAt).not.toBeNull();

    await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}`)
      .send({ notes: 'Too late to edit.' })
      .expect(409);

    const overReceive = await receive(store, draft.id, 'receipt-over-0001', '13', 409);
    expect(apiErrorResponseSchema.parse(overReceive.body).error.code).toBe('CONFLICT');

    const firstReceipt = await receive(store, draft.id, 'receipt-0000001', '5');
    const receipt = purchaseReceiptEnvelopeSchema.parse(firstReceipt.body).data;
    expect(receipt).toMatchObject({
      receiptNumber: 'GRN-000001',
      purchaseOrderId: draft.id,
      receivedBy: { id: store.owner.id, displayName: 'Olivia Owner' },
    });
    expect(receipt.items[0]).toMatchObject({ quantity: '5.000', unitCost: '10.0000' });

    const replay = await receive(store, draft.id, 'receipt-0000001', '5', 200);
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(
      await prisma.stockMovement.count({
        where: { organizationId: store.organizationId, type: 'RECEIPT' },
      }),
    ).toBe(1);

    let order = await getPurchaseOrder(store, draft.id);
    expect(order.status).toBe('PARTIALLY_RECEIVED');
    expect(order.items[0]).toMatchObject({
      quantityReceived: '5.000',
      quantityOutstanding: '7.000',
    });

    const secondReceipt = await receive(store, draft.id, 'receipt-0000002', '7');
    expect(purchaseReceiptEnvelopeSchema.parse(secondReceipt.body).data.receiptNumber).toBe(
      'GRN-000002',
    );

    order = await getPurchaseOrder(store, draft.id);
    expect(order.status).toBe('RECEIVED');
    expect(order.items[0]).toMatchObject({
      quantityReceived: '12.000',
      quantityOutstanding: '0.000',
      quantityReturnable: '12.000',
    });

    const invoiceResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/invoices`)
      .send({
        supplierInvoiceNumber: 'SUP-1001',
        invoiceDate: '2026-12-02',
        items: [{ purchaseOrderItemId: order.items[0]?.id, quantity: '5' }],
      })
      .expect(201);
    const invoice = supplierInvoiceEnvelopeSchema.parse(invoiceResponse.body).data;
    expect(invoice).toMatchObject({
      supplierInvoiceNumber: 'SUP-1001',
      invoiceDate: '2026-12-02',
      dueDate: '2027-01-01',
      subtotal: '50.0000',
      taxTotal: '9.0000',
      total: '59.0000',
    });

    const overInvoice = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/invoices`)
      .send({
        supplierInvoiceNumber: 'SUP-1002',
        invoiceDate: '2026-12-03',
        items: [{ purchaseOrderItemId: order.items[0]?.id, quantity: '8' }],
      })
      .expect(409);
    expect(apiErrorResponseSchema.parse(overInvoice.body).error.code).toBe('CONFLICT');

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/invoices`)
      .send({
        supplierInvoiceNumber: 'SUP-1002',
        invoiceDate: '2026-12-03',
        items: [{ purchaseOrderItemId: order.items[0]?.id, quantity: '7' }],
      })
      .expect(201);

    const duplicateInvoice = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/invoices`)
      .send({
        supplierInvoiceNumber: 'SUP-1001',
        invoiceDate: '2026-12-04',
        items: [{ purchaseOrderItemId: order.items[0]?.id, quantity: '1' }],
      })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicateInvoice.body).error.code).toBe('CONFLICT');

    const returnResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/returns`)
      .set('Idempotency-Key', 'return-0000001')
      .send({
        reason: 'DAMAGED',
        note: 'Two bags were torn.',
        items: [{ purchaseOrderItemId: order.items[0]?.id, quantity: '4' }],
      })
      .expect(201);
    const purchaseReturn = purchaseReturnEnvelopeSchema.parse(returnResponse.body).data;
    expect(purchaseReturn).toMatchObject({
      returnNumber: 'PRN-000001',
      reason: 'DAMAGED',
      note: 'Two bags were torn.',
    });

    const overReturn = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/returns`)
      .set('Idempotency-Key', 'return-0000002')
      .send({
        reason: 'EXCESS',
        items: [{ purchaseOrderItemId: order.items[0]?.id, quantity: '9' }],
      })
      .expect(409);
    expect(apiErrorResponseSchema.parse(overReturn.body).error.code).toBe('CONFLICT');

    order = await getPurchaseOrder(store, draft.id);
    expect(order.items[0]).toMatchObject({
      quantityReceived: '12.000',
      quantityReturned: '4.000',
      quantityReturnable: '8.000',
    });
    expect(order.receipts).toHaveLength(2);
    expect(order.invoices).toHaveLength(2);
    expect(order.returns).toHaveLength(1);

    const level = await prisma.inventoryLevel.findFirstOrThrow({
      where: {
        organizationId: store.organizationId,
        branchId: store.branchId,
        productId: product.id,
      },
    });
    expect(level.quantity.toString()).toBe('8');

    const movements = await prisma.stockMovement.findMany({
      where: { organizationId: store.organizationId, productId: product.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        type: true,
        reason: true,
        quantityDelta: true,
        quantityAfter: true,
        purchaseReceiptId: true,
        purchaseReturnId: true,
      },
    });
    expect(movements.map((movement) => movement.type)).toEqual(['RECEIPT', 'RECEIPT', 'RETURN']);
    expect(movements.map((movement) => movement.quantityAfter.toString())).toEqual([
      '5',
      '12',
      '8',
    ]);
    expect(movements[0]?.purchaseReceiptId).toBe(receipt.id);
    expect(movements[2]?.purchaseReturnId).toBe(purchaseReturn.id);
    expect(movements[2]?.reason).toBe('PURCHASE_RETURN');

    const invoiceList = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/purchase-invoices?supplierId=${supplier.id}`)
      .expect(200);
    expect(supplierInvoicesEnvelopeSchema.parse(invoiceList.body).data).toHaveLength(2);

    const returnList = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/purchase-returns`)
      .expect(200);
    expect(purchaseReturnsEnvelopeSchema.parse(returnList.body).data).toHaveLength(1);

    const auditActions = await prisma.auditLog.findMany({
      where: { organizationId: store.organizationId },
      select: { action: true },
    });
    const actions = auditActions.map((entry) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'supplier.created',
        'purchase_order.created',
        'purchase_order.updated',
        'purchase_order.ordered',
        'purchase.received',
        'supplier_invoice.created',
        'purchase.returned',
      ]),
    );
  });

  it('prevents a purchase return from driving stock negative', async () => {
    const store = await createStore();
    const supplier = await createSupplier(store.owner.agent, store.organizationId);
    const product = await createProductFixture(store);
    const draft = await createDraftOrder(store, supplier.id, product.id, '5');
    await orderPurchaseOrder(store, draft.id);
    await receive(store, draft.id, 'receipt-negative-01', '5');

    await addStock(store.owner.agent, store, product.id, '-5');

    const order = await getPurchaseOrder(store, draft.id);
    const stockOutReturn = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/returns`)
      .set('Idempotency-Key', 'return-negative-01')
      .send({
        reason: 'QUALITY',
        items: [{ purchaseOrderItemId: order.items[0]?.id, quantity: '1' }],
      })
      .expect(409);

    const error = apiErrorResponseSchema.parse(stockOutReturn.body).error;
    expect(error.code).toBe('CONFLICT');
    expect(error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'INSUFFICIENT_STOCK' })]),
    );

    const level = await prisma.inventoryLevel.findFirstOrThrow({
      where: {
        organizationId: store.organizationId,
        branchId: store.branchId,
        productId: product.id,
      },
    });
    expect(level.quantity.toString()).toBe('0');
  });

  it('serializes concurrent receipts against the same purchase order', async () => {
    const store = await createStore();
    const supplier = await createSupplier(store.owner.agent, store.organizationId);
    const product = await createProductFixture(store);
    const draft = await createDraftOrder(store, supplier.id, product.id, '10');
    await orderPurchaseOrder(store, draft.id);

    const order = await getPurchaseOrder(store, draft.id);
    const itemId = order.items[0]?.id;

    const responses = await Promise.all(
      ['parallel-receipt-1', 'parallel-receipt-2'].map((idempotencyKey) =>
        store.owner.agent
          .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/receipts`)
          .set('Idempotency-Key', idempotencyKey)
          .send({ items: [{ purchaseOrderItemId: itemId, quantity: '10' }] }),
      ),
    );

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);

    const finalOrder = await getPurchaseOrder(store, draft.id);
    expect(finalOrder.status).toBe('RECEIVED');
    expect(finalOrder.items[0]?.quantityReceived).toBe('10.000');
    expect(
      await prisma.purchaseReceipt.count({
        where: { organizationId: store.organizationId, purchaseOrderId: draft.id },
      }),
    ).toBe(1);

    const level = await prisma.inventoryLevel.findFirstOrThrow({
      where: {
        organizationId: store.organizationId,
        branchId: store.branchId,
        productId: product.id,
      },
    });
    expect(level.quantity.toString()).toBe('10');
  });

  it('enforces purchase status guards, RBAC, and request validation', async () => {
    const store = await createStore();
    const supplier = await createSupplier(store.owner.agent, store.organizationId);
    const product = await createProductFixture(store);

    const inactiveSupplier = await createSupplier(store.owner.agent, store.organizationId, {
      name: 'Closed Supplier',
      status: 'INACTIVE',
    });

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases`)
      .send({
        branchId: store.branchId,
        supplierId: inactiveSupplier.id,
        items: [{ productId: product.id, quantity: '1' }],
      })
      .expect(409);

    const draft = await createDraftOrder(store, supplier.id, product.id);

    const missingIdempotency = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/receipts`)
      .send({ items: [{ purchaseOrderItemId: draft.items[0]?.id, quantity: '1' }] })
      .expect(400);
    expect(apiErrorResponseSchema.parse(missingIdempotency.body).error.code).toBe(
      'VALIDATION_ERROR',
    );

    await receive(store, draft.id, 'draft-receipt-0001', '1', 409);

    const ordered = await orderPurchaseOrder(store, draft.id);
    expect(ordered.status).toBe('ORDERED');
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/cancel`)
      .expect(200);

    await receive(store, draft.id, 'cancelled-receipt-1', '1', 409);

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases`)
      .send({
        branchId: store.branchId,
        supplierId: supplier.id,
        items: [
          { productId: product.id, quantity: '1' },
          { productId: product.id, quantity: '2' },
        ],
      })
      .expect(400);

    const manager = await registerUser('manager@example.test', 'Morgan Manager');
    await addMember(store.owner.agent, store.organizationId, manager.email, 'manager');
    await manager.agent.get(`/api/v1/orgs/${store.organizationId}/purchases`).expect(200);
    await manager.agent.get(`/api/v1/orgs/${store.organizationId}/suppliers`).expect(200);

    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/purchases`).expect(403);
    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases`)
      .send({
        branchId: store.branchId,
        supplierId: supplier.id,
        items: [{ productId: product.id, quantity: '1' }],
      })
      .expect(403);
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/purchase-invoices`).expect(403);

    const otherStore = await createStore(
      'summit-outdoors',
      'Summit Outdoors',
      'other@example.test',
    );
    const otherSupplier = await createSupplier(otherStore.owner.agent, otherStore.organizationId);
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/purchases`)
      .send({
        branchId: store.branchId,
        supplierId: otherSupplier.id,
        items: [{ productId: product.id, quantity: '1' }],
      })
      .expect(404);
    await store.owner.agent
      .get(`/api/v1/orgs/${otherStore.organizationId}/purchases/${draft.id}`)
      .expect(404);
  });
});
