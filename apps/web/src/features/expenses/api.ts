import {
  expenseCategoryEnvelopeSchema,
  expenseCategoryListEnvelopeSchema,
  expenseEnvelopeSchema,
  expensesEnvelopeSchema,
  type CreateExpenseCategoryRequest,
  type CreateExpenseRequest,
  type Expense,
  type ExpenseCategory,
  type ExpensePaymentMethod,
  type ExpenseStatus,
  type ExpenseSummary,
  type PaginationMeta,
  type UpdateExpenseCategoryRequest,
  type VoidExpenseRequest,
} from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export interface ExpenseFilters {
  page: number;
  pageSize: number;
  branchId?: string | undefined;
  categoryId?: string | undefined;
  method?: ExpensePaymentMethod | undefined;
  status?: ExpenseStatus | undefined;
  from?: string | undefined;
  to?: string | undefined;
  q?: string | undefined;
}

export interface ExpensesResponse {
  data: Expense[];
  meta: PaginationMeta;
  summary: ExpenseSummary;
}

function expenseParams(filters: ExpenseFilters): URLSearchParams {
  const params = new URLSearchParams({
    page: String(filters.page),
    pageSize: String(filters.pageSize),
  });

  if (filters.branchId) {
    params.set('branchId', filters.branchId);
  }
  if (filters.categoryId) {
    params.set('categoryId', filters.categoryId);
  }
  if (filters.method) {
    params.set('method', filters.method);
  }
  if (filters.status) {
    params.set('status', filters.status);
  }
  if (filters.from) {
    params.set('from', filters.from);
  }
  if (filters.to) {
    params.set('to', filters.to);
  }
  if (filters.q) {
    params.set('q', filters.q);
  }

  return params;
}

export async function fetchExpenses(
  organizationId: string,
  filters: ExpenseFilters,
  signal?: AbortSignal,
): Promise<ExpensesResponse> {
  return apiRequest(`/orgs/${organizationId}/expenses?${expenseParams(filters)}`, {
    schema: expensesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });
}

export async function fetchExpenseCategories(
  organizationId: string,
  signal?: AbortSignal,
): Promise<{ data: ExpenseCategory[] }> {
  return apiRequest(`/orgs/${organizationId}/expenses/categories`, {
    schema: expenseCategoryListEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });
}

export async function recordExpense(
  organizationId: string,
  idempotencyKey: string,
  input: CreateExpenseRequest,
): Promise<Expense> {
  const envelope = await apiRequest(`/orgs/${organizationId}/expenses`, {
    schema: expenseEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function voidExpense(
  organizationId: string,
  expenseId: string,
  idempotencyKey: string,
  input: VoidExpenseRequest,
): Promise<Expense> {
  const envelope = await apiRequest(`/orgs/${organizationId}/expenses/${expenseId}/void`, {
    schema: expenseEnvelopeSchema,
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

  return envelope.data;
}

export async function createExpenseCategory(
  organizationId: string,
  input: CreateExpenseCategoryRequest,
): Promise<ExpenseCategory> {
  const envelope = await apiRequest(`/orgs/${organizationId}/expenses/categories`, {
    schema: expenseCategoryEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function updateExpenseCategory(
  organizationId: string,
  categoryId: string,
  input: UpdateExpenseCategoryRequest,
): Promise<ExpenseCategory> {
  const envelope = await apiRequest(`/orgs/${organizationId}/expenses/categories/${categoryId}`, {
    schema: expenseCategoryEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}
