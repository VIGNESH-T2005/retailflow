import {
  apiErrorResponseSchema,
  dayCloseEnvelopeSchema,
  dayReportEnvelopeSchema,
  expenseCategoryEnvelopeSchema,
  expenseCategoryListEnvelopeSchema,
  expenseEnvelopeSchema,
  expensesEnvelopeSchema,
  saleEnvelopeSchema,
  type Expense,
  type ExpenseCategory,
} from '@retailflow/contracts';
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

async function getCategories(agent: TestAgent, organizationId: string): Promise<ExpenseCategory[]> {
  const response = await agent
    .get(`/api/v1/orgs/${organizationId}/expenses/categories`)
    .expect(200);

  return expenseCategoryListEnvelopeSchema.parse(response.body).data;
}

function expenseBody(
  branchId: string,
  categoryId: string,
  overrides: Partial<{
    businessDate: string;
    description: string;
    amount: string;
    method: 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CHEQUE';
    reference: string;
    notes: string;
  }> = {},
) {
  return {
    branchId,
    categoryId,
    businessDate: todayBusinessDate('Asia/Kolkata'),
    description: 'December shop rent',
    amount: '500.0000',
    method: 'CASH',
    ...overrides,
  };
}

async function recordExpense(
  agent: TestAgent,
  organizationId: string,
  idempotencyKey: string,
  body: ReturnType<typeof expenseBody>,
): Promise<Expense> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/expenses`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(201);

  return expenseEnvelopeSchema.parse(response.body).data;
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

describe('operating expenses', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('records numbered expenses idempotently and summarizes filtered spend', async () => {
    const store = await createStore();
    const categories = await getCategories(store.owner.agent, store.organizationId);
    expect(categories.map((category) => category.name)).toEqual(
      expect.arrayContaining([
        'Rent',
        'Salaries',
        'Utilities',
        'Transport',
        'Packaging',
        'Store Maintenance',
        'Marketing',
        'Miscellaneous',
      ]),
    );
    expect(categories.every((category) => category.isActive)).toBe(true);

    const rent = categories.find((category) => category.name === 'Rent');
    const utilities = categories.find((category) => category.name === 'Utilities');
    if (!rent || !utilities) {
      throw new Error('Default expense categories were not provisioned.');
    }

    const first = await recordExpense(
      store.owner.agent,
      store.organizationId,
      'expense-0001',
      expenseBody(store.branchId, rent.id, {
        businessDate: '2026-12-01',
        description: 'December shop rent',
        amount: '5000.0000',
        reference: 'RENT-DEC-2026',
      }),
    );
    expect(first).toMatchObject({
      expenseNumber: 'EXP-000001',
      businessDate: '2026-12-01',
      category: { id: rent.id, name: 'Rent' },
      amount: '5000.0000',
      currency: 'INR',
      method: 'CASH',
      status: 'RECORDED',
      void: null,
      reference: 'RENT-DEC-2026',
    });
    expect(first.branch).toMatchObject({ id: store.branchId, code: 'MAIN' });
    expect(first.createdBy.displayName).toBe('Olivia Owner');

    const replay = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses`)
      .set('Idempotency-Key', 'expense-0001')
      .send(
        expenseBody(store.branchId, rent.id, {
          businessDate: '2026-12-01',
          description: 'December shop rent',
          amount: '5000.0000',
          reference: 'RENT-DEC-2026',
        }),
      )
      .expect(200);
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(expenseEnvelopeSchema.parse(replay.body).data.id).toBe(first.id);

    const keyConflict = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses`)
      .set('Idempotency-Key', 'expense-0001')
      .send(expenseBody(store.branchId, rent.id, { amount: '1.0000' }))
      .expect(409);
    expect(apiErrorResponseSchema.parse(keyConflict.body).error.code).toBe('CONFLICT');

    const second = await recordExpense(
      store.owner.agent,
      store.organizationId,
      'expense-0002',
      expenseBody(store.branchId, utilities.id, {
        description: 'Electricity bill',
        amount: '1200.5000',
        method: 'UPI',
        reference: 'UPI-ELECTRICITY-1',
        notes: 'Paid from the manager UPI account.',
      }),
    );
    expect(second.expenseNumber).toBe('EXP-000002');

    const ledger = expensesEnvelopeSchema.parse(
      (await store.owner.agent.get(`/api/v1/orgs/${store.organizationId}/expenses`).expect(200))
        .body,
    );
    expect(ledger.meta.total).toBe(2);
    expect(ledger.summary).toMatchObject({
      currency: 'INR',
      total: '6200.5000',
      cashTotal: '5000.0000',
      count: 2,
      voidedTotal: '0.0000',
      voidedCount: 0,
    });

    const cashOnly = expensesEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/expenses?method=CASH`)
          .expect(200)
      ).body,
    );
    expect(cashOnly.data.map((expense) => expense.id)).toEqual([first.id]);
    expect(cashOnly.summary).toMatchObject({
      total: '5000.0000',
      cashTotal: '5000.0000',
      count: 1,
    });

    const searched = expensesEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/expenses?q=electricity`)
          .expect(200)
      ).body,
    );
    expect(searched.data.map((expense) => expense.id)).toEqual([second.id]);

    const futureDate = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses`)
      .set('Idempotency-Key', 'expense-0003')
      .send(
        expenseBody(store.branchId, rent.id, {
          businessDate: todayBusinessDate('Asia/Kolkata', new Date(Date.now() + 86_400_000)),
        }),
      )
      .expect(422);
    expect(apiErrorResponseSchema.parse(futureDate.body).error.details?.[0]?.code).toBe(
      'FUTURE_EXPENSE_DATE',
    );

    const zeroAmount = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses`)
      .set('Idempotency-Key', 'expense-0004')
      .send(expenseBody(store.branchId, rent.id, { amount: '0.0000' }))
      .expect(400);
    expect(apiErrorResponseSchema.parse(zeroAmount.body).error.code).toBe('VALIDATION_ERROR');

    const auditActions = await prisma.auditLog.findMany({
      where: { organizationId: store.organizationId },
      select: { action: true },
    });
    expect(auditActions.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['expense.recorded']),
    );

    const concurrent = await Promise.all(
      [1, 2, 3, 4].map((index) =>
        store.owner.agent
          .post(`/api/v1/orgs/${store.organizationId}/expenses`)
          .set('Idempotency-Key', `expense-concurrent-${index}`)
          .send(
            expenseBody(store.branchId, rent.id, {
              description: `Concurrent expense ${index}`,
              amount: `${index}.0000`,
            }),
          )
          .expect(201),
      ),
    );
    const concurrentNumbers = concurrent.map(
      (response) => expenseEnvelopeSchema.parse(response.body).data.expenseNumber,
    );
    expect(new Set(concurrentNumbers).size).toBe(4);
    expect(await prisma.expense.count({ where: { organizationId: store.organizationId } })).toBe(6);
  });

  it('manages categories without rewriting historical expense snapshots', async () => {
    const store = await createStore();
    const created = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses/categories`)
      .send({ name: 'Cold Storage', description: 'Chiller and freezer running costs.' })
      .expect(201);
    const category = expenseCategoryEnvelopeSchema.parse(created.body).data;
    expect(category).toMatchObject({ name: 'Cold Storage', isActive: true });

    const duplicate = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses/categories`)
      .send({ name: '  cold   storage ' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicate.body).error.code).toBe('CONFLICT');

    const expense = await recordExpense(
      store.owner.agent,
      store.organizationId,
      'category-expense-0001',
      expenseBody(store.branchId, category.id, {
        description: 'Chiller maintenance',
        amount: '250.0000',
      }),
    );

    const renamed = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/expenses/categories/${category.id}`)
      .send({ name: 'Cold Storage Rentals' })
      .expect(200);
    expect(expenseCategoryEnvelopeSchema.parse(renamed.body).data.name).toBe(
      'Cold Storage Rentals',
    );

    const historical = expenseEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/expenses/${expense.id}`)
          .expect(200)
      ).body,
    );
    expect(historical.data.category.name).toBe('Cold Storage');

    const deactivated = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/expenses/categories/${category.id}`)
      .send({ isActive: false })
      .expect(200);
    expect(expenseCategoryEnvelopeSchema.parse(deactivated.body).data.isActive).toBe(false);

    const inactiveExpense = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses`)
      .set('Idempotency-Key', 'category-expense-0002')
      .send(expenseBody(store.branchId, category.id, { amount: '10.0000' }))
      .expect(409);
    expect(apiErrorResponseSchema.parse(inactiveExpense.body).error.details?.[0]?.code).toBe(
      'CATEGORY_INACTIVE',
    );

    const categories = await getCategories(store.owner.agent, store.organizationId);
    expect(categories.find((entry) => entry.id === category.id)).toMatchObject({
      name: 'Cold Storage Rentals',
      isActive: false,
    });

    const auditActions = await prisma.auditLog.findMany({
      where: { organizationId: store.organizationId },
      select: { action: true },
    });
    expect(auditActions.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['expense_category.created', 'expense_category.updated']),
    );
  });

  it('voids expenses, keeps history append-only, and reconciles the day report', async () => {
    const store = await createStore();
    const categories = await getCategories(store.owner.agent, store.organizationId);
    const rent = categories.find((category) => category.name === 'Rent');
    const utilities = categories.find((category) => category.name === 'Utilities');
    if (!rent || !utilities) {
      throw new Error('Default expense categories were not provisioned.');
    }

    const productCategory = await createCategory(store.owner.agent, store.organizationId, 'Pantry');
    const coffee = await createProduct(store.owner.agent, store.organizationId, {
      name: 'Arabica Coffee',
      sku: 'COF-001',
      categoryId: productCategory.id,
      sellingPrice: '100.0000',
      taxCategory: 'STANDARD',
    });
    await addStock(store.owner.agent, store.organizationId, store.branchId, coffee.id, '10');
    const sale = saleEnvelopeSchema.parse(
      (
        await store.owner.agent
          .post(`/api/v1/orgs/${store.organizationId}/sales`)
          .set('Idempotency-Key', 'expense-report-sale-0001')
          .send({
            branchId: store.branchId,
            items: [{ productId: coffee.id, quantity: '1', discount: '0' }],
            payments: [{ method: 'CASH', amount: '118.0000', tenderedAmount: '120.0000' }],
          })
          .expect(201)
      ).body,
    ).data;
    const businessDate = todayBusinessDate('Asia/Kolkata');

    const cashExpense = await recordExpense(
      store.owner.agent,
      store.organizationId,
      'report-expense-0001',
      expenseBody(store.branchId, rent.id, {
        businessDate,
        description: 'Same-day shop rent',
        amount: '50.0000',
      }),
    );
    await recordExpense(
      store.owner.agent,
      store.organizationId,
      'report-expense-0002',
      expenseBody(store.branchId, utilities.id, {
        businessDate,
        description: 'Same-day electricity',
        amount: '100.0000',
        method: 'UPI',
      }),
    );

    const report = dayReportEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/reports/day`)
          .query({ date: businessDate, branchId: store.branchId })
          .expect(200)
      ).body,
    ).data;
    expect(report.expenses).toEqual({
      count: 2,
      total: '150.0000',
      cashTotal: '50.0000',
    });
    expect(report.sales.total).toBe('118.0000');
    expect(report.tenders.find((tender) => tender.method === 'CASH')?.net).toBe('118.0000');

    const closeResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/reports/day-closes`)
      .set('Idempotency-Key', 'expense-day-close-0001')
      .send({ branchId: store.branchId, businessDate, countedCash: '68.0000' })
      .expect(201);
    const close = dayCloseEnvelopeSchema.parse(closeResponse.body).data;
    expect(close).toMatchObject({
      businessDate,
      expectedCash: '68.0000',
      countedCash: '68.0000',
      cashVariance: '0.0000',
    });
    expect(close.report.expenses).toEqual({
      count: 2,
      total: '150.0000',
      cashTotal: '50.0000',
    });

    const voidBody = { reason: 'Rent was recorded against the wrong branch.' };
    const voidResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses/${cashExpense.id}/void`)
      .set('Idempotency-Key', 'expense-void-0001')
      .send(voidBody)
      .expect(200);
    const voided = expenseEnvelopeSchema.parse(voidResponse.body).data;
    expect(voided).toMatchObject({
      id: cashExpense.id,
      status: 'VOIDED',
      void: { reason: 'Rent was recorded against the wrong branch.' },
    });
    expect(voided.void?.voidedBy.displayName).toBe('Olivia Owner');

    const voidReplay = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses/${cashExpense.id}/void`)
      .set('Idempotency-Key', 'expense-void-0001')
      .send(voidBody)
      .expect(200);
    expect(voidReplay.headers['idempotent-replay']).toBe('true');
    expect(expenseEnvelopeSchema.parse(voidReplay.body).data.id).toBe(cashExpense.id);

    const changedVoid = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses/${cashExpense.id}/void`)
      .set('Idempotency-Key', 'expense-void-0001')
      .send({ reason: 'A different reason.' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(changedVoid.body).error.code).toBe('CONFLICT');

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses/${cashExpense.id}/void`)
      .set('Idempotency-Key', 'expense-void-0002')
      .send({ reason: 'A second void.' })
      .expect(409);

    const afterVoid = dayReportEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/reports/day`)
          .query({ date: businessDate, branchId: store.branchId })
          .expect(200)
      ).body,
    ).data;
    expect(afterVoid.expenses).toEqual({
      count: 1,
      total: '100.0000',
      cashTotal: '0.0000',
    });

    const ledger = expensesEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/expenses?status=VOIDED`)
          .expect(200)
      ).body,
    );
    expect(ledger.data.map((expense) => expense.id)).toEqual([cashExpense.id]);
    expect(ledger.summary).toMatchObject({
      total: '0.0000',
      cashTotal: '0.0000',
      count: 0,
      voidedTotal: '50.0000',
      voidedCount: 1,
    });

    const storedVoid = await prisma.expenseVoid.findFirstOrThrow({
      where: { expenseId: cashExpense.id },
    });
    await expect(
      prisma.expense.update({
        where: { id: cashExpense.id },
        data: { description: 'tampered' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.expenseVoid.update({
        where: { id: storedVoid.id },
        data: { reason: 'tampered' },
      }),
    ).rejects.toThrow();
    await expect(prisma.expense.delete({ where: { id: cashExpense.id } })).rejects.toThrow();
    await expect(prisma.expenseVoid.delete({ where: { id: storedVoid.id } })).rejects.toThrow();

    const closedSnapshot = dayCloseEnvelopeSchema.parse(
      (
        await store.owner.agent
          .get(`/api/v1/orgs/${store.organizationId}/reports/day-closes/${close.id}`)
          .expect(200)
      ).body,
    ).data;
    expect(closedSnapshot.report.expenses).toEqual({
      count: 2,
      total: '150.0000',
      cashTotal: '50.0000',
    });
    expect(closedSnapshot.expectedCash).toBe('68.0000');
    expect(sale.id).toBeTruthy();

    const auditActions = await prisma.auditLog.findMany({
      where: { organizationId: store.organizationId },
      select: { action: true },
    });
    expect(auditActions.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['expense.recorded', 'expense.voided']),
    );
  });

  it('enforces expense permissions and tenant isolation', async () => {
    const store = await createStore();
    const categories = await getCategories(store.owner.agent, store.organizationId);
    const rent = categories.find((category) => category.name === 'Rent');
    if (!rent) {
      throw new Error('Default expense categories were not provisioned.');
    }
    const expense = await recordExpense(
      store.owner.agent,
      store.organizationId,
      'permission-expense-0001',
      expenseBody(store.branchId, rent.id),
    );

    const manager = await registerUser('manager@example.test', 'Mia Manager');
    await addMember(store.owner.agent, store.organizationId, manager.email, 'manager');
    await manager.agent.get(`/api/v1/orgs/${store.organizationId}/expenses`).expect(200);
    await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses`)
      .set('Idempotency-Key', 'manager-expense-0001')
      .send(expenseBody(store.branchId, rent.id, { description: 'Manager supplies', amount: '10' }))
      .expect(201);

    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/expenses`).expect(403);
    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/expenses/categories`).expect(403);
    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses`)
      .set('Idempotency-Key', 'cashier-expense-0001')
      .send(expenseBody(store.branchId, rent.id, { amount: '1' }))
      .expect(403);
    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/expenses/${expense.id}/void`)
      .set('Idempotency-Key', 'cashier-expense-void-0001')
      .send({ reason: 'Not allowed.' })
      .expect(403);

    const outsider = await registerUser('outsider@example.test', 'Outsider User');
    await outsider.agent.get(`/api/v1/orgs/${store.organizationId}/expenses`).expect(404);
    await outsider.agent
      .get(`/api/v1/orgs/${store.organizationId}/expenses/categories`)
      .expect(404);
    await outsider.agent
      .get(`/api/v1/orgs/${store.organizationId}/expenses/${expense.id}`)
      .expect(404);

    const otherStore = await createStore('other-owner@example.test');
    await otherStore.owner.agent
      .get(`/api/v1/orgs/${otherStore.organizationId}/expenses/${expense.id}`)
      .expect(404);
    await otherStore.owner.agent
      .get(`/api/v1/orgs/${otherStore.organizationId}/expenses`)
      .expect(200);
  });
});
