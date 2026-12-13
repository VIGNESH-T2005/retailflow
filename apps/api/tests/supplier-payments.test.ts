import {
  apiErrorResponseSchema,
  payablesEnvelopeSchema,
  purchaseOrderEnvelopeSchema,
  supplierEnvelopeSchema,
  supplierInvoiceEnvelopeSchema,
  supplierPaymentEnvelopeSchema,
  supplierPaymentsEnvelopeSchema,
  type Supplier,
  type SupplierInvoice,
} from '@retailflow/contracts';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayBusinessDate } from '../src/lib/business-time.js';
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

async function createInvoiceFixture(
  store: StoreFixture,
  supplierId: string,
  productId: string,
  options: {
    supplierInvoiceNumber: string;
    invoiceDate: string;
    dueDate?: string;
    quantity?: string;
  },
): Promise<SupplierInvoice> {
  const quantity = options.quantity ?? '10';
  const orderResponse = await store.owner.agent
    .post(`/api/v1/orgs/${store.organizationId}/purchases`)
    .send({
      branchId: store.branchId,
      supplierId,
      items: [{ productId, quantity, unitCost: '10.0000' }],
    })
    .expect(201);
  const draft = purchaseOrderEnvelopeSchema.parse(orderResponse.body).data;

  await store.owner.agent
    .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/order`)
    .expect(200);

  await store.owner.agent
    .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/receipts`)
    .set('Idempotency-Key', `receipt-${randomUUID()}`)
    .send({
      items: [{ purchaseOrderItemId: draft.items[0]?.id, quantity }],
    })
    .expect(201);

  const receivedResponse = await store.owner.agent
    .get(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}`)
    .expect(200);
  const received = purchaseOrderEnvelopeSchema.parse(receivedResponse.body).data;

  const invoiceResponse = await store.owner.agent
    .post(`/api/v1/orgs/${store.organizationId}/purchases/${draft.id}/invoices`)
    .send({
      supplierInvoiceNumber: options.supplierInvoiceNumber,
      invoiceDate: options.invoiceDate,
      ...(options.dueDate ? { dueDate: options.dueDate } : {}),
      items: [{ purchaseOrderItemId: received.items[0]?.id, quantity }],
    })
    .expect(201);

  return supplierInvoiceEnvelopeSchema.parse(invoiceResponse.body).data;
}

function paymentBody(input: {
  supplierId: string;
  invoiceId: string;
  amount: string;
  paymentDate?: string;
  method?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD';
  reference?: string;
  notes?: string;
  paymentDateOverride?: string;
}) {
  return {
    supplierId: input.supplierId,
    paymentDate:
      input.paymentDateOverride ?? input.paymentDate ?? todayBusinessDate('Asia/Kolkata'),
    method: input.method ?? 'BANK_TRANSFER',
    ...(input.reference ? { reference: input.reference } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    allocations: [{ supplierInvoiceId: input.invoiceId, amount: input.amount }],
  };
}

describe('Supplier payments and payables', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('records partial and full payments and derives payable balances', async () => {
    const store = await createStore();
    const supplier = await createSupplier(store.owner.agent, store.organizationId);
    const product = await createProductFixture(store);
    const openInvoice = await createInvoiceFixture(store, supplier.id, product.id, {
      supplierInvoiceNumber: 'SUP-2001',
      invoiceDate: '2026-12-01',
      dueDate: '2099-12-31',
    });
    const overdueInvoice = await createInvoiceFixture(store, supplier.id, product.id, {
      supplierInvoiceNumber: 'SUP-2002',
      invoiceDate: '2026-12-01',
      dueDate: '2026-12-01',
    });

    expect(openInvoice.total).toBe('118.0000');
    expect(overdueInvoice.total).toBe('118.0000');

    const initialPayables = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/payables`)
      .expect(200);
    const initial = payablesEnvelopeSchema.parse(initialPayables.body);
    expect(initial.summary).toMatchObject({
      currency: 'INR',
      outstanding: '236.0000',
      overdue: '118.0000',
      paid: '0.0000',
      invoiceCount: 2,
      overdueCount: 1,
    });
    expect(
      initial.data.find((entry) => entry.supplierInvoiceId === overdueInvoice.id),
    ).toMatchObject({
      status: 'OVERDUE',
      amountPaid: '0.0000',
      balanceDue: '118.0000',
    });
    expect(
      initial.data.find((entry) => entry.supplierInvoiceId === overdueInvoice.id)?.daysOverdue,
    ).toBeGreaterThan(0);
    expect(initial.data.find((entry) => entry.supplierInvoiceId === openInvoice.id)).toMatchObject({
      status: 'OPEN',
      balanceDue: '118.0000',
    });

    const firstBody = paymentBody({
      supplierId: supplier.id,
      invoiceId: openInvoice.id,
      amount: '50.0000',
      reference: 'NEFT-2026-001',
    });
    const firstResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-0001')
      .send(firstBody)
      .expect(201);
    const firstPayment = supplierPaymentEnvelopeSchema.parse(firstResponse.body).data;
    expect(firstPayment).toMatchObject({
      paymentNumber: 'PAY-000001',
      method: 'BANK_TRANSFER',
      reference: 'NEFT-2026-001',
      amount: '50.0000',
      status: 'RECORDED',
      void: null,
    });
    expect(firstPayment.allocations[0]).toMatchObject({
      supplierInvoiceId: openInvoice.id,
      supplierInvoiceNumber: 'SUP-2001',
      amount: '50.0000',
    });

    const replayResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-0001')
      .send(firstBody)
      .expect(200);
    expect(replayResponse.headers['idempotent-replay']).toBe('true');
    expect(supplierPaymentEnvelopeSchema.parse(replayResponse.body).data.id).toBe(firstPayment.id);
    expect(
      await prisma.supplierPayment.count({ where: { organizationId: store.organizationId } }),
    ).toBe(1);

    const changedBody = paymentBody({
      supplierId: supplier.id,
      invoiceId: openInvoice.id,
      amount: '60.0000',
      reference: 'NEFT-2026-001',
    });
    const keyConflict = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-0001')
      .send(changedBody)
      .expect(409);
    expect(apiErrorResponseSchema.parse(keyConflict.body).error.code).toBe('CONFLICT');

    const partialPayables = payablesEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/payables?status=OUTSTANDING`)
          .expect(200)
      ).body,
    );
    expect(
      partialPayables.data.find((entry) => entry.supplierInvoiceId === openInvoice.id),
    ).toMatchObject({
      status: 'PARTIALLY_PAID',
      amountPaid: '50.0000',
      balanceDue: '68.0000',
    });
    expect(partialPayables.summary).toMatchObject({
      outstanding: '186.0000',
      paid: '50.0000',
      invoiceCount: 2,
    });

    const secondResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-0002')
      .send(
        paymentBody({
          supplierId: supplier.id,
          invoiceId: openInvoice.id,
          amount: '68.0000',
          method: 'UPI',
        }),
      )
      .expect(201);
    expect(supplierPaymentEnvelopeSchema.parse(secondResponse.body).data.paymentNumber).toBe(
      'PAY-000002',
    );

    const settledPayables = payablesEnvelopeSchema.parse(
      (await store.owner.agent.get(`/api/v1/orgs/${store.organizationId}/payables`).expect(200))
        .body,
    );
    expect(
      settledPayables.data.find((entry) => entry.supplierInvoiceId === openInvoice.id),
    ).toMatchObject({
      status: 'PAID',
      amountPaid: '118.0000',
      balanceDue: '0.0000',
    });
    expect(settledPayables.summary).toMatchObject({
      outstanding: '118.0000',
      overdue: '118.0000',
      paid: '118.0000',
      invoiceCount: 1,
      overdueCount: 1,
    });
    const paidFiltered = payablesEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/payables?status=PAID`)
          .expect(200)
      ).body,
    );
    expect(paidFiltered.data.map((entry) => entry.supplierInvoiceId)).toEqual([openInvoice.id]);
    expect(paidFiltered.summary).toMatchObject({
      outstanding: '0.0000',
      overdue: '0.0000',
      paid: '118.0000',
      invoiceCount: 0,
      overdueCount: 0,
    });

    const overpayment = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-0003')
      .send(
        paymentBody({
          supplierId: supplier.id,
          invoiceId: openInvoice.id,
          amount: '1.0000',
        }),
      )
      .expect(409);
    expect(apiErrorResponseSchema.parse(overpayment.body).error.details?.[0]?.code).toBe(
      'EXCEEDS_INVOICE_BALANCE',
    );

    const paymentList = supplierPaymentsEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(
            `/api/v1/orgs/${store.organizationId}/supplier-payments?supplierInvoiceId=${openInvoice.id}`,
          )
          .expect(200)
      ).body,
    );
    expect(paymentList.data).toHaveLength(2);
    expect(paymentList.data[0]?.paymentNumber).toBe('PAY-000002');

    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/payables`).expect(403);
    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'cashier-payment-0001')
      .send(
        paymentBody({
          supplierId: supplier.id,
          invoiceId: overdueInvoice.id,
          amount: '1.0000',
        }),
      )
      .expect(403);

    const outsider = await registerUser('outsider@example.test', 'Outsider User');
    await outsider.agent.get(`/api/v1/orgs/${store.organizationId}/payables`).expect(404);

    const auditActions = await prisma.auditLog.findMany({
      where: { organizationId: store.organizationId },
      select: { action: true },
    });
    expect(auditActions.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['supplier_payment.recorded']),
    );
  });

  it('voids a payment, restores the payable balance, and keeps history immutable', async () => {
    const store = await createStore();
    const supplier = await createSupplier(store.owner.agent, store.organizationId);
    const product = await createProductFixture(store);
    const invoice = await createInvoiceFixture(store, supplier.id, product.id, {
      supplierInvoiceNumber: 'SUP-3001',
      invoiceDate: '2026-12-01',
      dueDate: '2099-12-31',
    });

    const paymentResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-void-0001')
      .send(
        paymentBody({
          supplierId: supplier.id,
          invoiceId: invoice.id,
          amount: '50.0000',
        }),
      )
      .expect(201);
    const payment = supplierPaymentEnvelopeSchema.parse(paymentResponse.body).data;

    const voidBody = { reason: 'Cheque bounced at the bank.' };
    const voidResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments/${payment.id}/void`)
      .set('Idempotency-Key', 'supplier-payment-void-0001')
      .send(voidBody)
      .expect(200);
    const voided = supplierPaymentEnvelopeSchema.parse(voidResponse.body).data;
    expect(voided).toMatchObject({
      id: payment.id,
      amount: '50.0000',
      status: 'VOIDED',
      void: { reason: 'Cheque bounced at the bank.' },
    });
    expect(voided.void?.voidedBy.displayName).toBe('Olivia Owner');

    const replayResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments/${payment.id}/void`)
      .set('Idempotency-Key', 'supplier-payment-void-0001')
      .send(voidBody)
      .expect(200);
    expect(replayResponse.headers['idempotent-replay']).toBe('true');
    expect(supplierPaymentEnvelopeSchema.parse(replayResponse.body).data.id).toBe(payment.id);

    const changedVoid = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments/${payment.id}/void`)
      .set('Idempotency-Key', 'supplier-payment-void-0001')
      .send({ reason: 'A different reason.' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(changedVoid.body).error.code).toBe('CONFLICT');

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments/${payment.id}/void`)
      .set('Idempotency-Key', 'supplier-payment-void-0002')
      .send({ reason: 'A second void.' })
      .expect(409);

    const payables = payablesEnvelopeSchema.parse(
      (await store.owner.agent.get(`/api/v1/orgs/${store.organizationId}/payables`).expect(200))
        .body,
    );
    expect(payables.data[0]).toMatchObject({
      supplierInvoiceId: invoice.id,
      amountPaid: '0.0000',
      balanceDue: '118.0000',
      status: 'OPEN',
    });
    expect(payables.summary).toMatchObject({
      outstanding: '118.0000',
      paid: '0.0000',
      invoiceCount: 1,
    });

    const voidedPayments = supplierPaymentsEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/supplier-payments?status=VOIDED`)
          .expect(200)
      ).body,
    );
    expect(voidedPayments.data).toHaveLength(1);
    expect(voidedPayments.data[0]?.status).toBe('VOIDED');

    const allocated = await prisma.supplierPaymentAllocation.findFirstOrThrow({
      where: { supplierPaymentId: payment.id },
    });

    await expect(
      prisma.supplierPayment.update({
        where: { id: payment.id },
        data: { reference: 'tampered' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.supplierPaymentAllocation.update({
        where: { id: allocated.id },
        data: { amount: '1.0000' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.supplierPaymentVoid.updateMany({
        where: { supplierPaymentId: payment.id },
        data: { reason: 'tampered' },
      }),
    ).rejects.toThrow();
    await expect(prisma.supplierPayment.delete({ where: { id: payment.id } })).rejects.toThrow();

    const auditActions = await prisma.auditLog.findMany({
      where: { organizationId: store.organizationId },
      select: { action: true },
    });
    expect(auditActions.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['supplier_payment.recorded', 'supplier_payment.voided']),
    );
  });

  it('rejects invalid allocations and serializes concurrent payments', async () => {
    const store = await createStore();
    const supplier = await createSupplier(store.owner.agent, store.organizationId);
    const otherSupplier = await createSupplier(store.owner.agent, store.organizationId, {
      name: 'Nilgiri Dairy Co-op',
      email: 'orders@nilgiridairy.test',
      gstin: '33AAACN1234D1Z5',
    });
    const product = await createProductFixture(store);
    const invoice = await createInvoiceFixture(store, supplier.id, product.id, {
      supplierInvoiceNumber: 'SUP-4001',
      invoiceDate: '2026-12-01',
      dueDate: '2099-12-31',
    });

    const otherStore = await createStore(
      'summit-outdoors',
      'Summit Outdoors',
      'other@example.test',
    );
    const otherStoreSupplier = await createSupplier(
      otherStore.owner.agent,
      otherStore.organizationId,
      { email: 'orders@summitproduce.test' },
    );
    const otherStoreProduct = await createProductFixture(otherStore);
    const otherStoreInvoice = await createInvoiceFixture(
      otherStore,
      otherStoreSupplier.id,
      otherStoreProduct.id,
      {
        supplierInvoiceNumber: 'SUP-9001',
        invoiceDate: '2026-12-01',
        dueDate: '2099-12-31',
      },
    );

    const wrongSupplier = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-invalid-0001')
      .send(
        paymentBody({
          supplierId: otherSupplier.id,
          invoiceId: invoice.id,
          amount: '10.0000',
        }),
      )
      .expect(404);
    expect(apiErrorResponseSchema.parse(wrongSupplier.body).error.code).toBe('NOT_FOUND');

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-invalid-0002')
      .send(
        paymentBody({
          supplierId: supplier.id,
          invoiceId: otherStoreInvoice.id,
          amount: '10.0000',
        }),
      )
      .expect(404);

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-invalid-0003')
      .send(
        paymentBody({
          supplierId: supplier.id,
          invoiceId: invoice.id,
          amount: '10.0000',
          paymentDateOverride: '2099-12-31',
        }),
      )
      .expect(422);

    const zeroAmount = paymentBody({
      supplierId: supplier.id,
      invoiceId: invoice.id,
      amount: '0.0000',
    });
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-invalid-0004')
      .send(zeroAmount)
      .expect(400);

    const duplicateAllocations = {
      ...paymentBody({
        supplierId: supplier.id,
        invoiceId: invoice.id,
        amount: '10.0000',
      }),
      allocations: [
        { supplierInvoiceId: invoice.id, amount: '10.0000' },
        { supplierInvoiceId: invoice.id, amount: '5.0000' },
      ],
    };
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-invalid-0005')
      .send(duplicateAllocations)
      .expect(400);

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .send({ supplierId: supplier.id })
      .expect(400);

    const first = store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-concurrent-0001')
      .send(
        paymentBody({
          supplierId: supplier.id,
          invoiceId: invoice.id,
          amount: '80.0000',
        }),
      );
    const second = store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/supplier-payments`)
      .set('Idempotency-Key', 'supplier-payment-concurrent-0002')
      .send(
        paymentBody({
          supplierId: supplier.id,
          invoiceId: invoice.id,
          amount: '80.0000',
        }),
      );

    const responses = await Promise.all([first, second]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);

    const payables = payablesEnvelopeSchema.parse(
      (await store.owner.agent.get(`/api/v1/orgs/${store.organizationId}/payables`).expect(200))
        .body,
    );
    expect(payables.data[0]).toMatchObject({
      supplierInvoiceId: invoice.id,
      amountPaid: '80.0000',
      balanceDue: '38.0000',
      status: 'PARTIALLY_PAID',
    });
    expect(
      await prisma.supplierPayment.count({ where: { organizationId: store.organizationId } }),
    ).toBe(1);
  });
});
