import {
  apiErrorResponseSchema,
  creditNoteEnvelopeSchema,
  gstReturnEnvelopeSchema,
  gstReturnPreviewEnvelopeSchema,
  gstReturnsEnvelopeSchema,
  productEnvelopeSchema,
  saleEnvelopeSchema,
  saleReturnEnvelopeSchema,
  type GstReturnPreview,
  type Sale,
} from '@retailflow/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
  branchName: string;
}

async function createStore(ownerEmail = 'owner@example.test'): Promise<StoreFixture> {
  const owner = await registerUser(ownerEmail, 'Olivia Owner');
  const organization = await createOrganization(
    owner.agent,
    'Riverside Market',
    ownerEmail.split('@')[0] ?? 'riverside',
  );
  const branch = await getBranch(owner.agent, organization.id, 'MAIN');
  return {
    owner,
    organizationId: organization.id,
    branchId: branch.id,
    branchName: branch.name,
  };
}

async function createBranch(
  agent: TestAgent,
  organizationId: string,
  name: string,
  code: string,
): Promise<{ id: string; name: string; code: string }> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/branches`)
    .send({ name, code })
    .expect(201);

  return (response.body as { data: { id: string; name: string; code: string } }).data;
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

async function createCustomer(
  agent: TestAgent,
  organizationId: string,
  input: { name: string; gstin?: string },
): Promise<string> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/customers`)
    .send(input)
    .expect(201);

  return (response.body as { data: { id: string } }).data.id;
}

async function getGstPreview(
  agent: TestAgent,
  organizationId: string,
  period: string,
  branchId?: string,
): Promise<GstReturnPreview> {
  const response = await agent
    .get(`/api/v1/orgs/${organizationId}/gst/summary`)
    .query({ period, ...(branchId ? { branchId } : {}) })
    .expect(200);

  return gstReturnPreviewEnvelopeSchema.parse(response.body).data;
}

function fileReturn(
  agent: TestAgent,
  organizationId: string,
  idempotencyKey: string,
  body: { period: string; branchId?: string },
) {
  return agent
    .post(`/api/v1/orgs/${organizationId}/gst/returns`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body);
}

describe('GST returns', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('computes monthly GST from invoice and credit note snapshots across parties, rates, HSN and branches', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: category.id,
      hsnCode: '090121',
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    const milk = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Whole Milk',
      sku: 'MILK-001',
      categoryId: category.id,
      hsnCode: '040110',
      sellingPrice: '50.0000',
      taxCategory: 'REDUCED',
    });
    const coriander = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Loose Coriander',
      sku: 'COR-001',
      categoryId: category.id,
      sellingPrice: '20.0000',
      taxCategory: 'ZERO',
    });
    const north = await createBranch(
      store.owner.agent,
      store.organizationId,
      'Riverside North',
      'NORTH',
    );

    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '20');
    await addStock(store.owner.agent, store.organizationId, store.branchId, milk.id, '20');
    await addStock(store.owner.agent, store.organizationId, store.branchId, coriander.id, '20');
    await addStock(store.owner.agent, store.organizationId, north.id, coffee.id, '20');

    const b2bCustomerId = await createCustomer(store.owner.agent, store.organizationId, {
      name: 'Priya Sharma',
      gstin: '27AAPFU0939F1ZV',
    });

    let sale1: Sale;
    let sale5: Sale;

    vi.useFakeTimers({ toFake: ['Date'] });

    try {
      vi.setSystemTime(new Date('2026-12-05T04:30:00.000Z'));
      sale1 = await checkout(
        store.owner.agent,
        store.organizationId,
        'gst-sale-0001',
        checkoutBody(
          store.branchId,
          [
            { productId: coffee.id, quantity: '2' },
            { productId: milk.id, quantity: '1' },
          ],
          [{ method: 'UPI', amount: '288.50', reference: 'upi-gst-1' }],
          { customerId: b2bCustomerId },
        ),
      );

      vi.setSystemTime(new Date('2026-12-06T04:30:00.000Z'));
      await checkout(
        store.owner.agent,
        store.organizationId,
        'gst-sale-0002',
        checkoutBody(
          store.branchId,
          [{ productId: coffee.id, quantity: '1' }],
          [{ method: 'CASH', amount: '118' }],
        ),
      );

      vi.setSystemTime(new Date('2026-12-07T04:30:00.000Z'));
      await store.owner.agent
        .patch(`/api/v1/orgs/${store.organizationId}/tax-settings`)
        .send({ gstScheme: 'INTER_STATE' })
        .expect(200);
      await checkout(
        store.owner.agent,
        store.organizationId,
        'gst-sale-0003',
        checkoutBody(
          north.id,
          [{ productId: coffee.id, quantity: '1' }],
          [{ method: 'UPI', amount: '118', reference: 'upi-gst-2' }],
        ),
      );

      vi.setSystemTime(new Date('2026-12-08T04:30:00.000Z'));
      await store.owner.agent
        .patch(`/api/v1/orgs/${store.organizationId}/tax-settings`)
        .send({ gstScheme: 'INTRA_STATE' })
        .expect(200);
      await checkout(
        store.owner.agent,
        store.organizationId,
        'gst-sale-0004',
        checkoutBody(
          store.branchId,
          [{ productId: coriander.id, quantity: '2' }],
          [{ method: 'CASH', amount: '40' }],
        ),
      );

      vi.setSystemTime(new Date('2026-12-09T04:30:00.000Z'));
      sale5 = await checkout(
        store.owner.agent,
        store.organizationId,
        'gst-sale-0005',
        checkoutBody(
          store.branchId,
          [{ productId: coffee.id, quantity: '1' }],
          [{ method: 'CASH', amount: '118' }],
        ),
      );
      await store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales/${sale5.id}/void`)
        .set('Idempotency-Key', 'gst-void-0001')
        .send({ reason: 'PAYMENT_ERROR' })
        .expect(201);

      vi.setSystemTime(new Date('2026-12-10T04:30:00.000Z'));
      const returnResponse = await store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/sales/${sale1.id}/returns`)
        .set('Idempotency-Key', 'gst-return-0001')
        .send({
          reason: 'CHANGED_MIND',
          items: [
            {
              saleItemId: saleItem(sale1, coffee.id).id,
              quantity: '1',
              disposition: 'RESTOCK',
            },
          ],
        })
        .expect(201);
      const saleReturn = saleReturnEnvelopeSchema.parse(returnResponse.body).data;
      expect(saleReturn.creditNote?.creditNoteNumber).toBe('CN-000001');
      const creditNoteResponse = await store.owner.agent
        .get(`/api/v1/orgs/${store.organizationId}/returns/${saleReturn.id}/credit-note`)
        .expect(200);
      const creditNote = creditNoteEnvelopeSchema.parse(creditNoteResponse.body).data;
      expect(creditNote.snapshot.items[0]).toMatchObject({
        sku: 'COF-001',
        hsnCode: '090121',
        netAmount: '100.0000',
        taxAmount: '18.0000',
      });
    } finally {
      vi.useRealTimers();
    }

    expect(saleItem(sale1, coffee.id).hsnCode).toBe('090121');
    expect(sale1.invoice?.snapshot.items.find((item) => item.sku === 'COF-001')?.hsnCode).toBe(
      '090121',
    );

    // Editing the product after the sale must not rewrite historical GST buckets.
    await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/products/${coffee.id}`)
      .send({ hsnCode: '090122' })
      .expect(200);

    const preview = await getGstPreview(store.owner.agent, store.organizationId, '2026-12');
    expect(preview).toMatchObject({
      period: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      branch: null,
      invoiceCount: 4,
      creditNoteCount: 1,
      filedReturn: null,
    });
    expect(preview.totals).toEqual({
      taxableAmount: '390.0000',
      cgst: '19.2500',
      sgst: '19.2500',
      igst: '18.0000',
      taxAmount: '56.5000',
      invoiceValue: '446.5000',
    });
    expect(preview.b2b).toEqual({
      invoiceCount: 1,
      creditNoteCount: 1,
      taxableAmount: '150.0000',
      cgst: '10.2500',
      sgst: '10.2500',
      igst: '0.0000',
      taxAmount: '20.5000',
      invoiceValue: '170.5000',
    });
    expect(preview.b2c).toEqual({
      invoiceCount: 3,
      creditNoteCount: 0,
      taxableAmount: '240.0000',
      cgst: '9.0000',
      sgst: '9.0000',
      igst: '18.0000',
      taxAmount: '36.0000',
      invoiceValue: '276.0000',
    });
    expect(preview.creditNotes).toEqual({
      count: 1,
      taxableAmount: '-100.0000',
      cgst: '-9.0000',
      sgst: '-9.0000',
      igst: '0.0000',
      taxAmount: '-18.0000',
      invoiceValue: '-118.0000',
    });
    expect(preview.rates).toEqual([
      {
        taxRateBps: 0,
        taxableAmount: '40.0000',
        cgst: '0.0000',
        sgst: '0.0000',
        igst: '0.0000',
        taxAmount: '0.0000',
      },
      {
        taxRateBps: 500,
        taxableAmount: '50.0000',
        cgst: '1.2500',
        sgst: '1.2500',
        igst: '0.0000',
        taxAmount: '2.5000',
      },
      {
        taxRateBps: 1800,
        taxableAmount: '300.0000',
        cgst: '18.0000',
        sgst: '18.0000',
        igst: '18.0000',
        taxAmount: '54.0000',
      },
    ]);
    expect(preview.hsn).toEqual([
      {
        hsnCode: '040110',
        quantity: '1.000',
        taxableAmount: '50.0000',
        cgst: '1.2500',
        sgst: '1.2500',
        igst: '0.0000',
        taxAmount: '2.5000',
      },
      {
        hsnCode: '090121',
        quantity: '3.000',
        taxableAmount: '300.0000',
        cgst: '18.0000',
        sgst: '18.0000',
        igst: '18.0000',
        taxAmount: '54.0000',
      },
      {
        hsnCode: null,
        quantity: '2.000',
        taxableAmount: '40.0000',
        cgst: '0.0000',
        sgst: '0.0000',
        igst: '0.0000',
        taxAmount: '0.0000',
      },
    ]);

    const mainPreview = await getGstPreview(
      store.owner.agent,
      store.organizationId,
      '2026-12',
      store.branchId,
    );
    expect(mainPreview.branch).toMatchObject({ id: store.branchId, code: 'MAIN' });
    expect(mainPreview).toMatchObject({
      invoiceCount: 3,
      creditNoteCount: 1,
      totals: {
        taxableAmount: '290.0000',
        cgst: '19.2500',
        sgst: '19.2500',
        igst: '0.0000',
        taxAmount: '38.5000',
        invoiceValue: '328.5000',
      },
      b2b: {
        invoiceCount: 1,
        creditNoteCount: 1,
        taxableAmount: '150.0000',
        taxAmount: '20.5000',
        invoiceValue: '170.5000',
      },
      b2c: {
        invoiceCount: 2,
        creditNoteCount: 0,
        taxableAmount: '140.0000',
        taxAmount: '18.0000',
        invoiceValue: '158.0000',
      },
    });

    const northPreview = await getGstPreview(
      store.owner.agent,
      store.organizationId,
      '2026-12',
      north.id,
    );
    expect(northPreview).toMatchObject({
      branch: { id: north.id, code: 'NORTH' },
      invoiceCount: 1,
      creditNoteCount: 0,
      totals: {
        taxableAmount: '100.0000',
        cgst: '0.0000',
        sgst: '0.0000',
        igst: '18.0000',
        taxAmount: '18.0000',
        invoiceValue: '118.0000',
      },
    });

    const other = await createStore('owner-b@example.test');
    const otherPreview = await getGstPreview(other.owner.agent, other.organizationId, '2026-12');
    expect(otherPreview.invoiceCount).toBe(0);
    expect(otherPreview.totals.invoiceValue).toBe('0.0000');
    expect(otherPreview.rates).toEqual([]);
    expect(otherPreview.hsn).toEqual([]);

    await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/gst/summary`)
      .query({ period: '2026-13' })
      .expect(400);
    await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/gst/summary`)
      .query({ period: '2026-12', branchId: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
  });

  it('files numbered returns idempotently, enforces branch/period uniqueness, permissions and append-only history', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: category.id,
      hsnCode: '090121',
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '10');

    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-05T04:30:00.000Z'));
      await checkout(
        store.owner.agent,
        store.organizationId,
        'gst-file-sale-0001',
        checkoutBody(
          store.branchId,
          [{ productId: coffee.id, quantity: '1' }],
          [{ method: 'CASH', amount: '118' }],
        ),
      );
    } finally {
      vi.useRealTimers();
    }

    const manager = await registerUser('manager@example.test', 'Maya Manager');
    await addMember(store.owner.agent, store.organizationId, manager.email, 'manager');
    const managerAgent = manager.agent;
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');

    await managerAgent
      .get(`/api/v1/orgs/${store.organizationId}/gst/summary`)
      .query({ period: '2026-12' })
      .expect(200);
    await cashier.agent
      .get(`/api/v1/orgs/${store.organizationId}/gst/summary`)
      .query({ period: '2026-12' })
      .expect(403);
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/gst/returns`).expect(403);
    await cashier.agent
      .get(`/api/v1/orgs/${store.organizationId}/gst/exports/summary.csv`)
      .query({ period: '2026-12' })
      .expect(403);
    await fileReturn(cashier.agent, store.organizationId, 'gst-cashier-0001', {
      period: '2026-12',
    }).then((response) => expect(response.status).toBe(403));

    const missingKey = await managerAgent
      .post(`/api/v1/orgs/${store.organizationId}/gst/returns`)
      .send({ period: '2026-12' })
      .expect(400);
    expect(apiErrorResponseSchema.parse(missingKey.body).error.code).toBe('VALIDATION_ERROR');

    const future = await fileReturn(managerAgent, store.organizationId, 'gst-future-0001', {
      period: '2999-12',
    });
    expect(future.status).toBe(400);
    expect(apiErrorResponseSchema.parse(future.body).error.code).toBe('VALIDATION_ERROR');

    const firstResponse = await fileReturn(managerAgent, store.organizationId, 'gst-file-0001', {
      period: '2026-12',
    });
    expect(firstResponse.status).toBe(201);
    const first = gstReturnEnvelopeSchema.parse(firstResponse.body).data;
    expect(firstResponse.headers.location).toBe(
      `/api/v1/orgs/${store.organizationId}/gst/returns/${first.id}`,
    );
    expect(first).toMatchObject({
      returnNumber: 'GST-000001',
      period: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      branch: null,
      invoiceCount: 1,
      creditNoteCount: 0,
      taxableTotal: '100.0000',
      cgstTotal: '9.0000',
      sgstTotal: '9.0000',
      igstTotal: '0.0000',
      taxTotal: '18.0000',
      invoiceValue: '118.0000',
      filedBy: { id: manager.id, displayName: 'Maya Manager' },
    });
    expect(first.snapshot.totals).toEqual({
      taxableAmount: '100.0000',
      cgst: '9.0000',
      sgst: '9.0000',
      igst: '0.0000',
      taxAmount: '18.0000',
      invoiceValue: '118.0000',
    });
    expect(first.snapshot.hsn).toEqual([
      {
        hsnCode: '090121',
        quantity: '1.000',
        taxableAmount: '100.0000',
        cgst: '9.0000',
        sgst: '9.0000',
        igst: '0.0000',
        taxAmount: '18.0000',
      },
    ]);

    const replayResponse = await fileReturn(managerAgent, store.organizationId, 'gst-file-0001', {
      period: '2026-12',
    });
    expect(replayResponse.status).toBe(200);
    expect(replayResponse.headers['idempotent-replay']).toBe('true');
    expect(gstReturnEnvelopeSchema.parse(replayResponse.body).data.id).toBe(first.id);
    expect(await prisma.gstReturn.count({ where: { organizationId: store.organizationId } })).toBe(
      1,
    );

    const keyConflict = await fileReturn(managerAgent, store.organizationId, 'gst-file-0001', {
      period: '2026-11',
    });
    expect(keyConflict.status).toBe(409);
    expect(apiErrorResponseSchema.parse(keyConflict.body).error.code).toBe('CONFLICT');

    const duplicate = await fileReturn(managerAgent, store.organizationId, 'gst-file-0002', {
      period: '2026-12',
    });
    expect(duplicate.status).toBe(409);
    expect(apiErrorResponseSchema.parse(duplicate.body).error.message).toContain('GST-000001');

    const branchResponse = await fileReturn(managerAgent, store.organizationId, 'gst-file-0003', {
      period: '2026-12',
      branchId: store.branchId,
    });
    expect(branchResponse.status).toBe(201);
    const branchReturn = gstReturnEnvelopeSchema.parse(branchResponse.body).data;
    expect(branchReturn).toMatchObject({
      returnNumber: 'GST-000002',
      branch: { id: store.branchId, code: 'MAIN' },
      taxableTotal: '100.0000',
    });

    const previewAfterFiling = await getGstPreview(
      managerAgent,
      store.organizationId,
      '2026-12',
      store.branchId,
    );
    expect(previewAfterFiling.filedReturn).toMatchObject({
      id: branchReturn.id,
      returnNumber: 'GST-000002',
    });

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        organizationId: store.organizationId,
        action: 'gst.return_filed',
        targetId: first.id,
      },
      select: { actorUserId: true, targetId: true, metadata: true },
    });
    expect(audit).toMatchObject({
      actorUserId: manager.id,
      targetId: first.id,
      metadata: {
        returnNumber: 'GST-000001',
        period: '2026-12',
        branchId: null,
        invoiceCount: 1,
        taxableTotal: '100.0000',
        taxTotal: '18.0000',
      },
    });

    await expect(
      prisma.gstReturn.update({
        where: { id: first.id },
        data: { invoiceCount: 2 },
      }),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.gstReturn.delete({ where: { id: first.id } })).rejects.toThrow(
      /append-only/,
    );

    const north = await createBranch(
      store.owner.agent,
      store.organizationId,
      'Riverside North',
      'NORTH',
    );
    const [sameKeyFirst, sameKeySecond] = await Promise.all([
      fileReturn(managerAgent, store.organizationId, 'gst-race-same-0001', {
        period: '2026-12',
        branchId: north.id,
      }),
      fileReturn(managerAgent, store.organizationId, 'gst-race-same-0001', {
        period: '2026-12',
        branchId: north.id,
      }),
    ]);
    expect([sameKeyFirst.status, sameKeySecond.status].sort()).toEqual([200, 201]);
    expect(gstReturnEnvelopeSchema.parse(sameKeyFirst.body).data.id).toBe(
      gstReturnEnvelopeSchema.parse(sameKeySecond.body).data.id,
    );
    expect(gstReturnEnvelopeSchema.parse(sameKeyFirst.body).data.returnNumber).toBe('GST-000003');

    const south = await createBranch(
      store.owner.agent,
      store.organizationId,
      'Riverside South',
      'SOUTH',
    );
    const [raceFirst, raceSecond] = await Promise.all([
      fileReturn(managerAgent, store.organizationId, 'gst-race-a-0001', {
        period: '2026-12',
        branchId: south.id,
      }),
      fileReturn(managerAgent, store.organizationId, 'gst-race-b-0001', {
        period: '2026-12',
        branchId: south.id,
      }),
    ]);
    expect([raceFirst.status, raceSecond.status].sort()).toEqual([201, 409]);
    expect(
      await prisma.gstReturn.count({
        where: { organizationId: store.organizationId, branchId: south.id },
      }),
    ).toBe(1);

    const listed = gstReturnsEnvelopeSchema.parse(
      (await managerAgent.get(`/api/v1/orgs/${store.organizationId}/gst/returns`).expect(200)).body,
    ).data;
    expect(listed.map((entry) => entry.returnNumber).sort()).toEqual([
      'GST-000001',
      'GST-000002',
      'GST-000003',
      'GST-000004',
    ]);
    const branchListed = gstReturnsEnvelopeSchema.parse(
      (
        await managerAgent
          .get(`/api/v1/orgs/${store.organizationId}/gst/returns`)
          .query({ branchId: store.branchId })
          .expect(200)
      ).body,
    ).data;
    expect(branchListed).toHaveLength(1);
    expect(branchListed[0]).toMatchObject({ id: branchReturn.id, returnNumber: 'GST-000002' });

    const fetched = gstReturnEnvelopeSchema.parse(
      (
        await managerAgent
          .get(`/api/v1/orgs/${store.organizationId}/gst/returns/${branchReturn.id}`)
          .expect(200)
      ).body,
    ).data;
    expect(fetched.id).toBe(branchReturn.id);
    expect(fetched.snapshot.totals.taxableAmount).toBe('100.0000');

    const csv = await managerAgent
      .get(`/api/v1/orgs/${store.organizationId}/gst/exports/summary.csv`)
      .query({ period: '2026-12', branchId: store.branchId })
      .expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain('gst-summary-2026-12-main.csv');
    expect(csv.headers['cache-control']).toBe('no-store');
    expect(csv.text.startsWith('\uFEFFSection,Period,Branch')).toBe(true);
    expect(csv.text).toContain(
      'Section,Period,Branch,Category,Rate %,HSN,Quantity,Invoices,Credit notes,Taxable value,CGST,SGST,IGST,Tax total,Invoice value',
    );
    expect(csv.text).toContain(
      `Summary,2026-12,${store.branchName} (MAIN),,,,,1,0,100.0000,9.0000,9.0000,0.0000,18.0000,118.0000`,
    );
    expect(csv.text).toContain(
      `B2C,2026-12,${store.branchName} (MAIN),B2C,,,,1,0,100.0000,9.0000,9.0000,0.0000,18.0000,118.0000`,
    );
    expect(csv.text).toContain(
      `Rate,2026-12,${store.branchName} (MAIN),,18.00,,,,,100.0000,9.0000,9.0000,0.0000,18.0000,118.0000`,
    );
    expect(csv.text).toContain(
      `HSN,2026-12,${store.branchName} (MAIN),,,090121,1.000,,,100.0000,9.0000,9.0000,0.0000,18.0000,118.0000`,
    );

    const other = await createStore('owner-b@example.test');
    await other.owner.agent
      .get(`/api/v1/orgs/${other.organizationId}/gst/returns/${first.id}`)
      .expect(404);
    expect(
      gstReturnsEnvelopeSchema.parse(
        (
          await other.owner.agent
            .get(`/api/v1/orgs/${other.organizationId}/gst/returns`)
            .expect(200)
        ).body,
      ).data,
    ).toHaveLength(0);
    await other.owner.agent
      .get(`/api/v1/orgs/${other.organizationId}/gst/returns`)
      .query({ branchId: store.branchId })
      .expect(404);
    await fileReturn(managerAgent, store.organizationId, 'gst-missing-branch-0001', {
      period: '2026-12',
      branchId: '00000000-0000-4000-8000-000000000000',
    }).then((response) => expect(response.status).toBe(404));
    await managerAgent
      .get(`/api/v1/orgs/${store.organizationId}/gst/exports/summary.csv`)
      .query({ period: '2026-12', branchId: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
  });

  it('splits GST periods at midnight in the organization time zone', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Grocery');
    const rice = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Basmati Rice',
      sku: 'RICE-001',
      categoryId: category.id,
      hsnCode: '100630',
      sellingPrice: '100.0000',
      taxCategory: 'ZERO',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, rice.id, '10');

    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // 18:29:59Z is 23:59:59 IST on 31 January; 18:30:00Z is 00:00 IST on 1 February.
      vi.setSystemTime(new Date('2026-01-31T18:29:59.000Z'));
      await checkout(
        store.owner.agent,
        store.organizationId,
        'gst-boundary-0001',
        checkoutBody(
          store.branchId,
          [{ productId: rice.id, quantity: '1' }],
          [{ method: 'CASH', amount: '100' }],
        ),
      );
      vi.setSystemTime(new Date('2026-01-31T18:30:00.000Z'));
      await checkout(
        store.owner.agent,
        store.organizationId,
        'gst-boundary-0002',
        checkoutBody(
          store.branchId,
          [{ productId: rice.id, quantity: '1' }],
          [{ method: 'CASH', amount: '100' }],
        ),
      );
    } finally {
      vi.useRealTimers();
    }

    const january = await getGstPreview(store.owner.agent, store.organizationId, '2026-01');
    expect(january).toMatchObject({
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      invoiceCount: 1,
      totals: {
        taxableAmount: '100.0000',
        taxAmount: '0.0000',
        invoiceValue: '100.0000',
      },
    });

    const february = await getGstPreview(store.owner.agent, store.organizationId, '2026-02');
    expect(february).toMatchObject({
      periodStart: '2026-02-01',
      periodEnd: '2026-02-28',
      invoiceCount: 1,
      totals: {
        taxableAmount: '100.0000',
        taxAmount: '0.0000',
        invoiceValue: '100.0000',
      },
    });

    const filedResponse = await fileReturn(
      store.owner.agent,
      store.organizationId,
      'gst-boundary-file-0001',
      { period: '2026-01' },
    );
    expect(filedResponse.status).toBe(201);
    const filed = gstReturnEnvelopeSchema.parse(filedResponse.body).data;
    expect(filed).toMatchObject({
      returnNumber: 'GST-000001',
      period: '2026-01',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      invoiceValue: '100.0000',
    });
  });

  it('validates HSN codes on products and preserves nullable codes', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');

    const fourDigit = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Fresh Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
      hsnCode: ' 0803 ',
    });
    expect(fourDigit.hsnCode).toBe('0803');

    const sixDigit = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Packaged Rice',
      sku: 'RICE-001',
      categoryId: category.id,
      hsnCode: '100630',
    });
    expect(sixDigit.hsnCode).toBe('100630');

    const eightDigit = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Spiced Biscuits',
      sku: 'BIS-001',
      categoryId: category.id,
      hsnCode: '19053100',
    });
    expect(eightDigit.hsnCode).toBe('19053100');

    const unclassified = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Loose Produce',
      sku: 'LOOSE-001',
      categoryId: category.id,
    });
    expect(unclassified.hsnCode).toBeNull();

    for (const invalid of ['123', '12345', '1234567', '123456789', 'ABCD', '12.34']) {
      const response = await store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/products`)
        .send({
          name: 'Invalid HSN Product',
          sku: `BAD-${invalid}`,
          categoryId: category.id,
          hsnCode: invalid,
          costPrice: '1.0000',
          sellingPrice: '2.0000',
        })
        .expect(400);
      expect(apiErrorResponseSchema.parse(response.body).error.code).toBe('VALIDATION_ERROR');
    }

    const updatedResponse = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/products/${fourDigit.id}`)
      .send({ hsnCode: '080310' })
      .expect(200);
    expect(productEnvelopeSchema.parse(updatedResponse.body).data.hsnCode).toBe('080310');

    const clearedResponse = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/products/${fourDigit.id}`)
      .send({ hsnCode: null })
      .expect(200);
    expect(productEnvelopeSchema.parse(clearedResponse.body).data.hsnCode).toBeNull();

    await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/products/${fourDigit.id}`)
      .send({ hsnCode: '12345' })
      .expect(400);
    await expect(
      prisma.product.update({
        where: { id: fourDigit.id },
        data: { hsnCode: '12345' },
      }),
    ).rejects.toThrow();
  });
});
