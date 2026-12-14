import {
  type CreateExpenseCategoryRequest,
  type CreateExpenseRequest,
  type Expense,
  type ExpenseCategory,
  type ExpenseListQuery,
  type ExpenseSummary,
  type UpdateExpenseCategoryRequest,
  type VoidExpenseRequest,
} from '@retailflow/contracts';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { todayBusinessDate } from '../../lib/business-time.js';
import { formatMoney, normalizeNameKey, toDecimal } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import {
  hashPurchaseRequest,
  isUniqueConstraintError,
  optionalText,
  parseDateOnly,
} from '../purchasing/purchase.helpers.js';
import { toExpense, toExpenseCategory } from './expense.mapper.js';
import {
  allocateExpenseNumber,
  createExpense,
  createExpenseCategory,
  createExpenseVoid,
  findBranchForExpense,
  findExpenseById,
  findExpenseByIdempotencyKey,
  findExpenseCategoryById,
  findExpenseCategoryByNameKey,
  findExpenseVoidByExpenseId,
  findExpenseVoidByIdempotencyKey,
  listExpenseCategories,
  listExpenses,
  lockExpenseRow,
  summarizeExpenses,
  updateExpenseCategory,
  type ExpenseWithIdempotencyRow,
} from './expense.repository.js';

export interface ExpenseListResult {
  items: Expense[];
  meta: ReturnType<typeof toPaginationMeta>;
  summary: ExpenseSummary;
}

export interface ExpenseResult {
  expense: Expense;
  replay: boolean;
}

function replayExpense(existing: ExpenseWithIdempotencyRow, requestHash: string): ExpenseResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different expense.',
    );
  }

  return { expense: toExpense(existing), replay: true };
}

async function loadExpenseReplay(
  tenant: TenantContext,
  expenseId: string,
  database: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<Expense> {
  const expense = await findExpenseById(database, tenant.organizationId, expenseId);
  if (!expense) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
  }

  return toExpense(expense);
}

async function replayExpenseVoid(
  tenant: TenantContext,
  existing: { expenseId: string; requestHash: string },
  requestHash: string,
  database: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<ExpenseResult> {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different expense void.',
    );
  }

  return {
    expense: await loadExpenseReplay(tenant, existing.expenseId, database),
    replay: true,
  };
}

export async function getExpenses(
  tenant: TenantContext,
  query: ExpenseListQuery,
): Promise<ExpenseListResult> {
  const organization = await findOrganizationById(prisma, tenant.organizationId);
  if (!organization) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  const filters = {
    page: query.page,
    pageSize: query.pageSize,
    branchId: query.branchId,
    categoryId: query.categoryId,
    method: query.method,
    status: query.status,
    from: query.from,
    to: query.to,
    q: query.q,
  };

  const [{ items, total }, summary] = await Promise.all([
    listExpenses(prisma, tenant.organizationId, filters),
    summarizeExpenses(prisma, tenant.organizationId, filters),
  ]);

  return {
    items: items.map(toExpense),
    meta: toPaginationMeta(query.page, query.pageSize, total),
    summary: {
      currency: organization.currency,
      total: formatMoney(summary.total),
      cashTotal: formatMoney(summary.cashTotal),
      count: summary.count,
      voidedTotal: formatMoney(summary.voidedTotal),
      voidedCount: summary.voidedCount,
    },
  };
}

export async function getExpense(tenant: TenantContext, expenseId: string): Promise<Expense> {
  return loadExpenseReplay(tenant, expenseId);
}

export async function recordExpense(
  tenant: TenantContext,
  actorUserId: string,
  idempotencyKey: string,
  input: CreateExpenseRequest,
  metadata: RequestMetadata,
): Promise<ExpenseResult> {
  const requestHash = hashPurchaseRequest(input);
  const existing = await findExpenseByIdempotencyKey(prisma, tenant.organizationId, idempotencyKey);
  if (existing) {
    return replayExpense(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:expense:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findExpenseByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayExpense(duplicate, requestHash);
        }

        const organization = await findOrganizationById(transaction, tenant.organizationId);
        if (!organization) {
          throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
        }

        const today = todayBusinessDate(organization.timezone);
        if (input.businessDate > today) {
          throw new AppError(422, 'VALIDATION_ERROR', 'The expense date cannot be in the future.', [
            {
              field: 'businessDate',
              code: 'FUTURE_EXPENSE_DATE',
              message: 'Choose today or an earlier date.',
            },
          ]);
        }

        const branch = await findBranchForExpense(
          transaction,
          tenant.organizationId,
          input.branchId,
        );
        if (!branch) {
          throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
        }

        const category = await findExpenseCategoryById(
          transaction,
          tenant.organizationId,
          input.categoryId,
        );
        if (!category) {
          throw new AppError(404, 'NOT_FOUND', 'Expense category not found.');
        }
        if (!category.isActive) {
          throw new AppError(409, 'CONFLICT', 'This expense category is inactive.', [
            {
              field: 'categoryId',
              code: 'CATEGORY_INACTIVE',
              message: 'Choose an active expense category.',
            },
          ]);
        }

        const sequence = await allocateExpenseNumber(transaction, tenant.organizationId);
        const expenseNumber = `EXP-${String(sequence).padStart(6, '0')}`;
        const expenseId = randomUUID();
        const amount = formatMoney(toDecimal(input.amount));

        await createExpense(transaction, {
          id: expenseId,
          organizationId: tenant.organizationId,
          branchId: branch.id,
          categoryId: category.id,
          expenseNumber,
          sequence,
          businessDate: parseDateOnly(input.businessDate),
          categoryName: category.name,
          description: input.description,
          amount,
          currency: organization.currency,
          method: input.method,
          reference: optionalText(input.reference),
          notes: optionalText(input.notes),
          idempotencyKey,
          requestHash,
          createdByUserId: actorUserId,
        });

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.EXPENSE_RECORDED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'expense',
          targetId: expenseId,
          metadata: {
            expenseNumber,
            branchId: branch.id,
            branchCode: branch.code,
            categoryId: category.id,
            categoryName: category.name,
            businessDate: input.businessDate,
            amount,
            method: input.method,
          },
          ...auditFields(metadata),
        });

        return {
          expense: await loadExpenseReplay(tenant, expenseId, transaction),
          replay: false,
        };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const duplicate = await findExpenseByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (duplicate) {
        return replayExpense(duplicate, requestHash);
      }

      throw new AppError(
        409,
        'CONFLICT',
        'The expense could not be recorded. Refresh and try again.',
      );
    }

    throw error;
  }
}

export async function voidExpense(
  tenant: TenantContext,
  actorUserId: string,
  expenseId: string,
  idempotencyKey: string,
  input: VoidExpenseRequest,
  metadata: RequestMetadata,
): Promise<ExpenseResult> {
  const requestHash = hashPurchaseRequest(input);
  const existingVoid = await findExpenseVoidByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );
  if (existingVoid) {
    return replayExpenseVoid(tenant, existingVoid, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:expense-void:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findExpenseVoidByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayExpenseVoid(tenant, duplicate, requestHash, transaction);
        }

        const locked = await lockExpenseRow(transaction, tenant.organizationId, expenseId);
        if (!locked) {
          throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
        }

        const existingForExpense = await findExpenseVoidByExpenseId(
          transaction,
          tenant.organizationId,
          expenseId,
        );
        if (existingForExpense) {
          throw new AppError(409, 'CONFLICT', 'This expense has already been voided.');
        }

        await createExpenseVoid(transaction, {
          id: randomUUID(),
          organizationId: tenant.organizationId,
          expenseId,
          reason: input.reason,
          idempotencyKey,
          requestHash,
          voidedByUserId: actorUserId,
          voidedAt: new Date(),
        });

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.EXPENSE_VOIDED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'expense',
          targetId: expenseId,
          metadata: {
            expenseNumber: locked.expenseNumber,
            categoryName: locked.categoryName,
            amount: locked.amount,
            method: locked.method,
            reason: input.reason,
          },
          ...auditFields(metadata),
        });

        return {
          expense: await loadExpenseReplay(tenant, expenseId, transaction),
          replay: false,
        };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const duplicate = await findExpenseVoidByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (duplicate) {
        return replayExpenseVoid(tenant, duplicate, requestHash);
      }

      throw new AppError(409, 'CONFLICT', 'The expense has already been voided.');
    }

    throw error;
  }
}

export async function getExpenseCategories(tenant: TenantContext): Promise<ExpenseCategory[]> {
  const categories = await listExpenseCategories(prisma, tenant.organizationId);
  return categories.map(toExpenseCategory);
}

export async function addExpenseCategory(
  tenant: TenantContext,
  actorUserId: string,
  input: CreateExpenseCategoryRequest,
  metadata: RequestMetadata,
): Promise<ExpenseCategory> {
  const name = input.name.trim();
  const nameKey = normalizeNameKey(name);

  try {
    return await prisma.$transaction(async (transaction) => {
      const existing = await findExpenseCategoryByNameKey(
        transaction,
        tenant.organizationId,
        nameKey,
      );
      if (existing) {
        throw new AppError(409, 'CONFLICT', 'An expense category with this name already exists.');
      }

      const category = await createExpenseCategory(transaction, {
        organizationId: tenant.organizationId,
        name,
        nameKey,
        description: optionalText(input.description),
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.EXPENSE_CATEGORY_CREATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'expense_category',
        targetId: category.id,
        metadata: { name: category.name },
        ...auditFields(metadata),
      });

      return toExpenseCategory(category);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'An expense category with this name already exists.');
    }

    throw error;
  }
}

export async function editExpenseCategory(
  tenant: TenantContext,
  actorUserId: string,
  categoryId: string,
  input: UpdateExpenseCategoryRequest,
  metadata: RequestMetadata,
): Promise<ExpenseCategory> {
  const name = input.name?.trim();

  try {
    return await prisma.$transaction(async (transaction) => {
      const current = await findExpenseCategoryById(transaction, tenant.organizationId, categoryId);
      if (!current) {
        throw new AppError(404, 'NOT_FOUND', 'Expense category not found.');
      }

      const nameKey = name ? normalizeNameKey(name) : undefined;
      if (nameKey) {
        const duplicate = await findExpenseCategoryByNameKey(
          transaction,
          tenant.organizationId,
          nameKey,
        );
        if (duplicate && duplicate.id !== categoryId) {
          throw new AppError(409, 'CONFLICT', 'An expense category with this name already exists.');
        }
      }

      const category = await updateExpenseCategory(transaction, tenant.organizationId, categoryId, {
        ...(name && nameKey ? { name, nameKey } : {}),
        ...(input.description !== undefined
          ? { description: optionalText(input.description) }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.EXPENSE_CATEGORY_UPDATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'expense_category',
        targetId: category.id,
        metadata: {
          name: category.name,
          isActive: category.isActive,
          changedFields: Object.keys(input).sort(),
        },
        ...auditFields(metadata),
      });

      return toExpenseCategory(category);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'An expense category with this name already exists.');
    }

    throw error;
  }
}
