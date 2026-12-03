import {
  apiErrorResponseSchema,
  customerEnvelopeSchema,
  customersEnvelopeSchema,
  invoiceEnvelopeSchema,
  posProductEnvelopeSchema,
  posProductsEnvelopeSchema,
  saleEnvelopeSchema,
  salesEnvelopeSchema,
  taxSettingEnvelopeSchema,
  type PosProduct,
  type Sale,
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

async function createStore(): Promise<StoreFixture> {
  const owner = await registerUser('owner@example.test', 'Olivia Owner');
  const organization = await createOrganization(
    owner.agent,
    'Riverside Market',
    'riverside-market',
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
    .send({
      branchId,
      productId,
      quantityDelta: quantity,
      reason: 'RECEIPT',
    })
    .expect(201);
}

async function createCustomer(
  agent: TestAgent,
  organizationId: string,
  input: {
    name: string;
    phone?: string;
    email?: string;
    gstin?: string;
    address?: string;
  },
): Promise<string> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/customers`)
    .send(input)
    .expect(201);
  return customerEnvelopeSchema.parse(response.body).data.id;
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
    items: items.map((item) => ({
      discount: '0',
      ...item,
    })),
    payments,
    ...extra,
  };
}

function checkout(
  agent: TestAgent,
  organizationId: string,
  idempotencyKey: string,
  body: ReturnType<typeof checkoutBody>,
  expectedStatus = 201,
) {
  return agent
    .post(`/api/v1/orgs/${organizationId}/sales`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(expectedStatus);
}

function saleItem(sale: Sale, productId: string) {
  const item = sale.items.find((entry) => entry.productId === productId);
  if (!item) {
    throw new Error(`Sale item ${productId} was not found.`);
  }

  return item;
}

describe('POS checkout', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('completes a split-payment sale with GST, discounts, invoice, and stock ledger', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      barcode: '9000000000011',
      categoryId: category.id,
      costPrice: '40.0000',
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    const milk = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Whole Milk',
      sku: 'MILK-001',
      barcode: '9000000000028',
      categoryId: category.id,
      costPrice: '20.0000',
      sellingPrice: '50.0000',
      taxCategory: 'REDUCED',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '10');
    await addStock(store.owner.agent, store.organizationId, store.branchId, milk.id, '10');

    const customerId = await createCustomer(store.owner.agent, store.organizationId, {
      name: 'Priya Sharma',
      phone: '5550101002',
      email: 'priya@example.test',
      gstin: '27AAPFU0939F1ZV',
      address: '14 Market Street',
    });

    const response = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-split-0001',
      checkoutBody(
        store.branchId,
        [
          { productId: coffee.id, quantity: '2', discount: '20' },
          { productId: milk.id, quantity: '1' },
        ],
        [
          { method: 'UPI', amount: '200', reference: ' upi-42 ' },
          { method: 'CASH', amount: '64.90', tenderedAmount: '100' },
        ],
        { customerId, notes: 'Office order' },
      ),
    );

    const sale = saleEnvelopeSchema.parse(response.body).data;
    expect(sale).toMatchObject({
      status: 'COMPLETED',
      branch: { id: store.branchId, code: 'MAIN' },
      customer: {
        id: customerId,
        name: 'Priya Sharma',
        phone: '5550101002',
        gstin: '27AAPFU0939F1ZV',
      },
      currency: 'INR',
      subtotal: '230.0000',
      discountTotal: '20.0000',
      taxTotal: '34.9000',
      total: '264.9000',
      amountPaid: '264.9000',
      changeDue: '35.1000',
      pricesIncludeTax: false,
      notes: 'Office order',
    });
    expect(response.headers.location).toBe(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}`);

    const coffeeLine = saleItem(sale, coffee.id);
    expect(coffeeLine).toMatchObject({
      name: 'Arabica Coffee',
      sku: 'COF-001',
      barcode: '9000000000011',
      unit: 'EACH',
      quantity: '2.000',
      unitPrice: '100.0000',
      grossAmount: '200.0000',
      discountAmount: '20.0000',
      netAmount: '180.0000',
      taxRateBps: 1800,
      taxAmount: '32.4000',
      lineTotal: '212.4000',
    });
    expect(saleItem(sale, milk.id)).toMatchObject({
      netAmount: '50.0000',
      taxRateBps: 500,
      taxAmount: '2.5000',
      lineTotal: '52.5000',
    });

    expect(sale.payments).toHaveLength(2);
    expect(sale.payments.find((payment) => payment.method === 'UPI')).toMatchObject({
      status: 'CAPTURED',
      amount: '200.0000',
      tenderedAmount: null,
      changeAmount: null,
      reference: 'upi-42',
    });
    expect(sale.payments.find((payment) => payment.method === 'CASH')).toMatchObject({
      amount: '64.9000',
      tenderedAmount: '100.0000',
      changeAmount: '35.1000',
    });

    expect(sale.invoice).toMatchObject({
      invoiceNumber: 'INV-000001',
      sequence: 1,
      status: 'ISSUED',
      currency: 'INR',
      snapshot: {
        invoiceNumber: 'INV-000001',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        gstScheme: 'INTRA_STATE',
        seller: { legalName: 'Riverside Market', gstin: null, address: null },
        customer: {
          name: 'Priya Sharma',
          email: 'priya@example.test',
          gstin: '27AAPFU0939F1ZV',
          address: '14 Market Street',
        },
        subtotal: '230.0000',
        discountTotal: '20.0000',
        taxTotal: '34.9000',
        total: '264.9000',
        amountPaid: '264.9000',
        changeDue: '35.1000',
        pricesIncludeTax: false,
        notes: 'Office order',
      },
    });

    const snapshotItems = sale.invoice?.snapshot.items ?? [];
    expect(snapshotItems).toHaveLength(2);
    expect(snapshotItems.find((item) => item.sku === 'COF-001')).toMatchObject({
      name: 'Arabica Coffee',
      quantity: '2.000',
      discountAmount: '20.0000',
      taxAmount: '32.4000',
      lineTotal: '212.4000',
    });
    expect(snapshotItems.find((item) => item.name === 'Whole Milk')).toMatchObject({
      lineTotal: '52.5000',
    });

    const snapshotPayments = sale.invoice?.snapshot.payments ?? [];
    expect(snapshotPayments).toHaveLength(2);
    expect(snapshotPayments.find((payment) => payment.method === 'UPI')).toMatchObject({
      amount: '200.0000',
    });
    expect(snapshotPayments.find((payment) => payment.method === 'CASH')).toMatchObject({
      amount: '64.9000',
      tenderedAmount: '100.0000',
      changeAmount: '35.1000',
    });

    const stock = await prisma.inventoryLevel.findMany({
      where: { organizationId: store.organizationId, branchId: store.branchId },
      select: { productId: true, quantity: true },
    });
    expect(
      stock.map((level) => [level.productId, level.quantity.toFixed(3)] as const).sort(),
    ).toEqual(
      [
        [coffee.id, '8.000'],
        [milk.id, '9.000'],
      ].sort(),
    );

    const movements = await prisma.stockMovement.findMany({
      where: { organizationId: store.organizationId, saleId: sale.id },
      select: {
        type: true,
        productId: true,
        quantityDelta: true,
        quantityAfter: true,
        saleId: true,
      },
    });
    expect(movements).toHaveLength(2);
    expect(
      movements
        .map((movement) => ({
          ...movement,
          quantityDelta: movement.quantityDelta.toFixed(3),
          quantityAfter: movement.quantityAfter.toFixed(3),
        }))
        .sort((left, right) => left.productId.localeCompare(right.productId)),
    ).toEqual(
      [
        {
          type: 'SALE',
          productId: coffee.id,
          quantityDelta: '-2.000',
          quantityAfter: '8.000',
          saleId: sale.id,
        },
        {
          type: 'SALE',
          productId: milk.id,
          quantityDelta: '-1.000',
          quantityAfter: '9.000',
          saleId: sale.id,
        },
      ].sort((left, right) => left.productId.localeCompare(right.productId)),
    );

    const invoice = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/invoice`)
      .expect(200);
    expect(invoiceEnvelopeSchema.parse(invoice.body).data).toEqual(sale.invoice);

    const listed = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/sales`)
      .expect(200);
    const sales = salesEnvelopeSchema.parse(listed.body);
    expect(sales.data).toHaveLength(1);
    expect(sales.data[0]?.id).toBe(sale.id);
    expect(sales.meta).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: store.organizationId, action: 'sale.completed' },
      select: { targetId: true, metadata: true },
    });
    expect(audit.targetId).toBe(sale.id);
    expect(audit.metadata).toMatchObject({
      invoiceNumber: 'INV-000001',
      branchId: store.branchId,
      total: '264.9000',
      paymentMethods: ['UPI', 'CASH'],
    });
  });

  it('supports inclusive GST, idempotent replay, and immutable invoice snapshots', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Beverages');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Iced Tea',
      sku: 'TEA-001',
      categoryId: category.id,
      costPrice: '30.0000',
      sellingPrice: '118.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '5');

    const taxSetting = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/tax-settings`)
      .expect(200);
    expect(taxSettingEnvelopeSchema.parse(taxSetting.body).data).toMatchObject({
      standardRateBps: 1800,
      reducedRateBps: 500,
      pricesIncludeTax: false,
      gstScheme: 'INTRA_STATE',
      invoicePrefix: 'INV',
    });

    await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/tax-settings`)
      .send({
        legalName: 'Riverside Retail Pvt Ltd',
        gstin: '27AAPFU0939F1ZV',
        address: '1 River Road',
        pricesIncludeTax: true,
        gstScheme: 'INTER_STATE',
      })
      .expect(200);

    const body = checkoutBody(
      store.branchId,
      [{ productId: product.id, quantity: '1' }],
      [{ method: 'CASH', amount: '118', tenderedAmount: '120' }],
    );
    const first = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-inclusive-0001',
      body,
    );
    const sale = saleEnvelopeSchema.parse(first.body).data;
    expect(sale).toMatchObject({
      subtotal: '100.0000',
      taxTotal: '18.0000',
      total: '118.0000',
      amountPaid: '118.0000',
      changeDue: '2.0000',
      pricesIncludeTax: true,
    });
    expect(saleItem(sale, product.id)).toMatchObject({
      grossAmount: '118.0000',
      netAmount: '100.0000',
      taxAmount: '18.0000',
      lineTotal: '118.0000',
    });
    expect(sale.invoice?.snapshot.seller).toEqual({
      legalName: 'Riverside Retail Pvt Ltd',
      gstin: '27AAPFU0939F1ZV',
      address: '1 River Road',
    });
    expect(sale.invoice?.snapshot.gstScheme).toBe('INTER_STATE');

    const replay = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-inclusive-0001',
      body,
      200,
    );
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(saleEnvelopeSchema.parse(replay.body).data.id).toBe(sale.id);
    expect(await prisma.sale.count({ where: { organizationId: store.organizationId } })).toBe(1);

    const conflict = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'checkout-inclusive-0001')
      .send({
        ...body,
        items: [{ productId: product.id, quantity: '2', discount: '0' }],
      })
      .expect(409);
    expect(apiErrorResponseSchema.parse(conflict.body).error.code).toBe('CONFLICT');

    await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/products/${product.id}`)
      .send({ name: 'Renamed Tea', sellingPrice: '999.0000' })
      .expect(200);
    await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/tax-settings`)
      .send({ standardRateBps: 500, legalName: 'Renamed Seller' })
      .expect(200);

    const fetched = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}`)
      .expect(200);
    const preserved = saleEnvelopeSchema.parse(fetched.body).data;
    expect(saleItem(preserved, product.id)).toMatchObject({
      name: 'Iced Tea',
      unitPrice: '118.0000',
      taxRateBps: 1800,
    });
    expect(preserved.invoice?.snapshot.seller.legalName).toBe('Riverside Retail Pvt Ltd');
    expect(preserved.invoice?.snapshot.gstScheme).toBe('INTER_STATE');
    expect(preserved.invoice?.snapshot.items[0]?.name).toBe('Iced Tea');

    const saleRow = await prisma.sale.findUniqueOrThrow({
      where: { id: sale.id },
      select: { id: true },
    });
    await expect(
      prisma.sale.update({
        where: { id: saleRow.id },
        data: { total: '1.0000' },
      }),
    ).rejects.toThrow(/immutable/);
    await expect(
      prisma.saleItem.delete({ where: { id: sale.items[0]?.id ?? '' } }),
    ).rejects.toThrow(/append-only/);
    await expect(
      prisma.invoice.update({
        where: { id: sale.invoice?.id ?? '' },
        data: { status: 'VOIDED' },
      }),
    ).rejects.toThrow(/append-only/);
  });

  it('rejects invalid payments and insufficient stock without side effects', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Snacks');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Granola Bar',
      sku: 'BAR-001',
      categoryId: category.id,
      sellingPrice: '10.0000',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '2');

    const paymentMismatch = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'checkout-bad-payment-01')
      .send(
        checkoutBody(
          store.branchId,
          [{ productId: product.id, quantity: '1' }],
          [{ method: 'CARD', amount: '9' }],
        ),
      )
      .expect(400);
    const paymentError = apiErrorResponseSchema.parse(paymentMismatch.body).error;
    expect(paymentError.code).toBe('VALIDATION_ERROR');
    expect(paymentError.details?.[0]?.code).toBe('PAYMENT_TOTAL_MISMATCH');

    const cashTender = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'checkout-bad-tender-001')
      .send(
        checkoutBody(
          store.branchId,
          [{ productId: product.id, quantity: '1' }],
          [{ method: 'CASH', amount: '10', tenderedAmount: '5' }],
        ),
      )
      .expect(400);
    expect(apiErrorResponseSchema.parse(cashTender.body).error.details?.[0]?.code).toBe(
      'INVALID_CASH_TENDER',
    );

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'checkout-noncash-tender')
      .send(
        checkoutBody(
          store.branchId,
          [{ productId: product.id, quantity: '1' }],
          [{ method: 'UPI', amount: '10', tenderedAmount: '20' }],
        ),
      )
      .expect(400);

    const discount = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'checkout-bad-discount-1')
      .send(
        checkoutBody(
          store.branchId,
          [{ productId: product.id, quantity: '1', discount: '10.0001' }],
          [{ method: 'CARD', amount: '10' }],
        ),
      )
      .expect(400);
    expect(apiErrorResponseSchema.parse(discount.body).error.details?.[0]?.code).toBe(
      'DISCOUNT_EXCEEDS_LINE',
    );

    const overstock = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'checkout-overstock-001')
      .send(
        checkoutBody(
          store.branchId,
          [{ productId: product.id, quantity: '3' }],
          [{ method: 'CARD', amount: '30' }],
        ),
      )
      .expect(409);
    const overstockError = apiErrorResponseSchema.parse(overstock.body).error;
    expect(overstockError.code).toBe('CONFLICT');
    expect(overstockError.details?.[0]).toMatchObject({
      field: 'items[0].quantity',
      code: 'INSUFFICIENT_STOCK',
    });

    expect(await prisma.sale.count({ where: { organizationId: store.organizationId } })).toBe(0);
    const level = await prisma.inventoryLevel.findUniqueOrThrow({
      where: {
        organizationId_branchId_productId: {
          organizationId: store.organizationId,
          branchId: store.branchId,
          productId: product.id,
        },
      },
      select: { quantity: true },
    });
    expect(level.quantity.toFixed(3)).toBe('2.000');
    expect(
      await prisma.stockMovement.count({
        where: { organizationId: store.organizationId, type: 'SALE' },
      }),
    ).toBe(0);
  });

  it('serializes concurrent checkouts so stock is never oversold', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Limited');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Limited Edition',
      sku: 'LTD-001',
      categoryId: category.id,
      sellingPrice: '25.0000',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '1');

    const body = checkoutBody(
      store.branchId,
      [{ productId: product.id, quantity: '1' }],
      [{ method: 'CASH', amount: '29.50' }],
    );
    const responses = await Promise.all([
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales`)
        .set('Idempotency-Key', 'concurrent-checkout-a')
        .send(body),
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales`)
        .set('Idempotency-Key', 'concurrent-checkout-b')
        .send(body),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await prisma.sale.count({ where: { organizationId: store.organizationId } })).toBe(1);
    const level = await prisma.inventoryLevel.findUniqueOrThrow({
      where: {
        organizationId_branchId_productId: {
          organizationId: store.organizationId,
          branchId: store.branchId,
          productId: product.id,
        },
      },
      select: { quantity: true },
    });
    expect(level.quantity.toFixed(3)).toBe('0.000');

    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '1');

    const sameKey = await Promise.all([
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales`)
        .set('Idempotency-Key', 'concurrent-same-key')
        .send(
          checkoutBody(
            store.branchId,
            [{ productId: product.id, quantity: '1' }],
            [{ method: 'CASH', amount: '29.50' }],
          ),
        )
        .then((response) => response),
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales`)
        .set('Idempotency-Key', 'concurrent-same-key')
        .send(
          checkoutBody(
            store.branchId,
            [{ productId: product.id, quantity: '1' }],
            [{ method: 'CASH', amount: '29.50' }],
          ),
        )
        .then((response) => response),
    ]);

    expect(sameKey.every((response) => response.status === 201 || response.status === 200)).toBe(
      true,
    );
    const replaySales = sameKey.map((response) => saleEnvelopeSchema.parse(response.body).data);
    expect(new Set(replaySales.map((sale) => sale.id)).size).toBe(1);
    expect(await prisma.sale.count({ where: { organizationId: store.organizationId } })).toBe(2);
  });

  it('provides fast POS search and exact barcode lookup with branch availability', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Produce');
    const bananas = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      barcode: '7000000000017',
      categoryId: category.id,
      sellingPrice: '0.7900',
      taxCategory: 'ZERO',
      unit: 'KG',
    });
    const bread = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Sourdough Bread',
      sku: 'BRD-001',
      barcode: '7000000000024',
      categoryId: category.id,
      sellingPrice: '3.9900',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, bananas.id, '12.5');
    await addStock(store.owner.agent, store.organizationId, store.branchId, bread.id, '4');

    const search = await store.owner.agent
      .get(
        `/api/v1/orgs/${store.organizationId}/pos/products/search?branchId=${store.branchId}&q=banana`,
      )
      .expect(200);
    const products = posProductsEnvelopeSchema.parse(search.body).data;
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({
      id: bananas.id,
      name: 'Organic Bananas',
      sku: 'BAN-001',
      barcode: '7000000000017',
      category: { id: category.id, name: 'Produce' },
      sellingPrice: '0.7900',
      taxCategory: 'ZERO',
      unit: 'KG',
      availableQuantity: '12.500',
    });

    const barcode = await store.owner.agent
      .get(
        `/api/v1/orgs/${store.organizationId}/pos/products/barcode/7000000000017?branchId=${store.branchId}`,
      )
      .expect(200);
    const scanned: PosProduct = posProductEnvelopeSchema.parse(barcode.body).data;
    expect(scanned.id).toBe(bananas.id);

    await store.owner.agent
      .delete(`/api/v1/orgs/${store.organizationId}/products/${bananas.id}`)
      .expect(204);
    await store.owner.agent
      .get(
        `/api/v1/orgs/${store.organizationId}/pos/products/barcode/7000000000017?branchId=${store.branchId}`,
      )
      .expect(404);
    await store.owner.agent
      .get(
        `/api/v1/orgs/${store.organizationId}/pos/products/search?branchId=${store.branchId}&q=banana`,
      )
      .expect(200)
      .then((response) => {
        expect(posProductsEnvelopeSchema.parse(response.body).data).toEqual([]);
      });
  });

  it('manages customers and enforces cashier and tenant permissions', async () => {
    const store = await createStore();
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    const outsider = await registerUser('outsider@example.test', 'Outsider User');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    const category = await createCategory(store.owner.agent, store.organizationId, 'Bakery');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Croissant',
      sku: 'CRS-001',
      categoryId: category.id,
      sellingPrice: '4.0000',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '3');

    const created = await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/customers`)
      .send({ name: 'Walk-in Customer', phone: '5550101001' })
      .expect(201);
    const customer = customerEnvelopeSchema.parse(created.body).data;
    expect(customer).toMatchObject({ name: 'Walk-in Customer', phone: '5550101001' });

    const listed = await cashier.agent
      .get(`/api/v1/orgs/${store.organizationId}/customers?q=walk`)
      .expect(200);
    expect(customersEnvelopeSchema.parse(listed.body).data).toHaveLength(1);

    const updated = await cashier.agent
      .patch(`/api/v1/orgs/${store.organizationId}/customers/${customer.id}`)
      .send({ email: 'walkin@example.test', address: 'Counter 2' })
      .expect(200);
    expect(customerEnvelopeSchema.parse(updated.body).data).toMatchObject({
      email: 'walkin@example.test',
      address: 'Counter 2',
    });

    await cashier.agent
      .get(`/api/v1/orgs/${store.organizationId}/pos/products/search?branchId=${store.branchId}`)
      .expect(200);
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/tax-settings`).expect(200);
    await cashier.agent
      .patch(`/api/v1/orgs/${store.organizationId}/tax-settings`)
      .send({ standardRateBps: 1200 })
      .expect(403);

    const saleResponse = await checkout(
      cashier.agent,
      store.organizationId,
      'cashier-checkout-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'CARD', amount: '4.72' }],
        { customerId: customer.id },
      ),
    );
    const sale = saleEnvelopeSchema.parse(saleResponse.body).data;
    expect(sale.createdBy).toMatchObject({ id: cashier.id, displayName: 'Casey Cashier' });
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}`).expect(200);
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/sales`).expect(200);

    for (const path of [
      `/api/v1/orgs/${store.organizationId}/customers`,
      `/api/v1/orgs/${store.organizationId}/pos/products/search?branchId=${store.branchId}`,
      `/api/v1/orgs/${store.organizationId}/sales`,
      `/api/v1/orgs/${store.organizationId}/sales/${sale.id}`,
      `/api/v1/orgs/${store.organizationId}/sales/${sale.id}/invoice`,
      `/api/v1/orgs/${store.organizationId}/tax-settings`,
    ]) {
      const response = await outsider.agent.get(path).expect(404);
      expect(apiErrorResponseSchema.parse(response.body).error.code).toBe('NOT_FOUND');
    }

    const otherOwner = await registerUser('other@example.test', 'Other Owner');
    const otherOrganization = await createOrganization(
      otherOwner.agent,
      'Summit Outdoors',
      'summit-outdoors',
    );
    const otherCategory = await createCategory(otherOwner.agent, otherOrganization.id, 'Camping');
    const otherProduct = await createProduct(otherOwner.agent, otherOrganization.id, {
      name: 'Trail Backpack',
      sku: 'PACK-001',
      categoryId: otherCategory.id,
      sellingPrice: '100.0000',
    });
    await addStock(
      otherOwner.agent,
      otherOrganization.id,
      (await getBranch(otherOwner.agent, otherOrganization.id)).id,
      otherProduct.id,
      '2',
    );

    await store.owner.agent.get(`/api/v1/orgs/${otherOrganization.id}/sales`).expect(404);
    await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/invoice`)
      .expect(200);
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'cross-tenant-branch-1')
      .send(
        checkoutBody(
          (await getBranch(otherOwner.agent, otherOrganization.id)).id,
          [{ productId: product.id, quantity: '1' }],
          [{ method: 'CARD', amount: '4.72' }],
        ),
      )
      .expect(404);
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'cross-tenant-product')
      .send(
        checkoutBody(
          store.branchId,
          [{ productId: otherProduct.id, quantity: '1' }],
          [{ method: 'CARD', amount: '118' }],
        ),
      )
      .expect(404);
  });

  it('allocates unique sequential invoice numbers under concurrency', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Bulk');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Bulk Item',
      sku: 'BLK-001',
      categoryId: category.id,
      sellingPrice: '10.0000',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '20');

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        store.owner.agent
          .post(`/api/v1/orgs/${store.organizationId}/sales`)
          .set('Idempotency-Key', `invoice-concurrency-${index}`)
          .send(
            checkoutBody(
              store.branchId,
              [{ productId: product.id, quantity: '1' }],
              [{ method: 'CARD', amount: '11.80' }],
            ),
          ),
      ),
    );

    expect(responses.every((response) => response.status === 201)).toBe(true);
    const invoices = responses.map(
      (response) => saleEnvelopeSchema.parse(response.body).data.invoice,
    );
    expect(
      invoices.map((invoice) => invoice?.sequence).sort((a, b) => (a ?? 0) - (b ?? 0)),
    ).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(invoices.map((invoice) => invoice?.invoiceNumber)).size).toBe(5);
    const setting = await prisma.taxSetting.findUniqueOrThrow({
      where: { organizationId: store.organizationId },
      select: { lastInvoiceNumber: true },
    });
    expect(setting.lastInvoiceNumber).toBe(5);

    const level = await prisma.inventoryLevel.findUniqueOrThrow({
      where: {
        organizationId_branchId_productId: {
          organizationId: store.organizationId,
          branchId: store.branchId,
          productId: product.id,
        },
      },
      select: { quantity: true },
    });
    expect(level.quantity.toFixed(3)).toBe('15.000');
    expect(
      await prisma.stockMovement.count({
        where: { organizationId: store.organizationId, type: 'SALE' },
      }),
    ).toBe(5);
  });
});
