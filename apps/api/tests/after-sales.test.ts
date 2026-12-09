import {
  apiErrorResponseSchema,
  saleEnvelopeSchema,
  saleExchangeEnvelopeSchema,
  saleExchangesEnvelopeSchema,
  saleVoidEnvelopeSchema,
  type Sale,
  type SaleVoid,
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

async function createStore(ownerEmail = 'owner@example.test'): Promise<StoreFixture> {
  const owner = await registerUser(ownerEmail, 'Olivia Owner');
  const organization = await createOrganization(
    owner.agent,
    'Riverside Market',
    ownerEmail.split('@')[0] ?? 'riverside',
  );
  const branch = await getBranch(owner.agent, organization.id, 'MAIN');
  return { owner, organizationId: organization.id, branchId: branch.id };
}

async function addStock(
  agent: TestAgent,
  organizationId: string,
  branchId: string,
  productId: string,
  quantity: string,
): Promise<void> {
  await agent
    .post(`/api/v1/orgs/${organizationId}/inventory/adjustments`)
    .send({ branchId, productId, quantityDelta: quantity, reason: 'RECEIPT' })
    .expect(201);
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

function checkoutBody(
  branchId: string,
  items: Array<{ productId: string; quantity: string; discount?: string }>,
  payments: Array<{
    method: 'CASH' | 'UPI' | 'CARD';
    amount: string;
    tenderedAmount?: string;
    reference?: string;
  }>,
  extra: { customerId?: string; notes?: string } = {},
) {
  return {
    branchId,
    items: items.map((item) => ({ discount: '0', ...item })),
    payments,
    ...extra,
  };
}

async function checkout(
  agent: TestAgent,
  organizationId: string,
  idempotencyKey: string,
  body: ReturnType<typeof checkoutBody>,
): Promise<Sale> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/sales`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(201);

  return saleEnvelopeSchema.parse(response.body).data;
}

function saleItem(sale: Sale, productId: string) {
  const item = sale.items.find((entry) => entry.productId === productId);
  if (!item) {
    throw new Error(`Sale item ${productId} was not found.`);
  }

  return item;
}

function voidSale(
  agent: TestAgent,
  organizationId: string,
  saleId: string,
  idempotencyKey: string,
  body: { reason: string; notes?: string },
  expectedStatus = 201,
) {
  return agent
    .post(`/api/v1/orgs/${organizationId}/sales/${saleId}/void`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(expectedStatus);
}

function parseVoid(response: { body: unknown }): SaleVoid {
  return saleVoidEnvelopeSchema.parse(response.body).data;
}

function createExchange(
  agent: TestAgent,
  organizationId: string,
  saleId: string,
  idempotencyKey: string,
  body: {
    reason: string;
    notes?: string;
    returnItems: Array<{
      saleItemId: string;
      quantity: string;
      disposition: 'RESTOCK' | 'WRITE_OFF';
    }>;
    items: Array<{ productId: string; quantity: string; discount?: string }>;
    payments: Array<{
      method: 'CASH' | 'UPI' | 'CARD';
      amount: string;
      tenderedAmount?: string;
      reference?: string;
    }>;
  },
  expectedStatus = 201,
) {
  return agent
    .post(`/api/v1/orgs/${organizationId}/sales/${saleId}/exchanges`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(expectedStatus);
}

describe('sale voids', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('voids a same-day sale, reverses stock, refunds each tender, and voids the invoice', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: category.id,
      costPrice: '40.0000',
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    const milk = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Whole Milk',
      sku: 'MILK-001',
      categoryId: category.id,
      costPrice: '20.0000',
      sellingPrice: '50.0000',
      taxCategory: 'REDUCED',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '10');
    await addStock(store.owner.agent, store.organizationId, store.branchId, milk.id, '10');

    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-void-0001',
      checkoutBody(
        store.branchId,
        [
          { productId: coffee.id, quantity: '2', discount: '20' },
          { productId: milk.id, quantity: '1' },
        ],
        [
          { method: 'UPI', amount: '200', reference: 'upi-void-1' },
          { method: 'CASH', amount: '64.90', tenderedAmount: '100' },
        ],
      ),
    );
    expect(sale).toMatchObject({ total: '264.9000', status: 'COMPLETED' });

    const response = await voidSale(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'void-full-0001',
      { reason: 'PAYMENT_ERROR', notes: '  card machine failed  ' },
    );
    const saleVoid = parseVoid(response);
    expect(saleVoid).toMatchObject({
      voidNumber: 'VOID-000001',
      saleId: sale.id,
      invoiceNumber: 'INV-000001',
      currency: 'INR',
      subtotal: '230.0000',
      discountTotal: '20.0000',
      taxTotal: '34.9000',
      total: '264.9000',
      reason: 'PAYMENT_ERROR',
      notes: 'card machine failed',
      branch: { id: store.branchId, code: 'MAIN' },
      voidedBy: { id: store.owner.id, displayName: 'Olivia Owner' },
    });
    expect(
      saleVoid.refunds.map((refund) => [refund.method, refund.amount, refund.reference]).sort(),
    ).toEqual(
      [
        ['UPI', '200.0000', 'upi-void-1'],
        ['CASH', '64.9000', null],
      ].sort(),
    );
    expect(response.headers['idempotent-replay']).toBeUndefined();

    const voidedSale = saleEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}`)
          .expect(200)
      ).body,
    ).data;
    expect(voidedSale.status).toBe('VOIDED');
    expect(voidedSale.invoice?.status).toBe('VOIDED');
    expect(voidedSale.invoice?.invoiceNumber).toBe('INV-000001');

    const stock = await prisma.inventoryLevel.findMany({
      where: { organizationId: store.organizationId, branchId: store.branchId },
      select: { productId: true, quantity: true },
    });
    expect(
      stock.map((level) => [level.productId, level.quantity.toFixed(3)] as const).sort(),
    ).toEqual(
      [
        [coffee.id, '10.000'],
        [milk.id, '10.000'],
      ].sort(),
    );

    const movements = await prisma.stockMovement.findMany({
      where: { organizationId: store.organizationId, saleVoidId: saleVoid.id },
      select: { type: true, reason: true, productId: true, quantityDelta: true },
    });
    expect(movements).toHaveLength(2);
    expect(movements.every((movement) => movement.type === 'RETURN')).toBe(true);
    expect(
      movements.map((movement) => [
        movement.productId,
        movement.quantityDelta.toFixed(3),
        movement.reason,
      ]),
    ).toEqual(
      expect.arrayContaining([
        [coffee.id, '2.000', 'CUSTOMER_RETURN'],
        [milk.id, '1.000', 'CUSTOMER_RETURN'],
      ]),
    );

    const refunds = await prisma.refund.findMany({
      where: { saleVoidId: saleVoid.id },
      select: { saleReturnId: true, amount: true },
    });
    expect(refunds).toHaveLength(2);
    expect(refunds.every((refund) => refund.saleReturnId === null)).toBe(true);
    expect(refunds.reduce((total, refund) => total + Number(refund.amount), 0)).toBe(264.9);

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: store.organizationId, action: 'sale.voided' },
      select: { targetId: true, metadata: true },
    });
    expect(audit.targetId).toBe(saleVoid.id);
    expect(audit.metadata).toMatchObject({
      voidNumber: 'VOID-000001',
      saleId: sale.id,
      invoiceNumber: 'INV-000001',
      total: '264.9000',
      itemCount: 2,
      refundMethods: ['UPI', 'CASH'],
    });

    const replay = await voidSale(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'void-full-0001',
      { reason: 'PAYMENT_ERROR', notes: 'card machine failed' },
      200,
    );
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(parseVoid(replay).id).toBe(saleVoid.id);

    const conflictingReplay = await voidSale(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'void-full-0001',
      { reason: 'DUPLICATE' },
      409,
    );
    expect(apiErrorResponseSchema.parse(conflictingReplay.body).error.code).toBe('CONFLICT');

    await voidSale(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'void-full-0002',
      { reason: 'DUPLICATE' },
      409,
    );

    const fetched = saleVoidEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/void`)
          .expect(200)
      ).body,
    ).data;
    expect(fetched.id).toBe(saleVoid.id);

    expect(await prisma.saleVoid.count({ where: { saleId: sale.id } })).toBe(1);
    expect(await prisma.sale.count({ where: { id: sale.id, status: 'VOIDED' } })).toBe(1);
  });

  it('blocks voiding sales with returns and enforces the sale:void permission', async () => {
    const store = await createStore();
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    const category = await createCategory(store.owner.agent, store.organizationId, 'Dairy');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Paneer',
      sku: 'PAN-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '5');

    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-void-return-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'UPI', amount: '118' }],
      ),
    );

    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/void`)
      .set('Idempotency-Key', 'void-cashier-0001')
      .send({ reason: 'CUSTOMER_REQUEST' })
      .expect(403);

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returns`)
      .set('Idempotency-Key', 'return-before-void-0001')
      .send({
        reason: 'QUALITY',
        items: [
          {
            saleItemId: saleItem(sale, product.id).id,
            quantity: '1',
            disposition: 'RESTOCK',
          },
        ],
      })
      .expect(201);

    const blocked = await voidSale(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'void-after-return-0001',
      { reason: 'CUSTOMER_REQUEST' },
      409,
    );
    expect(apiErrorResponseSchema.parse(blocked.body).error.message).toContain(
      'already been processed',
    );
    expect(await prisma.saleVoid.count({ where: { saleId: sale.id } })).toBe(0);

    const other = await createStore('owner-b@example.test');
    await other.owner.agent
      .post(`/api/v1/orgs/${other.organizationId}/sales/${sale.id}/void`)
      .set('Idempotency-Key', 'void-tenant-0001')
      .send({ reason: 'CUSTOMER_REQUEST' })
      .expect(404);
    await other.owner.agent
      .get(`/api/v1/orgs/${other.organizationId}/sales/${sale.id}/void`)
      .expect(404);
  });

  it('serializes concurrent voids so a sale is reversed exactly once', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Grocery');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Basmati Rice',
      sku: 'RICE-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'ZERO',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '5');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-void-concurrent-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'CASH', amount: '100' }],
      ),
    );

    const [first, second] = await Promise.all([
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/void`)
        .set('Idempotency-Key', 'void-concurrent-a')
        .send({ reason: 'CUSTOMER_REQUEST' }),
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/void`)
        .set('Idempotency-Key', 'void-concurrent-b')
        .send({ reason: 'DUPLICATE' }),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(await prisma.saleVoid.count({ where: { saleId: sale.id } })).toBe(1);
    const refundTotal = await prisma.refund.aggregate({
      where: { saleId: sale.id },
      _sum: { amount: true },
    });
    expect(refundTotal._sum.amount?.toFixed(4)).toBe('100.0000');
  });
});

describe('sale exchanges', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('refunds the return and fully pays the replacement sale, settling the difference', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    const milk = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Whole Milk',
      sku: 'MILK-001',
      categoryId: category.id,
      sellingPrice: '50.0000',
      taxCategory: 'REDUCED',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '10');
    await addStock(store.owner.agent, store.organizationId, store.branchId, milk.id, '10');

    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-exchange-0001',
      checkoutBody(
        store.branchId,
        [{ productId: coffee.id, quantity: '2' }],
        [{ method: 'CASH', amount: '236' }],
      ),
    );

    const response = await createExchange(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'exchange-return-0001',
      {
        reason: 'CHANGED_MIND',
        notes: '  swapped coffee for milk  ',
        returnItems: [
          {
            saleItemId: saleItem(sale, coffee.id).id,
            quantity: '1',
            disposition: 'RESTOCK',
          },
        ],
        items: [{ productId: milk.id, quantity: '1' }],
        payments: [{ method: 'UPI', amount: '52.50', reference: 'upi-exchange-1' }],
      },
    );
    const exchange = saleExchangeEnvelopeSchema.parse(response.body).data;
    expect(exchange).toMatchObject({
      exchangeNumber: 'EXC-000001',
      originalSaleId: sale.id,
      originalInvoiceNumber: 'INV-000001',
      replacementInvoiceNumber: 'INV-000002',
      returnNumber: 'RET-000001',
      creditNoteNumber: 'CN-000001',
      currency: 'INR',
      returnTotal: '118.0000',
      replacementTotal: '52.5000',
      customerPaymentTotal: '0.0000',
      storeRefundTotal: '65.5000',
      settlementType: 'STORE_REFUNDS',
      reason: 'CHANGED_MIND',
      notes: 'swapped coffee for milk',
      createdBy: { id: store.owner.id, displayName: 'Olivia Owner' },
    });
    expect(response.headers['idempotent-replay']).toBeUndefined();

    const replacement = saleEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/sales/${exchange.replacementSaleId}`)
          .expect(200)
      ).body,
    ).data;
    expect(replacement).toMatchObject({
      status: 'COMPLETED',
      total: '52.5000',
      amountPaid: '52.5000',
      invoice: { invoiceNumber: 'INV-000002', status: 'ISSUED' },
    });
    expect(replacement.items).toHaveLength(1);
    expect(replacement.items[0]).toMatchObject({ productId: milk.id, quantity: '1.000' });
    expect(replacement.payments).toHaveLength(1);
    expect(replacement.payments[0]).toMatchObject({
      method: 'UPI',
      amount: '52.5000',
      reference: 'upi-exchange-1',
    });

    const returned = await prisma.saleReturn.findUniqueOrThrow({
      where: { id: exchange.saleReturnId },
      select: {
        status: true,
        total: true,
        refunds: { select: { saleReturnId: true, method: true, amount: true } },
        creditNote: { select: { creditNoteNumber: true } },
        items: { select: { quantity: true, disposition: true } },
      },
    });
    expect(returned).toMatchObject({
      status: 'COMPLETED',
      creditNote: { creditNoteNumber: 'CN-000001' },
    });
    expect(returned.total.toFixed(4)).toBe('118.0000');
    expect(returned.refunds).toHaveLength(1);
    expect(returned.refunds[0]).toMatchObject({
      saleReturnId: exchange.saleReturnId,
      method: 'CASH',
    });
    expect(returned.refunds[0]?.amount.toFixed(4)).toBe('118.0000');
    expect(returned.items[0]).toMatchObject({ disposition: 'RESTOCK' });

    const stock = await prisma.inventoryLevel.findMany({
      where: { organizationId: store.organizationId, branchId: store.branchId },
      select: { productId: true, quantity: true },
    });
    expect(
      stock.map((level) => [level.productId, level.quantity.toFixed(3)] as const).sort(),
    ).toEqual(
      [
        [coffee.id, '9.000'],
        [milk.id, '9.000'],
      ].sort(),
    );

    const original = saleEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}`)
          .expect(200)
      ).body,
    ).data;
    expect(original.status).toBe('COMPLETED');
    expect(original.invoice?.status).toBe('ISSUED');

    const listed = saleExchangesEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/exchanges`)
          .expect(200)
      ).body,
    );
    expect(listed.data).toHaveLength(1);
    expect(listed.data[0]?.id).toBe(exchange.id);

    const replay = await createExchange(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'exchange-return-0001',
      {
        reason: 'CHANGED_MIND',
        notes: 'swapped coffee for milk',
        returnItems: [
          {
            saleItemId: saleItem(sale, coffee.id).id,
            quantity: '1',
            disposition: 'RESTOCK',
          },
        ],
        items: [{ productId: milk.id, quantity: '1' }],
        payments: [{ method: 'UPI', amount: '52.50', reference: 'upi-exchange-1' }],
      },
      200,
    );
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(saleExchangeEnvelopeSchema.parse(replay.body).data.id).toBe(exchange.id);

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: store.organizationId, action: 'sale.exchanged' },
      select: { targetId: true, metadata: true },
    });
    expect(audit.targetId).toBe(exchange.id);
    expect(audit.metadata).toMatchObject({
      exchangeNumber: 'EXC-000001',
      originalSaleId: sale.id,
      replacementInvoiceNumber: 'INV-000002',
      returnNumber: 'RET-000001',
      returnTotal: '118.0000',
      replacementTotal: '52.5000',
      storeRefundTotal: '65.5000',
      settlementType: 'STORE_REFUNDS',
      refundMethods: ['CASH'],
    });
  });

  it('charges the customer the difference when the replacement costs more', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    const milk = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Whole Milk',
      sku: 'MILK-001',
      categoryId: category.id,
      sellingPrice: '50.0000',
      taxCategory: 'REDUCED',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '10');
    await addStock(store.owner.agent, store.organizationId, store.branchId, milk.id, '10');

    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-exchange-upgrade-0001',
      checkoutBody(
        store.branchId,
        [{ productId: milk.id, quantity: '2' }],
        [{ method: 'CASH', amount: '105', tenderedAmount: '105' }],
      ),
    );

    const exchange = saleExchangeEnvelopeSchema.parse(
      (
        await createExchange(
          store.owner.agent,
          store.organizationId,
          sale.id,
          'exchange-upgrade-0001',
          {
            reason: 'CHANGED_MIND',
            returnItems: [
              {
                saleItemId: saleItem(sale, milk.id).id,
                quantity: '1',
                disposition: 'RESTOCK',
              },
            ],
            items: [{ productId: coffee.id, quantity: '1' }],
            payments: [{ method: 'CASH', amount: '118', tenderedAmount: '118' }],
          },
        )
      ).body,
    ).data;

    expect(exchange).toMatchObject({
      returnTotal: '52.5000',
      replacementTotal: '118.0000',
      customerPaymentTotal: '65.5000',
      storeRefundTotal: '0.0000',
      settlementType: 'CUSTOMER_PAYS',
      replacementInvoiceNumber: 'INV-000002',
      returnNumber: 'RET-000001',
      creditNoteNumber: 'CN-000001',
    });

    const replacement = await prisma.sale.findUniqueOrThrow({
      where: { id: exchange.replacementSaleId },
      select: {
        total: true,
        amountPaid: true,
        payments: { select: { method: true, amount: true } },
      },
    });
    expect(replacement.total.toFixed(4)).toBe('118.0000');
    expect(replacement.amountPaid.toFixed(4)).toBe('118.0000');
    expect(replacement.payments).toHaveLength(1);
    expect(replacement.payments[0]?.method).toBe('CASH');

    const refunds = await prisma.refund.findMany({
      where: { saleId: sale.id },
      select: { amount: true },
    });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]?.amount.toFixed(4)).toBe('52.5000');

    const stock = await prisma.inventoryLevel.findMany({
      where: { organizationId: store.organizationId, branchId: store.branchId },
      select: { productId: true, quantity: true },
    });
    expect(
      stock.map((level) => [level.productId, level.quantity.toFixed(3)] as const).sort(),
    ).toEqual(
      [
        [coffee.id, '9.000'],
        [milk.id, '9.000'],
      ].sort(),
    );
  });

  it('restocks before selling so the same item can be exchanged in place', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Apparel');
    const shirt = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Cotton Shirt',
      sku: 'SHIRT-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, shirt.id, '1');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-exchange-inplace-0001',
      checkoutBody(
        store.branchId,
        [{ productId: shirt.id, quantity: '1' }],
        [{ method: 'CARD', amount: '118' }],
      ),
    );
    const line = saleItem(sale, shirt.id);

    const exchange = saleExchangeEnvelopeSchema.parse(
      (
        await createExchange(
          store.owner.agent,
          store.organizationId,
          sale.id,
          'exchange-inplace-0001',
          {
            reason: 'WRONG_ITEM',
            returnItems: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
            items: [{ productId: shirt.id, quantity: '1' }],
            payments: [{ method: 'CARD', amount: '118' }],
          },
        )
      ).body,
    ).data;

    expect(exchange).toMatchObject({
      returnTotal: '118.0000',
      replacementTotal: '118.0000',
      customerPaymentTotal: '0.0000',
      storeRefundTotal: '0.0000',
      settlementType: 'EVEN',
    });

    const stock = await prisma.inventoryLevel.findFirstOrThrow({
      where: {
        organizationId: store.organizationId,
        branchId: store.branchId,
        productId: shirt.id,
      },
      select: { quantity: true },
    });
    expect(stock.quantity.toFixed(3)).toBe('0.000');
    expect(
      await prisma.sale.count({
        where: { organizationId: store.organizationId, status: 'COMPLETED' },
      }),
    ).toBe(2);
  });

  it('rejects over-returns, cashier exchanges, and cross-tenant access', async () => {
    const store = await createStore();
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    const category = await createCategory(store.owner.agent, store.organizationId, 'Grocery');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Basmati Rice',
      sku: 'RICE-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'ZERO',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '5');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-exchange-errors-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'UPI', amount: '100' }],
      ),
    );
    const line = saleItem(sale, product.id);

    const overReturn = await createExchange(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'exchange-over-return-0001',
      {
        reason: 'CHANGED_MIND',
        returnItems: [{ saleItemId: line.id, quantity: '2', disposition: 'RESTOCK' }],
        items: [{ productId: product.id, quantity: '1' }],
        payments: [{ method: 'UPI', amount: '100' }],
      },
      409,
    );
    expect(apiErrorResponseSchema.parse(overReturn.body).error.details?.[0]?.code).toBe(
      'EXCEEDS_RETURNABLE_QUANTITY',
    );

    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/exchanges`)
      .set('Idempotency-Key', 'exchange-cashier-0001')
      .send({
        reason: 'CHANGED_MIND',
        returnItems: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
        items: [{ productId: product.id, quantity: '1', discount: '0' }],
        payments: [{ method: 'UPI', amount: '100' }],
      })
      .expect(403);

    const other = await createStore('owner-b@example.test');
    await other.owner.agent
      .get(`/api/v1/orgs/${other.organizationId}/sales/${sale.id}/exchanges`)
      .expect(404);
    await createExchange(
      other.owner.agent,
      other.organizationId,
      sale.id,
      'exchange-tenant-0001',
      {
        reason: 'CHANGED_MIND',
        returnItems: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
        items: [{ productId: product.id, quantity: '1' }],
        payments: [{ method: 'UPI', amount: '100' }],
      },
      404,
    );

    expect(await prisma.saleExchange.count({ where: { originalSaleId: sale.id } })).toBe(0);
    expect(await prisma.saleReturn.count({ where: { saleId: sale.id } })).toBe(0);
  });

  it('keeps exchange documents append-only', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Grocery');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Toor Dal',
      sku: 'DAL-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'ZERO',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '5');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-exchange-immutable-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'UPI', amount: '100' }],
      ),
    );
    const exchange = saleExchangeEnvelopeSchema.parse(
      (
        await createExchange(
          store.owner.agent,
          store.organizationId,
          sale.id,
          'exchange-immutable-0001',
          {
            reason: 'QUALITY',
            returnItems: [
              {
                saleItemId: saleItem(sale, product.id).id,
                quantity: '1',
                disposition: 'RESTOCK',
              },
            ],
            items: [{ productId: product.id, quantity: '1' }],
            payments: [{ method: 'UPI', amount: '100' }],
          },
        )
      ).body,
    ).data;

    await expect(
      prisma.saleExchange.update({
        where: { id: exchange.id },
        data: { notes: 'rewritten' },
      }),
    ).rejects.toThrow(/append-only/i);
    await expect(prisma.saleExchange.delete({ where: { id: exchange.id } })).rejects.toThrow(
      /append-only/i,
    );
    await expect(
      prisma.sale.update({ where: { id: sale.id }, data: { status: 'VOIDED' } }),
    ).rejects.toThrow(/void document/i);
  });
});
