import type { ExpensePaymentMethod } from '@retailflow/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

export const expenseCategorySelect = {
  id: true,
  name: true,
  description: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ExpenseCategorySelect;

export const expenseSelect = {
  id: true,
  expenseNumber: true,
  businessDate: true,
  categoryId: true,
  categoryName: true,
  description: true,
  amount: true,
  currency: true,
  method: true,
  reference: true,
  notes: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true } },
  createdBy: { select: { id: true, displayName: true } },
  voidRecord: {
    select: {
      reason: true,
      voidedAt: true,
      voidedBy: { select: { id: true, displayName: true } },
    },
  },
} satisfies Prisma.ExpenseSelect;

export interface ExpenseListFilters {
  page: number;
  pageSize: number;
  branchId?: string | undefined;
  categoryId?: string | undefined;
  method?: ExpensePaymentMethodFilter | undefined;
  status?: 'RECORDED' | 'VOIDED' | undefined;
  from?: string | undefined;
  to?: string | undefined;
  q?: string | undefined;
}

type ExpensePaymentMethodFilter = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CHEQUE';

function dateOnlyValue(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function buildExpenseWhere(
  organizationId: string,
  filters: ExpenseListFilters,
): Prisma.ExpenseWhereInput {
  const businessDate =
    filters.from || filters.to
      ? {
          ...(filters.from ? { gte: dateOnlyValue(filters.from) } : {}),
          ...(filters.to ? { lte: dateOnlyValue(filters.to) } : {}),
        }
      : undefined;
  const query = filters.q?.trim();

  return {
    organizationId,
    ...(filters.branchId ? { branchId: filters.branchId } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.method ? { method: filters.method } : {}),
    ...(businessDate ? { businessDate } : {}),
    ...(filters.status === 'RECORDED'
      ? { voidRecord: { is: null } }
      : filters.status === 'VOIDED'
        ? { voidRecord: { isNot: null } }
        : {}),
    ...(query
      ? {
          OR: [
            { expenseNumber: { contains: query, mode: 'insensitive' } },
            { description: { contains: query, mode: 'insensitive' } },
            { categoryName: { contains: query, mode: 'insensitive' } },
            { reference: { contains: query, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

export async function listExpenses(
  database: DatabaseClient,
  organizationId: string,
  filters: ExpenseListFilters,
) {
  const where = buildExpenseWhere(organizationId, filters);

  const [items, total] = await Promise.all([
    database.expense.findMany({
      where,
      select: expenseSelect,
      orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.expense.count({ where }),
  ]);

  return { items, total };
}

export interface ExpenseSummaryRow {
  total: string;
  cashTotal: string;
  count: number;
  voidedTotal: string;
  voidedCount: number;
}

export async function summarizeExpenses(
  database: DatabaseClient,
  organizationId: string,
  filters: ExpenseListFilters,
): Promise<ExpenseSummaryRow> {
  const where = buildExpenseWhere(organizationId, filters);
  const includeRecorded = !filters.status || filters.status === 'RECORDED';
  const includeVoided = !filters.status || filters.status === 'VOIDED';

  const [recorded, cash, voided] = await Promise.all([
    includeRecorded
      ? database.expense.aggregate({
          where: { ...where, voidRecord: { is: null } },
          _sum: { amount: true },
          _count: { _all: true },
        })
      : null,
    includeRecorded
      ? database.expense.aggregate({
          where: { ...where, method: 'CASH', voidRecord: { is: null } },
          _sum: { amount: true },
        })
      : null,
    includeVoided
      ? database.expense.aggregate({
          where: { ...where, voidRecord: { isNot: null } },
          _sum: { amount: true },
          _count: { _all: true },
        })
      : null,
  ]);

  return {
    total: recorded?._sum.amount?.toString() ?? '0',
    cashTotal: cash?._sum.amount?.toString() ?? '0',
    count: recorded?._count._all ?? 0,
    voidedTotal: voided?._sum.amount?.toString() ?? '0',
    voidedCount: voided?._count._all ?? 0,
  };
}

export function findExpenseById(
  database: DatabaseClient,
  organizationId: string,
  expenseId: string,
) {
  return database.expense.findUnique({
    where: { organizationId_id: { organizationId, id: expenseId } },
    select: expenseSelect,
  });
}

export function findExpenseByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.expense.findUnique({
    where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
    select: { ...expenseSelect, requestHash: true },
  });
}

export function findExpenseVoidByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.expenseVoid.findUnique({
    where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
    select: { expenseId: true, requestHash: true },
  });
}

export function findExpenseVoidByExpenseId(
  database: DatabaseClient,
  organizationId: string,
  expenseId: string,
) {
  return database.expenseVoid.findUnique({
    where: { organizationId_expenseId: { organizationId, expenseId } },
    select: { id: true, reason: true },
  });
}

export interface LockedExpenseRow {
  id: string;
  expenseNumber: string;
  categoryName: string;
  amount: string;
  method: ExpensePaymentMethodFilter;
}

export async function lockExpenseRow(
  database: DatabaseClient,
  organizationId: string,
  expenseId: string,
): Promise<LockedExpenseRow | null> {
  const rows = await database.$queryRaw<LockedExpenseRow[]>`
    SELECT
      "id",
      "expense_number" AS "expenseNumber",
      "category_name" AS "categoryName",
      "amount"::text AS "amount",
      "method"::text AS "method"
    FROM "expenses"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "id" = ${expenseId}::uuid
    FOR UPDATE
  `;

  return rows[0] ?? null;
}

export async function allocateExpenseNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last: number }>>`
    INSERT INTO "expense_sequences" (
      "organization_id",
      "last_expense_number",
      "updated_at"
    )
    VALUES (${organizationId}::uuid, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id") DO UPDATE
       SET "last_expense_number" = "expense_sequences"."last_expense_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
    RETURNING "last_expense_number" AS "last"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Expense number allocation did not return a value.');
  }

  return row.last;
}

export interface CreateExpenseData {
  id: string;
  organizationId: string;
  branchId: string;
  categoryId: string;
  expenseNumber: string;
  sequence: number;
  businessDate: Date;
  categoryName: string;
  description: string;
  amount: string;
  currency: string;
  method: ExpensePaymentMethod;
  reference: string | null;
  notes: string | null;
  idempotencyKey: string;
  requestHash: string;
  createdByUserId: string;
}

export function createExpense(database: DatabaseClient, input: CreateExpenseData) {
  return database.expense.create({
    data: input,
    select: { id: true, expenseNumber: true },
  });
}

export interface CreateExpenseVoidData {
  id: string;
  organizationId: string;
  expenseId: string;
  reason: string;
  idempotencyKey: string;
  requestHash: string;
  voidedByUserId: string;
  voidedAt: Date;
}

export function createExpenseVoid(database: DatabaseClient, input: CreateExpenseVoidData) {
  return database.expenseVoid.create({
    data: input,
    select: { id: true },
  });
}

export function findBranchForExpense(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
) {
  return database.branch.findFirst({
    where: { organizationId, id: branchId },
    select: { id: true, name: true, code: true, isActive: true },
  });
}

export function listExpenseCategories(database: DatabaseClient, organizationId: string) {
  return database.expenseCategory.findMany({
    where: { organizationId },
    select: expenseCategorySelect,
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
  });
}

export function findExpenseCategoryById(
  database: DatabaseClient,
  organizationId: string,
  categoryId: string,
) {
  return database.expenseCategory.findUnique({
    where: { organizationId_id: { organizationId, id: categoryId } },
    select: expenseCategorySelect,
  });
}

export function findExpenseCategoryByNameKey(
  database: DatabaseClient,
  organizationId: string,
  nameKey: string,
) {
  return database.expenseCategory.findUnique({
    where: { organizationId_nameKey: { organizationId, nameKey } },
    select: expenseCategorySelect,
  });
}

export interface CreateExpenseCategoryData {
  organizationId: string;
  name: string;
  nameKey: string;
  description: string | null;
}

export function createExpenseCategory(database: DatabaseClient, input: CreateExpenseCategoryData) {
  return database.expenseCategory.create({
    data: input,
    select: expenseCategorySelect,
  });
}

export interface UpdateExpenseCategoryData {
  name?: string;
  nameKey?: string;
  description?: string | null;
  isActive?: boolean;
}

export function updateExpenseCategory(
  database: DatabaseClient,
  organizationId: string,
  categoryId: string,
  data: UpdateExpenseCategoryData,
) {
  return database.expenseCategory.update({
    where: { organizationId_id: { organizationId, id: categoryId } },
    data,
    select: expenseCategorySelect,
  });
}

export type ExpenseRow = NonNullable<Awaited<ReturnType<typeof findExpenseById>>>;
export type ExpenseWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findExpenseByIdempotencyKey>>
>;
export type ExpenseCategoryRow = Awaited<ReturnType<typeof listExpenseCategories>>[number];
