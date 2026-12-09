import {
  apiErrorResponseSchema,
  creditNoteEnvelopeSchema,
  saleEnvelopeSchema,
  saleReturnEnvelopeSchema,
  saleReturnableEnvelopeSchema,
  saleReturnsEnvelopeSchema,
  type Sale,
  type SaleReturn,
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

function createReturn(
  agent: TestAgent,
  organizationId: string,
  saleId: string,
  idempotencyKey: string,
  body: {
    reason: 'DAMAGED' | 'EXPIRED' | 'WRONG_ITEM' | 'CHANGED_MIND' | 'QUALITY' | 'OTHER';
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

function parseReturn(response: { body: unknown }): SaleReturn {
  return saleReturnEnvelopeSchema.parse(response.body).data;
}

describe('sale returns and refunds', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('returns sold lines with snapshot pricing, restock/write-off, tender refunds, and a credit note', async () => {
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

    const customerResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/customers`)
      .send({
        name: 'Priya Sharma',
        phone: '5550101002',
        email: 'priya@example.test',
        gstin: '27AAPFU0939F1ZV',
        address: '14 Market Street',
      })
      .expect(201);
    const customerId = (customerResponse.body as { data: { id: string } }).data.id;

    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-return-0001',
      checkoutBody(
        store.branchId,
        [
          { productId: coffee.id, quantity: '2', discount: '20' },
          { productId: milk.id, quantity: '1' },
        ],
        [
          { method: 'UPI', amount: '200', reference: 'upi-42' },
          { method: 'CASH', amount: '64.90', tenderedAmount: '100' },
        ],
        { customerId },
      ),
    );

    const returnableResponse = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returnable`)
      .expect(200);
    const returnable = saleReturnableEnvelopeSchema.parse(returnableResponse.body).data;
    expect(returnable.sale).toMatchObject({
      id: sale.id,
      invoiceNumber: 'INV-000001',
      total: '264.9000',
      refundedTotal: '0.0000',
      refundableTotal: '264.9000',
    });
    expect(returnable.items.find((item) => item.productId === coffee.id)).toMatchObject({
      soldQuantity: '2.000',
      returnedQuantity: '0.000',
      returnableQuantity: '2.000',
      refundableAmount: '212.4000',
    });

    const response = await createReturn(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'return-full-0001',
      {
        reason: 'QUALITY',
        notes: '  damaged pack  ',
        items: [
          { saleItemId: saleItem(sale, coffee.id).id, quantity: '1', disposition: 'RESTOCK' },
          { saleItemId: saleItem(sale, milk.id).id, quantity: '1', disposition: 'WRITE_OFF' },
        ],
      },
    );
    const saleReturn = parseReturn(response);
    expect(saleReturn).toMatchObject({
      returnNumber: 'RET-000001',
      status: 'COMPLETED',
      saleId: sale.id,
      invoiceNumber: 'INV-000001',
      currency: 'INR',
      subtotal: '140.0000',
      discountTotal: '10.0000',
      taxTotal: '18.7000',
      total: '158.7000',
      reason: 'QUALITY',
      notes: 'damaged pack',
      customer: { id: customerId, name: 'Priya Sharma' },
      requestedBy: { id: store.owner.id, displayName: 'Olivia Owner' },
      decidedBy: { id: store.owner.id, displayName: 'Olivia Owner' },
      creditNote: { creditNoteNumber: 'CN-000001' },
    });
    expect(saleReturn.items.find((item) => item.productId === coffee.id)).toMatchObject({
      quantity: '1.000',
      grossAmount: '100.0000',
      discountAmount: '10.0000',
      netAmount: '90.0000',
      taxAmount: '16.2000',
      lineTotal: '106.2000',
      disposition: 'RESTOCK',
    });
    expect(saleReturn.items.find((item) => item.productId === milk.id)).toMatchObject({
      quantity: '1.000',
      grossAmount: '50.0000',
      netAmount: '50.0000',
      taxAmount: '2.5000',
      lineTotal: '52.5000',
      disposition: 'WRITE_OFF',
    });
    expect(saleReturn.refunds).toHaveLength(1);
    expect(saleReturn.refunds[0]).toMatchObject({
      method: 'UPI',
      amount: '158.7000',
      reference: 'upi-42',
    });
    expect(response.headers['idempotent-replay']).toBeUndefined();

    const creditNoteResponse = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/returns/${saleReturn.id}/credit-note`)
      .expect(200);
    const creditNote = creditNoteEnvelopeSchema.parse(creditNoteResponse.body).data;
    expect(creditNote).toMatchObject({
      saleId: sale.id,
      saleReturnId: saleReturn.id,
      creditNoteNumber: 'CN-000001',
      sequence: 1,
      status: 'ISSUED',
      currency: 'INR',
      snapshot: {
        invoiceNumber: 'INV-000001',
        returnNumber: 'RET-000001',
        reason: 'QUALITY',
        total: '158.7000',
        subtotal: '140.0000',
        taxTotal: '18.7000',
        customer: { name: 'Priya Sharma', gstin: '27AAPFU0939F1ZV' },
        refunds: [{ method: 'UPI', amount: '158.7000', reference: 'upi-42' }],
      },
    });
    expect(creditNote.snapshot.items).toHaveLength(2);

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

    const movements = await prisma.stockMovement.findMany({
      where: { organizationId: store.organizationId, saleReturnId: saleReturn.id },
      select: {
        type: true,
        reason: true,
        productId: true,
        quantityDelta: true,
        quantityAfter: true,
      },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      type: 'RETURN',
      reason: 'CUSTOMER_RETURN',
      productId: coffee.id,
    });
    expect(movements[0]?.quantityDelta.toFixed(3)).toBe('1.000');
    expect(movements[0]?.quantityAfter.toFixed(3)).toBe('9.000');

    const after = saleReturnableEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returnable`)
          .expect(200)
      ).body,
    ).data;
    expect(after.sale).toMatchObject({
      refundedTotal: '158.7000',
      refundableTotal: '106.2000',
    });
    expect(after.items.find((item) => item.productId === coffee.id)).toMatchObject({
      returnedQuantity: '1.000',
      returnableQuantity: '1.000',
      refundableAmount: '106.2000',
    });
    expect(after.returns).toHaveLength(1);

    const listed = saleReturnsEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/returns?status=COMPLETED`)
          .expect(200)
      ).body,
    );
    expect(listed.data).toHaveLength(1);
    expect(listed.data[0]?.id).toBe(saleReturn.id);
    expect(listed.meta).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: store.organizationId, action: 'sale.return_completed' },
      select: { targetId: true, metadata: true },
    });
    expect(audit.targetId).toBe(saleReturn.id);
    expect(audit.metadata).toMatchObject({
      returnNumber: 'RET-000001',
      saleId: sale.id,
      invoiceNumber: 'INV-000001',
      total: '158.7000',
      restockCount: 1,
      writeOffCount: 1,
      refundMethods: ['UPI'],
    });
  });

  it('reconciles sequential partial returns, rejects over-returns, and replays idempotent requests', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Beverages');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Iced Tea',
      sku: 'TEA-001',
      categoryId: category.id,
      costPrice: '30.0000',
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '10');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-partial-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '3' }],
        [{ method: 'CASH', amount: '354', tenderedAmount: '400' }],
      ),
    );
    const line = saleItem(sale, product.id);
    const body = {
      reason: 'CHANGED_MIND' as const,
      items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' as const }],
    };

    const first = await createReturn(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'return-partial-0001',
      body,
    );
    const firstReturn = parseReturn(first);
    expect(firstReturn).toMatchObject({
      returnNumber: 'RET-000001',
      status: 'COMPLETED',
      subtotal: '100.0000',
      taxTotal: '18.0000',
      total: '118.0000',
    });
    expect(firstReturn.refunds).toHaveLength(1);
    expect(firstReturn.refunds[0]).toMatchObject({ method: 'CASH', amount: '118.0000' });

    const replay = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returns`)
      .set('Idempotency-Key', 'return-partial-0001')
      .send(body)
      .expect(200);
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(parseReturn(replay).id).toBe(firstReturn.id);

    const conflictingReplay = await createReturn(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'return-partial-0001',
      {
        ...body,
        items: [{ saleItemId: line.id, quantity: '2', disposition: 'RESTOCK' }],
      },
      409,
    );
    expect(apiErrorResponseSchema.parse(conflictingReplay.body).error.code).toBe('CONFLICT');

    const second = parseReturn(
      await createReturn(store.owner.agent, store.organizationId, sale.id, 'return-partial-0002', {
        ...body,
        items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
      }),
    );
    expect(second).toMatchObject({
      returnNumber: 'RET-000002',
      total: '118.0000',
      creditNote: { creditNoteNumber: 'CN-000002' },
    });

    const final = parseReturn(
      await createReturn(store.owner.agent, store.organizationId, sale.id, 'return-partial-0003', {
        ...body,
        items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
      }),
    );
    expect(final).toMatchObject({
      returnNumber: 'RET-000003',
      total: '118.0000',
      creditNote: { creditNoteNumber: 'CN-000003' },
    });

    const overReturn = await createReturn(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'return-partial-0004',
      body,
      409,
    );
    const error = apiErrorResponseSchema.parse(overReturn.body).error;
    expect(error.code).toBe('CONFLICT');
    expect(error.details?.[0]?.code).toBe('EXCEEDS_RETURNABLE_QUANTITY');

    expect(await prisma.saleReturn.count({ where: { saleId: sale.id } })).toBe(3);
    expect(await prisma.creditNote.count({ where: { saleId: sale.id } })).toBe(3);
    expect(await prisma.refund.count({ where: { saleId: sale.id } })).toBe(3);
    const refunded = await prisma.refund.aggregate({
      where: { saleId: sale.id },
      _sum: { amount: true },
    });
    expect(refunded._sum.amount?.toFixed(4)).toBe('354.0000');

    const returnable = saleReturnableEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returnable`)
          .expect(200)
      ).body,
    ).data;
    expect(returnable.items[0]).toMatchObject({
      returnedQuantity: '3.000',
      pendingQuantity: '0.000',
      returnableQuantity: '0.000',
      refundableAmount: '0.0000',
    });
    expect(returnable.sale).toMatchObject({
      refundedTotal: '354.0000',
      refundableTotal: '0.0000',
    });
  });

  it('refunds split tenders in payment order and never exceeds a tender balance', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Bulk');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Rice Bag',
      sku: 'RICE-BAG-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'ZERO',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '10');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-split-refund-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '4' }],
        [
          { method: 'UPI', amount: '150', reference: 'upi-split-01' },
          { method: 'CASH', amount: '250', tenderedAmount: '250' },
        ],
      ),
    );
    const line = saleItem(sale, product.id);

    const first = parseReturn(
      await createReturn(store.owner.agent, store.organizationId, sale.id, 'return-split-0001', {
        reason: 'CHANGED_MIND',
        items: [{ saleItemId: line.id, quantity: '2', disposition: 'RESTOCK' }],
      }),
    );
    expect(first.total).toBe('200.0000');
    expect(
      first.refunds.map((refund) => [refund.method, refund.amount, refund.reference]).sort(),
    ).toEqual([
      ['CASH', '50.0000', null],
      ['UPI', '150.0000', 'upi-split-01'],
    ]);

    const second = parseReturn(
      await createReturn(store.owner.agent, store.organizationId, sale.id, 'return-split-0002', {
        reason: 'CHANGED_MIND',
        items: [{ saleItemId: line.id, quantity: '2', disposition: 'RESTOCK' }],
      }),
    );
    expect(second.total).toBe('200.0000');
    expect(second.refunds).toHaveLength(1);
    expect(second.refunds[0]).toMatchObject({
      method: 'CASH',
      amount: '200.0000',
      reference: null,
    });

    const payments = await prisma.payment.findMany({
      where: { saleId: sale.id },
      orderBy: { sequence: 'asc' },
      select: {
        sequence: true,
        method: true,
        amount: true,
        refunds: { select: { amount: true } },
      },
    });
    expect(
      payments.map((payment) => [
        payment.sequence,
        payment.method,
        payment.refunds.reduce((total, refund) => total + Number(refund.amount), 0),
      ]),
    ).toEqual([
      [1, 'UPI', 150],
      [2, 'CASH', 250],
    ]);
  });

  it('holds cashier returns for manager approval, then supports approval replay and rejection', async () => {
    const store = await createStore();
    const manager = await registerUser('manager@example.test', 'Mia Manager');
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, manager.email, 'manager');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');

    const category = await createCategory(store.owner.agent, store.organizationId, 'Snacks');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Masala Chips',
      sku: 'CHIP-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '10');

    const sale = await checkout(
      cashier.agent,
      store.organizationId,
      'checkout-approval-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '2' }],
        [{ method: 'CASH', amount: '236', tenderedAmount: '250' }],
      ),
    );
    const line = saleItem(sale, product.id);

    const pending = parseReturn(
      await createReturn(cashier.agent, store.organizationId, sale.id, 'return-pending-0001', {
        reason: 'DAMAGED',
        items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
      }),
    );
    expect(pending).toMatchObject({
      status: 'PENDING_APPROVAL',
      total: '118.0000',
      refunds: [],
      creditNote: null,
      decidedBy: null,
      completedAt: null,
    });
    expect(await prisma.refund.count({ where: { saleId: sale.id } })).toBe(0);
    expect(await prisma.creditNote.count({ where: { saleId: sale.id } })).toBe(0);
    expect(await prisma.stockMovement.count({ where: { saleReturnId: pending.id } })).toBe(0);

    const blocked = await createReturn(
      store.owner.agent,
      store.organizationId,
      sale.id,
      'return-pending-0002',
      {
        reason: 'QUALITY',
        items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
      },
      409,
    );
    expect(apiErrorResponseSchema.parse(blocked.body).error.message).toContain('awaiting approval');

    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/returns/${pending.id}/approve`)
      .set('Idempotency-Key', 'approve-pending-0001')
      .expect(403);

    const approvedResponse = await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/returns/${pending.id}/approve`)
      .set('Idempotency-Key', 'approve-pending-0001')
      .expect(201);
    const approved = parseReturn(approvedResponse);
    expect(approved).toMatchObject({
      id: pending.id,
      status: 'COMPLETED',
      total: '118.0000',
      decidedBy: { id: manager.id, displayName: 'Mia Manager' },
      creditNote: { creditNoteNumber: 'CN-000001' },
    });
    expect(approved.refunds).toHaveLength(1);
    expect(approved.refunds[0]).toMatchObject({ method: 'CASH', amount: '118.0000' });

    const approvedReplay = await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/returns/${pending.id}/approve`)
      .set('Idempotency-Key', 'approve-pending-0001')
      .expect(200);
    expect(approvedReplay.headers['idempotent-replay']).toBe('true');
    expect(parseReturn(approvedReplay).id).toBe(pending.id);

    await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/returns/${pending.id}/approve`)
      .set('Idempotency-Key', 'approve-pending-0002')
      .expect(409);

    const second = parseReturn(
      await createReturn(cashier.agent, store.organizationId, sale.id, 'return-pending-0003', {
        reason: 'WRONG_ITEM',
        items: [{ saleItemId: line.id, quantity: '1', disposition: 'WRITE_OFF' }],
      }),
    );
    expect(second.status).toBe('PENDING_APPROVAL');

    const rejectedResponse = await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/returns/${second.id}/reject`)
      .set('Idempotency-Key', 'reject-pending-0001')
      .send({ reason: 'Item was already used and cannot be resold.' })
      .expect(201);
    const rejected = parseReturn(rejectedResponse);
    expect(rejected).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Item was already used and cannot be resold.',
      decidedBy: { id: manager.id },
      refunds: [],
      creditNote: null,
    });
    expect(rejected.completedAt).toBeNull();
    expect(rejected.rejectedAt).not.toBeNull();
    expect(await prisma.refund.count({ where: { saleId: sale.id } })).toBe(1);
    expect(await prisma.creditNote.count({ where: { saleId: sale.id } })).toBe(1);
    expect(await prisma.stockMovement.count({ where: { saleReturnId: second.id } })).toBe(0);

    const afterRejection = saleReturnableEnvelopeSchema.parse(
      (
        await cashier.agent
          .get(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returnable`)
          .expect(200)
      ).body,
    ).data;
    expect(afterRejection.items[0]).toMatchObject({
      returnedQuantity: '1.000',
      returnableQuantity: '1.000',
    });
    expect(afterRejection.returns).toHaveLength(2);

    const reopened = parseReturn(
      await createReturn(cashier.agent, store.organizationId, sale.id, 'return-pending-0004', {
        reason: 'OTHER',
        items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
      }),
    );
    expect(reopened.status).toBe('PENDING_APPROVAL');

    const auditActions = await prisma.auditLog.findMany({
      where: { organizationId: store.organizationId, targetType: 'sale_return' },
      select: { action: true, targetId: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(auditActions.map((entry) => entry.action)).toEqual([
      'sale.return_requested',
      'sale.return_completed',
      'sale.return_requested',
      'sale.return_rejected',
      'sale.return_requested',
    ]);
  });

  it('isolates returns by tenant', async () => {
    const store = await createStore('owner-a@example.test');
    const other = await createStore('owner-b@example.test');
    const category = await createCategory(store.owner.agent, store.organizationId, 'Grocery');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Basmati Rice',
      sku: 'RICE-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'ZERO',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '10');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-tenant-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '1' }],
        [{ method: 'CASH', amount: '100' }],
      ),
    );
    const line = saleItem(sale, product.id);
    const saleReturn = parseReturn(
      await createReturn(store.owner.agent, store.organizationId, sale.id, 'return-tenant-0001', {
        reason: 'CHANGED_MIND',
        items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
      }),
    );

    await other.owner.agent
      .get(`/api/v1/orgs/${other.organizationId}/sales/${sale.id}/returnable`)
      .expect(404);
    await createReturn(
      other.owner.agent,
      other.organizationId,
      sale.id,
      'return-tenant-0002',
      {
        reason: 'OTHER',
        items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' }],
      },
      404,
    );
    await other.owner.agent
      .get(`/api/v1/orgs/${other.organizationId}/returns/${saleReturn.id}`)
      .expect(404);
    await other.owner.agent
      .get(`/api/v1/orgs/${other.organizationId}/returns/${saleReturn.id}/credit-note`)
      .expect(404);
    await other.owner.agent
      .post(`/api/v1/orgs/${other.organizationId}/returns/${saleReturn.id}/approve`)
      .set('Idempotency-Key', 'approve-tenant-0001')
      .expect(404);

    const listed = saleReturnsEnvelopeSchema.parse(
      (await other.owner.agent.get(`/api/v1/orgs/${other.organizationId}/returns`).expect(200))
        .body,
    );
    expect(listed.data).toEqual([]);
  });

  it('keeps decided returns, refunds, credit notes, and their lines immutable', async () => {
    const store = await createStore();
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
      'checkout-immutable-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '2' }],
        [{ method: 'UPI', amount: '236', reference: 'upi-77' }],
      ),
    );
    const line = saleItem(sale, product.id);
    const saleReturn = parseReturn(
      await createReturn(
        store.owner.agent,
        store.organizationId,
        sale.id,
        'return-immutable-0001',
        {
          reason: 'EXPIRED',
          items: [{ saleItemId: line.id, quantity: '1', disposition: 'WRITE_OFF' }],
        },
      ),
    );
    const refund = await prisma.refund.findFirstOrThrow({ where: { saleReturnId: saleReturn.id } });
    const creditNote = await prisma.creditNote.findFirstOrThrow({
      where: { saleReturnId: saleReturn.id },
    });
    const returnItem = await prisma.saleReturnItem.findFirstOrThrow({
      where: { saleReturnId: saleReturn.id },
    });

    await expect(
      prisma.saleReturn.update({
        where: { id: saleReturn.id },
        data: { total: '1.0000' },
      }),
    ).rejects.toThrow(/immutable/i);
    await expect(
      prisma.saleReturn.update({
        where: { id: saleReturn.id },
        data: { status: 'PENDING_APPROVAL' },
      }),
    ).rejects.toThrow(/final/i);
    await expect(prisma.saleReturn.delete({ where: { id: saleReturn.id } })).rejects.toThrow(
      /append-only/i,
    );
    await expect(
      prisma.refund.update({ where: { id: refund.id }, data: { amount: '1.0000' } }),
    ).rejects.toThrow(/append-only/i);
    await expect(prisma.refund.delete({ where: { id: refund.id } })).rejects.toThrow(
      /append-only/i,
    );
    await expect(
      prisma.creditNote.update({
        where: { id: creditNote.id },
        data: { creditNoteNumber: 'CN-999999' },
      }),
    ).rejects.toThrow(/append-only/i);
    await expect(
      prisma.saleReturnItem.update({
        where: { id: returnItem.id },
        data: { quantity: '2.000' },
      }),
    ).rejects.toThrow(/append-only/i);
  });

  it('serializes concurrent returns so the remaining quantity is refunded only once', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Bakery');
    const product = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Mango Cake',
      sku: 'CAKE-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, product.id, '10');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'checkout-concurrent-0001',
      checkoutBody(
        store.branchId,
        [{ productId: product.id, quantity: '2' }],
        [{ method: 'CASH', amount: '236' }],
      ),
    );
    const line = saleItem(sale, product.id);
    const duplicateBody = {
      reason: 'CHANGED_MIND' as const,
      items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' as const }],
    };
    const [first, second] = await Promise.all([
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returns`)
        .set('Idempotency-Key', 'return-concurrent-same')
        .send(duplicateBody),
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returns`)
        .set('Idempotency-Key', 'return-concurrent-same')
        .send(duplicateBody),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(parseReturn(first).id).toBe(parseReturn(second).id);
    expect(await prisma.saleReturn.count({ where: { saleId: sale.id } })).toBe(1);

    const remainingBody = {
      reason: 'DAMAGED' as const,
      items: [{ saleItemId: line.id, quantity: '1', disposition: 'RESTOCK' as const }],
    };
    const [left, right] = await Promise.all([
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returns`)
        .set('Idempotency-Key', 'return-concurrent-0001')
        .send(remainingBody),
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales/${sale.id}/returns`)
        .set('Idempotency-Key', 'return-concurrent-0002')
        .send(remainingBody),
    ]);
    expect([left.status, right.status].sort()).toEqual([201, 409]);
    expect(await prisma.saleReturn.count({ where: { saleId: sale.id } })).toBe(2);
    expect(await prisma.creditNote.count({ where: { saleId: sale.id } })).toBe(2);
  });
});
