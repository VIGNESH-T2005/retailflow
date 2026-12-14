import {
  expenseCategorySchema,
  expenseSchema,
  type Expense,
  type ExpenseCategory,
} from '@retailflow/contracts';
import { formatMoney } from '../../lib/decimal.js';
import type {
  ExpenseCategoryRow,
  ExpenseRow,
  ExpenseWithIdempotencyRow,
} from './expense.repository.js';

function toDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function toExpenseCategory(row: ExpenseCategoryRow): ExpenseCategory {
  return expenseCategorySchema.parse({
    id: row.id,
    name: row.name,
    description: row.description,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export function toExpense(row: ExpenseRow | ExpenseWithIdempotencyRow): Expense {
  return expenseSchema.parse({
    id: row.id,
    expenseNumber: row.expenseNumber,
    businessDate: toDateOnly(row.businessDate),
    branch: row.branch,
    category: { id: row.categoryId, name: row.categoryName },
    description: row.description,
    amount: formatMoney(row.amount),
    currency: row.currency,
    method: row.method,
    reference: row.reference,
    notes: row.notes,
    status: row.voidRecord ? 'VOIDED' : 'RECORDED',
    void: row.voidRecord
      ? {
          reason: row.voidRecord.reason,
          voidedBy: row.voidRecord.voidedBy,
          voidedAt: row.voidRecord.voidedAt.toISOString(),
        }
      : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  });
}
