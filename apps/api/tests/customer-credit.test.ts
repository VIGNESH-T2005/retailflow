import {
  apiErrorResponseSchema,
  customerCreditEnvelopeSchema,
  customerEnvelopeSchema,
  customersEnvelopeSchema,
  saleEnvelopeSchema,
  saleReturnEnvelopeSchema,
  saleVoidEnvelopeSchema,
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
    .send({ branchId, productId, quantityDelta: quantity, reason: 'RECEIPT' })
    .expect(201);
}

function checkoutBody(
  branchId: string,
  items: Array<{ productId: string; quantity: string; discount?: string }>,
  payments: Array<{
    method: 'CASH' | 'UPI' | 'CARD' | 'STORE_CREDIT';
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
  expectedStatus = 201,
): Promise<Sale> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/sales`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(expectedStatus);

  return saleEnvelopeSchema.parse(response.body).data;
}

function saleItem(sale: Sale, productId: string) {
  const item = sale.items.find((entry) => entry.productId === productId);
  if (!item) {
    throw new Error(`Sale item ${productId} was not found.`);
  }

  return item;
}

function createReturn(
  agent: TestAgent,
  organizationId: string,
  saleId: string,
  idempotencyKey: string,
  body: {
    reason: 'DAMAGED' | 'EXPIRED' | 'WRONG_ITEM' | 'CHANGED_MIND' | 'QUALITY' | 'OTHER';
    refundDestination?: 'ORIGINAL' | 'STORE_CREDIT';
    notes?: string;
    items: Array<{
      saleItemId: string;
      quantity: string;
      disposition: 'RESTOCK' | 'WRITE_OFF';
    }>;
  },
  expectedStatus = 201,
) {
  return agent
    .post(`/api/v1/orgs/${organizationId}/sales/${saleId}/returns`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(expectedStatus);
}

async function getCredit(agent: TestAgent, organizationId: string, customerId: string) {
  const response = await agent
    .get(`/api/v1/orgs/${organizationId}/customers/${customerId}/credit`)
    .expect(200);

  return customerCreditEnvelopeSchema.parse(response.body).data;
}

describe('customer store credit', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('issues credit from a return, redeems it at checkout, and restores it on void', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: category.id,
      costPrice: '40.0000',
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '10');

    const customerResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/customers`)
      .send({
        name: 'Priya Sharma',
        phone: '5550101002',
        email: 'priya@example.test',
      })
      .expect(201);
    const customer = customerEnvelopeSchema.parse(customerResponse.body).data;
    expect(customer.creditBalance).toBe('0.0000');

    const firstSale = await checkout(
      store.owner.agent,
      store.organizationId,
      'credit-sale-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '2' }],
        [{ method: 'CASH', amount: '236', tenderedAmount: '250' }],
        { customerId: customer.id },
      ),
    );
    const firstLine = saleItem(firstSale, product.id);

    const returnResponse = await createReturn(
      store.owner.agent,
      store.organizationId,
      firstSale.id,
      'credit-return-0001',
      {
        reason: 'QUALITY',
        refundDestination: 'STORE_CREDIT',
        notes: 'Issued to customer credit',
        items: [{ saleItemId: firstLine.id, quantity: '1', disposition: 'RESTOCK' }],
      },
    );
    const saleReturn = saleReturnEnvelopeSchema.parse(returnResponse.body).data;
    expect(saleReturn).toMatchObject({
      returnNumber: 'RET-000001',
      status: 'COMPLETED',
      refundDestination: 'STORE_CREDIT',
      total: '118.0000',
      customer: { id: customer.id, name: 'Priya Sharma' },
    });
    expect(saleReturn.refunds).toHaveLength(1);
    expect(saleReturn.refunds[0]).toMatchObject({
      method: 'STORE_CREDIT',
      amount: '118.0000',
      reference: null,
    });

    const issued = await getCredit(store.owner.agent, store.organizationId, customer.id);
    expect(issued).toMatchObject({
      customerId: customer.id,
      customerName: 'Priya Sharma',
      currency: 'INR',
      balance: '118.0000',
    });
    expect(issued.entries).toHaveLength(1);
    expect(issued.entries[0]).toMatchObject({
      type: 'ISSUE',
      amount: '118.0000',
      balanceAfter: '118.0000',
      saleId: firstSale.id,
      saleReturnId: saleReturn.id,
      paymentId: null,
      note: 'Return RET-000001',
      branch: { id: store.branchId, code: 'MAIN' },
      createdBy: { id: store.owner.id },
    });

    const refreshedCustomer = customersEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/customers?q=priya`)
          .expect(200)
      ).body,
    );
    expect(refreshedCustomer.data[0]?.creditBalance).toBe('118.0000');

    const secondSale = await checkout(
      store.owner.agent,
      store.organizationId,
      'credit-sale-0002',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'STORE_CREDIT', amount: '118' }],
        { customerId: customer.id },
      ),
    );
    expect(secondSale.payments).toHaveLength(1);
    expect(secondSale.payments[0]).toMatchObject({
      method: 'STORE_CREDIT',
      amount: '118.0000',
    });

    const redeemed = await getCredit(store.owner.agent, store.organizationId, customer.id);
    expect(redeemed.balance).toBe('0.0000');
    expect(redeemed.entries).toHaveLength(2);
    expect(redeemed.entries[0]).toMatchObject({
      type: 'REDEEM',
      amount: '118.0000',
      balanceAfter: '0.0000',
      saleId: secondSale.id,
      paymentId: secondSale.payments[0]?.id,
      saleReturnId: null,
    });
    expect(redeemed.entries[1]?.type).toBe('ISSUE');

    const insufficient = await createCheckoutValidation(
      store.owner.agent,
      store.organizationId,
      'credit-sale-0003',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'STORE_CREDIT', amount: '118' }],
        { customerId: customer.id },
      ),
    );
    expect(insufficient).toBe('INSUFFICIENT_STORE_CREDIT');

    const voidResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales/${secondSale.id}/void`)
      .set('Idempotency-Key', 'credit-void-0001')
      .send({ reason: 'CUSTOMER_REQUEST' })
      .expect(201);
    const saleVoid = saleVoidEnvelopeSchema.parse(voidResponse.body).data;
    expect(saleVoid).toMatchObject({
      voidNumber: 'VOID-000001',
      saleId: secondSale.id,
      total: '118.0000',
    });
    expect(saleVoid.refunds).toHaveLength(1);
    expect(saleVoid.refunds[0]).toMatchObject({
      method: 'STORE_CREDIT',
      amount: '118.0000',
    });

    const restored = await getCredit(store.owner.agent, store.organizationId, customer.id);
    expect(restored.balance).toBe('118.0000');
    expect(restored.entries).toHaveLength(3);
    expect(restored.entries[0]).toMatchObject({
      type: 'RESTORE',
      amount: '118.0000',
      balanceAfter: '118.0000',
      saleId: secondSale.id,
      paymentId: secondSale.payments[0]?.id,
      note: 'Sale void VOID-000001',
    });

    const ledger = await prisma.customerCreditEntry.findMany({
      where: { organizationId: store.organizationId, customerId: customer.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, type: true },
    });
    expect(ledger.map((entry) => entry.type)).toEqual(['ISSUE', 'REDEEM', 'RESTORE']);

    const ledgerEntry = await prisma.customerCreditEntry.findFirstOrThrow({
      where: { organizationId: store.organizationId, customerId: customer.id },
      select: { id: true },
    });
    await expect(
      prisma.customerCreditEntry.update({
        where: { id: ledgerEntry.id },
        data: { amount: '1.0000' },
      }),
    ).rejects.toThrow(/append-only/i);
    await expect(
      prisma.customerCreditEntry.delete({ where: { id: ledgerEntry.id } }),
    ).rejects.toThrow(/append-only/i);
  });

  it('requires a customer for store credit and rejects credit on walk-in returns', async () => {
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

    const walkInSale = await checkout(
      store.owner.agent,
      store.organizationId,
      'credit-walkin-sale-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'CASH', amount: '100' }],
      ),
    );
    const walkInLine = saleItem(walkInSale, product.id);

    const blockedReturn = await createReturn(
      store.owner.agent,
      store.organizationId,
      walkInSale.id,
      'credit-walkin-return-0001',
      {
        reason: 'CHANGED_MIND',
        refundDestination: 'STORE_CREDIT',
        items: [{ saleItemId: walkInLine.id, quantity: '1', disposition: 'RESTOCK' }],
      },
      409,
    );
    const returnError = apiErrorResponseSchema.parse(blockedReturn.body).error;
    expect(returnError.code).toBe('CONFLICT');
    expect(returnError.message).toContain('customer');

    const customerResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/customers`)
      .send({ name: 'Ananya Krishnan', phone: '5550101003' })
      .expect(201);
    const customer = customerEnvelopeSchema.parse(customerResponse.body).data;

    const missingCustomer = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales`)
      .set('Idempotency-Key', 'credit-missing-customer-0001')
      .send(
        checkoutBody(
          store.branchId,
          [{ productId: product.id, quantity: '1' }],
          [{ method: 'STORE_CREDIT', amount: '100' }],
        ),
      )
      .expect(400);
    const missingCustomerError = apiErrorResponseSchema.parse(missingCustomer.body).error;
    expect(missingCustomerError.code).toBe('VALIDATION_ERROR');
    expect(missingCustomerError.details?.[0]?.message).toContain('Select a customer');

    const zeroBalance = await createCheckoutValidation(
      store.owner.agent,
      store.organizationId,
      'credit-zero-balance-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'STORE_CREDIT', amount: '100' }],
        { customerId: customer.id },
      ),
    );
    expect(zeroBalance).toBe('INSUFFICIENT_STORE_CREDIT');

    expect(
      await prisma.customerCreditEntry.count({
        where: { organizationId: store.organizationId, customerId: customer.id },
      }),
    ).toBe(0);
    expect(
      await prisma.sale.count({
        where: { organizationId: store.organizationId, customerId: customer.id },
      }),
    ).toBe(0);
  });
});

async function createCheckoutValidation(
  agent: TestAgent,
  organizationId: string,
  idempotencyKey: string,
  body: ReturnType<typeof checkoutBody>,
): Promise<string | undefined> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/sales`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(409);
  const error = apiErrorResponseSchema.parse(response.body).error;
  expect(error.code).toBe('CONFLICT');

  return error.details?.[0]?.code;
}
