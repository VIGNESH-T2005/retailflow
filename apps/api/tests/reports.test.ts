import {
  apiErrorResponseSchema,
  dayCloseEnvelopeSchema,
  dayClosesEnvelopeSchema,
  dayReportEnvelopeSchema,
  saleEnvelopeSchema,
  type DayClose,
  type DayReport,
  type Sale,
} from '@retailflow/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addBusinessDays, businessDateKey } from '../src/lib/business-time.js';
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
) {
  return {
    branchId,
    items: items.map((item) => ({ discount: '0', ...item })),
    payments,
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

function businessDateOf(sale: Sale): string {
  return businessDateKey(new Date(sale.completedAt), 'Asia/Kolkata');
}

async function getDayReport(
  agent: TestAgent,
  organizationId: string,
  date: string,
  branchId?: string,
): Promise<DayReport> {
  const response = await agent
    .get(`/api/v1/orgs/${organizationId}/reports/day`)
    .query({ date, ...(branchId ? { branchId } : {}) })
    .expect(200);

  return dayReportEnvelopeSchema.parse(response.body).data;
}

function closeDay(
  agent: TestAgent,
  organizationId: string,
  idempotencyKey: string,
  body: { branchId: string; businessDate: string; countedCash: string; notes?: string },
  expectedStatus = 201,
) {
  return agent
    .post(`/api/v1/orgs/${organizationId}/reports/day-closes`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(expectedStatus);
}

function parseClose(response: { body: unknown }): DayClose {
  return dayCloseEnvelopeSchema.parse(response.body).data;
}

describe('day reports', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('reconciles sales, returns, voids, exchanges, GST and tenders for a business day', async () => {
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
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '20');
    await addStock(store.owner.agent, store.organizationId, store.branchId, milk.id, '20');

    const firstSale = await checkout(
      store.owner.agent,
      store.organizationId,
      'report-sale-0001',
      checkoutBody(
        store.branchId,
        [{ productId: coffee.id, quantity: '2' }],
        [{ method: 'UPI', amount: '236', reference: 'upi-report-1' }],
      ),
    );
    const secondSale = await checkout(
      store.owner.agent,
      store.organizationId,
      'report-sale-0002',
      checkoutBody(
        store.branchId,
        [{ productId: milk.id, quantity: '1' }],
        [{ method: 'CASH', amount: '52.50', tenderedAmount: '60' }],
      ),
    );
    await checkout(
      store.owner.agent,
      store.organizationId,
      'report-sale-0003',
      checkoutBody(
        store.branchId,
        [{ productId: coffee.id, quantity: '1' }],
        [{ method: 'CASH', amount: '118' }],
      ),
    );

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales/${firstSale.id}/returns`)
      .set('Idempotency-Key', 'report-return-0001')
      .send({
        reason: 'CHANGED_MIND',
        items: [
          {
            saleItemId: saleItem(firstSale, coffee.id).id,
            quantity: '1',
            disposition: 'RESTOCK',
          },
        ],
      })
      .expect(201);

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales/${firstSale.id}/exchanges`)
      .set('Idempotency-Key', 'report-exchange-0001')
      .send({
        reason: 'CHANGED_MIND',
        returnItems: [
          {
            saleItemId: saleItem(firstSale, coffee.id).id,
            quantity: '1',
            disposition: 'RESTOCK',
          },
        ],
        items: [{ productId: milk.id, quantity: '1', discount: '0' }],
        payments: [{ method: 'UPI', amount: '52.50', reference: 'upi-report-2' }],
      })
      .expect(201);

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/sales/${secondSale.id}/void`)
      .set('Idempotency-Key', 'report-void-0001')
      .send({ reason: 'PAYMENT_ERROR' })
      .expect(201);

    const businessDate = businessDateOf(firstSale);
    const report = await getDayReport(store.owner.agent, store.organizationId, businessDate);

    expect(report).toMatchObject({
      businessDate,
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      branch: null,
      sales: {
        billCount: 4,
        itemCount: '5.000',
        grossAmount: '400.0000',
        discountTotal: '0.0000',
        netAmount: '400.0000',
        taxTotal: '59.0000',
        total: '459.0000',
      },
      returns: {
        count: 2,
        total: '236.0000',
        taxTotal: '36.0000',
        refundTotal: '236.0000',
      },
      voids: {
        count: 1,
        total: '52.5000',
        taxTotal: '2.5000',
        refundTotal: '52.5000',
      },
      exchanges: {
        count: 1,
        returnTotal: '118.0000',
        replacementTotal: '52.5000',
        customerPaymentTotal: '0.0000',
        storeRefundTotal: '65.5000',
      },
      netSales: '170.5000',
      pendingReturnCount: 0,
    });

    expect(report.tenders).toEqual([
      { method: 'CASH', captured: '170.5000', refunded: '52.5000', net: '118.0000' },
      { method: 'UPI', captured: '288.5000', refunded: '236.0000', net: '52.5000' },
      { method: 'CARD', captured: '0.0000', refunded: '0.0000', net: '0.0000' },
      {
        method: 'STORE_CREDIT',
        captured: '0.0000',
        refunded: '0.0000',
        net: '0.0000',
      },
    ]);

    expect(report.taxes).toEqual([
      {
        taxRateBps: 500,
        scheme: 'INTRA_STATE',
        taxableAmount: '50.0000',
        taxAmount: '2.5000',
        cgst: '1.2500',
        sgst: '1.2500',
        igst: '0.0000',
      },
      {
        taxRateBps: 1800,
        scheme: 'INTRA_STATE',
        taxableAmount: '100.0000',
        taxAmount: '18.0000',
        cgst: '9.0000',
        sgst: '9.0000',
        igst: '0.0000',
      },
    ]);

    const branchReport = await getDayReport(
      store.owner.agent,
      store.organizationId,
      businessDate,
      store.branchId,
    );
    expect(branchReport.branch).toMatchObject({ id: store.branchId, code: 'MAIN' });
    expect(branchReport.sales.billCount).toBe(4);

    const salesCsv = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/reports/exports/sales.csv`)
      .query({ from: businessDate, to: businessDate })
      .expect(200);
    expect(salesCsv.headers['content-type']).toContain('text/csv');
    expect(salesCsv.headers['content-disposition']).toContain('sales-');
    expect(salesCsv.headers['cache-control']).toBe('no-store');
    expect(salesCsv.text).toContain(
      'Invoice,Completed at,Branch,Cashier,Customer,Sale status,SKU,Product',
    );
    expect(salesCsv.text).toContain('INV-000001');
    expect(salesCsv.text).toContain('Arabica Coffee');
    expect(salesCsv.text).toContain('VOIDED');

    const gstCsv = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/reports/exports/gst.csv`)
      .query({ from: businessDate, to: businessDate })
      .expect(200);
    expect(gstCsv.headers['content-type']).toContain('text/csv');
    expect(gstCsv.text).toContain(
      'Branch,GST rate %,Scheme,Taxable value,CGST,SGST,IGST,Tax total',
    );
    expect(gstCsv.text).toContain('5.00,CGST+SGST,50.0000,1.2500,1.2500,0.0000,2.5000');
    expect(gstCsv.text).toContain('18.00,CGST+SGST,100.0000,9.0000,9.0000,0.0000,18.0000');
    expect(gstCsv.text).toContain('TOTAL,,,150.0000,10.2500,10.2500,0.0000,20.5000');

    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    await cashier.agent
      .get(`/api/v1/orgs/${store.organizationId}/reports/day`)
      .query({ date: businessDate })
      .expect(403);
    await cashier.agent
      .get(`/api/v1/orgs/${store.organizationId}/reports/exports/sales.csv`)
      .query({ from: businessDate, to: businessDate })
      .expect(403);

    const other = await createStore('owner-b@example.test');
    const otherReport = await getDayReport(other.owner.agent, other.organizationId, businessDate);
    expect(otherReport.sales.billCount).toBe(0);
    expect(otherReport.sales.total).toBe('0.0000');
    expect(otherReport.tenders.every((tender) => tender.net === '0.0000')).toBe(true);

    await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/reports/day`)
      .query({ date: '2026-02-30' })
      .expect(400);
    await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/reports/day`)
      .query({ date: businessDate, branchId: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
  });

  it('keeps each GST scheme from the invoice snapshot and groups by rate', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '10');

    const intraSale = await checkout(
      store.owner.agent,
      store.organizationId,
      'report-gst-intra-0001',
      checkoutBody(
        store.branchId,
        [{ productId: coffee.id, quantity: '1' }],
        [{ method: 'UPI', amount: '118' }],
      ),
    );

    await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/tax-settings`)
      .send({ gstScheme: 'INTER_STATE' })
      .expect(200);

    await checkout(
      store.owner.agent,
      store.organizationId,
      'report-gst-inter-0001',
      checkoutBody(
        store.branchId,
        [{ productId: coffee.id, quantity: '1' }],
        [{ method: 'UPI', amount: '118' }],
      ),
    );

    const businessDate = businessDateOf(intraSale);
    const report = await getDayReport(store.owner.agent, store.organizationId, businessDate);
    expect(report.taxes).toHaveLength(2);

    const intra = report.taxes.find((row) => row.scheme === 'INTRA_STATE');
    const inter = report.taxes.find((row) => row.scheme === 'INTER_STATE');
    expect(intra).toEqual({
      taxRateBps: 1800,
      scheme: 'INTRA_STATE',
      taxableAmount: '100.0000',
      taxAmount: '18.0000',
      cgst: '9.0000',
      sgst: '9.0000',
      igst: '0.0000',
    });
    expect(inter).toEqual({
      taxRateBps: 1800,
      scheme: 'INTER_STATE',
      taxableAmount: '100.0000',
      taxAmount: '18.0000',
      cgst: '0.0000',
      sgst: '0.0000',
      igst: '18.0000',
    });

    const gstCsv = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/reports/exports/gst.csv`)
      .query({ from: businessDate, to: businessDate })
      .expect(200);
    expect(gstCsv.text).toContain('18.00,CGST+SGST,100.0000,9.0000,9.0000,0.0000,18.0000');
    expect(gstCsv.text).toContain('18.00,IGST,100.0000,0.0000,0.0000,18.0000,18.0000');
    expect(gstCsv.text).toContain('TOTAL,,,200.0000,9.0000,9.0000,18.0000,36.0000');
  });

  it('splits business days at midnight in the organization time zone', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Grocery');
    const rice = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Basmati Rice',
      sku: 'RICE-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'ZERO',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, rice.id, '10');

    vi.useFakeTimers({ toFake: ['Date'] });

    try {
      // 18:29:59Z is 23:59:59 IST on 15 January; 18:30:00Z is 00:00 IST on 16 January.
      vi.setSystemTime(new Date('2026-01-15T18:29:59.000Z'));
      await checkout(
        store.owner.agent,
        store.organizationId,
        'report-boundary-0001',
        checkoutBody(
          store.branchId,
          [{ productId: rice.id, quantity: '1' }],
          [{ method: 'CASH', amount: '100' }],
        ),
      );
      vi.setSystemTime(new Date('2026-01-15T18:30:00.000Z'));
      await checkout(
        store.owner.agent,
        store.organizationId,
        'report-boundary-0002',
        checkoutBody(
          store.branchId,
          [{ productId: rice.id, quantity: '1' }],
          [{ method: 'CASH', amount: '100' }],
        ),
      );
    } finally {
      vi.useRealTimers();
    }

    const january15 = await getDayReport(store.owner.agent, store.organizationId, '2026-01-15');
    expect(january15.sales.billCount).toBe(1);
    expect(january15.sales.total).toBe('100.0000');

    const january16 = await getDayReport(store.owner.agent, store.organizationId, '2026-01-16');
    expect(january16.sales.billCount).toBe(1);
    expect(january16.sales.total).toBe('100.0000');

    const closed = parseClose(
      await closeDay(store.owner.agent, store.organizationId, 'report-close-boundary-0001', {
        branchId: store.branchId,
        businessDate: '2026-01-16',
        countedCash: '100',
      }),
    );
    expect(closed).toMatchObject({
      closeNumber: 'DC-000001',
      businessDate: '2026-01-16',
      billCount: 1,
      salesTotal: '100.0000',
      expectedCash: '100.0000',
      countedCash: '100.0000',
      cashVariance: '0.0000',
    });
    expect(closed.report.businessDate).toBe('2026-01-16');
    expect(closed.report.sales.billCount).toBe(1);
  });
});

describe('day closes', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('closes a day idempotently, snapshots the report, and keeps the record append-only', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '10');

    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'day-close-sale-0001',
      checkoutBody(
        store.branchId,
        [{ productId: coffee.id, quantity: '1' }],
        [{ method: 'CASH', amount: '118', tenderedAmount: '120' }],
      ),
    );
    const businessDate = businessDateOf(sale);

    const response = await closeDay(store.owner.agent, store.organizationId, 'day-close-0001', {
      branchId: store.branchId,
      businessDate,
      countedCash: '120',
      notes: '  evening count  ',
    });
    expect(response.headers.location).toBe(
      `/api/v1/orgs/${store.organizationId}/reports/day-closes/${parseClose(response).id}`,
    );
    const closed = parseClose(response);
    expect(closed).toMatchObject({
      closeNumber: 'DC-000001',
      branch: { id: store.branchId, code: 'MAIN' },
      businessDate,
      currency: 'INR',
      billCount: 1,
      salesTotal: '118.0000',
      returnsTotal: '0.0000',
      voidsTotal: '0.0000',
      netSales: '118.0000',
      expectedCash: '118.0000',
      countedCash: '120.0000',
      cashVariance: '2.0000',
      notes: 'evening count',
      closedBy: { id: store.owner.id, displayName: 'Olivia Owner' },
    });
    expect(closed.report.tenders).toEqual([
      { method: 'CASH', captured: '118.0000', refunded: '0.0000', net: '118.0000' },
      { method: 'UPI', captured: '0.0000', refunded: '0.0000', net: '0.0000' },
      { method: 'CARD', captured: '0.0000', refunded: '0.0000', net: '0.0000' },
      {
        method: 'STORE_CREDIT',
        captured: '0.0000',
        refunded: '0.0000',
        net: '0.0000',
      },
    ]);

    const replay = await closeDay(
      store.owner.agent,
      store.organizationId,
      'day-close-0001',
      {
        branchId: store.branchId,
        businessDate,
        countedCash: '120',
        notes: 'evening count',
      },
      200,
    );
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(parseClose(replay).id).toBe(closed.id);
    expect(await prisma.dayClose.count({ where: { organizationId: store.organizationId } })).toBe(
      1,
    );

    const conflictingReplay = await closeDay(
      store.owner.agent,
      store.organizationId,
      'day-close-0001',
      {
        branchId: store.branchId,
        businessDate,
        countedCash: '121',
        notes: 'evening count',
      },
      409,
    );
    expect(apiErrorResponseSchema.parse(conflictingReplay.body).error.code).toBe('CONFLICT');

    const duplicateDate = await closeDay(
      store.owner.agent,
      store.organizationId,
      'day-close-0002',
      { branchId: store.branchId, businessDate, countedCash: '120' },
      409,
    );
    expect(apiErrorResponseSchema.parse(duplicateDate.body).error.message).toContain('DC-000001');

    await closeDay(
      store.owner.agent,
      store.organizationId,
      'day-close-future-0001',
      { branchId: store.branchId, businessDate: '2999-12-31', countedCash: '0' },
      400,
    );

    const north = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/branches`)
      .send({ name: 'Riverside North', code: 'NORTH' })
      .expect(201);
    const northId = (north.body as { data: { id: string } }).data.id;
    const northClose = parseClose(
      await closeDay(store.owner.agent, store.organizationId, 'day-close-north-0001', {
        branchId: northId,
        businessDate,
        countedCash: '0',
      }),
    );
    expect(northClose.closeNumber).toBe('DC-000002');
    expect(northClose.branch).toMatchObject({ id: northId, code: 'NORTH' });
    expect(northClose.salesTotal).toBe('0.0000');

    const listed = dayClosesEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/reports/day-closes`)
          .query({ branchId: store.branchId, from: businessDate, to: businessDate })
          .expect(200)
      ).body,
    ).data;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: closed.id, closeNumber: 'DC-000001' });

    const fetched = parseClose(
      await store.owner.agent
        .get(`/api/v1/orgs/${store.organizationId}/reports/day-closes/${closed.id}`)
        .expect(200),
    );
    expect(fetched.id).toBe(closed.id);
    expect(fetched.report.sales.total).toBe('118.0000');

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: store.organizationId, action: 'report.day_closed' },
      select: { targetId: true, metadata: true },
    });
    expect(audit.targetId).toBe(closed.id);
    expect(audit.metadata).toMatchObject({
      closeNumber: 'DC-000001',
      branchCode: 'MAIN',
      businessDate,
      expectedCash: '118.0000',
      countedCash: '120.0000',
      cashVariance: '2.0000',
    });

    await expect(
      prisma.dayClose.update({ where: { id: closed.id }, data: { notes: 'changed' } }),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.dayClose.delete({ where: { id: closed.id } })).rejects.toThrow(
      /append-only/,
    );

    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/reports/day-closes`).expect(403);
    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/reports/day-closes`)
      .set('Idempotency-Key', 'day-close-cashier-0001')
      .send({ branchId: store.branchId, businessDate, countedCash: '120' })
      .expect(403);

    const other = await createStore('owner-b@example.test');
    await other.owner.agent
      .get(`/api/v1/orgs/${other.organizationId}/reports/day-closes/${closed.id}`)
      .expect(404);
    expect(
      dayClosesEnvelopeSchema.parse(
        (
          await other.owner.agent
            .get(`/api/v1/orgs/${other.organizationId}/reports/day-closes`)
            .expect(200)
        ).body,
      ).data,
    ).toHaveLength(0);
  });

  it('serializes concurrent closes with the same key and rejects racing duplicate days', async () => {
    const store = await createStore();
    const category = await createCategory(store.owner.agent, store.organizationId, 'Grocery');
    const rice = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Basmati Rice',
      sku: 'RICE-001',
      categoryId: category.id,
      sellingPrice: '100.0000',
      taxCategory: 'ZERO',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, rice.id, '10');
    const sale = await checkout(
      store.owner.agent,
      store.organizationId,
      'day-close-race-sale-0001',
      checkoutBody(
        store.branchId,
        [{ productId: rice.id, quantity: '1' }],
        [{ method: 'CASH', amount: '100' }],
      ),
    );
    const businessDate = businessDateOf(sale);
    const body = { branchId: store.branchId, businessDate, countedCash: '100' };

    const [sameFirst, sameSecond] = await Promise.all([
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/reports/day-closes`)
        .set('Idempotency-Key', 'day-close-race-same')
        .send(body),
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/reports/day-closes`)
        .set('Idempotency-Key', 'day-close-race-same')
        .send(body),
    ]);
    expect([sameFirst.status, sameSecond.status].sort()).toEqual([200, 201]);
    expect(parseClose(sameFirst).id).toBe(parseClose(sameSecond).id);
    expect(await prisma.dayClose.count({ where: { organizationId: store.organizationId } })).toBe(
      1,
    );

    const north = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/branches`)
      .send({ name: 'Riverside North', code: 'NORTH' })
      .expect(201);
    const northId = (north.body as { data: { id: string } }).data.id;

    const [raceFirst, raceSecond] = await Promise.all([
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/reports/day-closes`)
        .set('Idempotency-Key', 'day-close-race-a')
        .send({ branchId: northId, businessDate, countedCash: '0' }),
      store.owner.agent
        .post(`/api/v1/orgs/${store.organizationId}/reports/day-closes`)
        .set('Idempotency-Key', 'day-close-race-b')
        .send({ branchId: northId, businessDate, countedCash: '0' }),
    ]);
    expect([raceFirst.status, raceSecond.status].sort()).toEqual([201, 409]);
    expect(
      await prisma.dayClose.count({
        where: { organizationId: store.organizationId, branchId: northId },
      }),
    ).toBe(1);

    const northCloses = dayClosesEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/reports/day-closes`)
          .query({ branchId: northId })
          .expect(200)
      ).body,
    ).data;
    expect(northCloses).toHaveLength(1);
    expect(northCloses[0]?.businessDate).toBe(businessDate);
    expect(northCloses[0]?.closeNumber).toBe(`DC-000002`);
    expect(addBusinessDays(businessDate, 1)).not.toBe(businessDate);
  });
});
