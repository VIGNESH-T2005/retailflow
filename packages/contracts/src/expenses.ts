import { z } from 'zod';
import { moneySchema } from './catalog.js';
import { paginationMetaSchema } from './pagination.js';
import { businessDateSchema } from './reports.js';
import { saleBranchSummarySchema } from './sales.js';

const MAX_PAGE_SIZE = 100;

export const expensePaymentMethodSchema = z.enum([
  'CASH',
  'UPI',
  'CARD',
  'BANK_TRANSFER',
  'CHEQUE',
]);
export const expenseStatusSchema = z.enum(['RECORDED', 'VOIDED']);

export const expenseCategoryNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter a category name with at least 2 characters.')
  .max(80);
const expenseCategoryDescriptionSchema = z.string().trim().max(200);

const positiveExpenseAmountSchema = moneySchema.refine(
  (value) => !/^0(?:\.0{1,4})?$/.test(value),
  'Expense amount must be greater than zero.',
);

const expenseDescriptionSchema = z
  .string()
  .trim()
  .min(3, 'Describe the expense with at least 3 characters.')
  .max(200);
const expenseReferenceSchema = z.string().trim().max(120);
const expenseNotesSchema = z.string().trim().max(500);
const expenseVoidReasonSchema = z
  .string()
  .trim()
  .min(3, 'Provide a reason for voiding this expense.')
  .max(500);

export const expenseCategorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const expenseCategoryListEnvelopeSchema = z.object({
  data: z.array(expenseCategorySchema),
});

export const expenseCategoryEnvelopeSchema = z.object({
  data: expenseCategorySchema,
});

export const createExpenseCategoryRequestSchema = z
  .object({
    name: expenseCategoryNameSchema,
    description: expenseCategoryDescriptionSchema.nullable().optional(),
  })
  .strict();

export const updateExpenseCategoryRequestSchema = z
  .object({
    name: expenseCategoryNameSchema.optional(),
    description: expenseCategoryDescriptionSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one category change.',
  });

export const createExpenseRequestSchema = z
  .object({
    branchId: z.uuid(),
    categoryId: z.uuid(),
    businessDate: businessDateSchema,
    description: expenseDescriptionSchema,
    amount: positiveExpenseAmountSchema,
    method: expensePaymentMethodSchema,
    reference: expenseReferenceSchema.nullable().optional(),
    notes: expenseNotesSchema.nullable().optional(),
  })
  .strict();

export const voidExpenseRequestSchema = z
  .object({
    reason: expenseVoidReasonSchema,
  })
  .strict();

export const expenseVoidSchema = z.object({
  reason: z.string(),
  voidedBy: z.object({ id: z.uuid(), displayName: z.string() }),
  voidedAt: z.iso.datetime(),
});

export const expenseSchema = z.object({
  id: z.uuid(),
  expenseNumber: z.string(),
  businessDate: businessDateSchema,
  branch: saleBranchSummarySchema,
  category: z.object({ id: z.uuid(), name: z.string() }),
  description: z.string(),
  amount: z.string(),
  currency: z.string().length(3),
  method: expensePaymentMethodSchema,
  reference: z.string().nullable(),
  notes: z.string().nullable(),
  status: expenseStatusSchema,
  void: expenseVoidSchema.nullable(),
  createdBy: z.object({ id: z.uuid(), displayName: z.string() }),
  createdAt: z.iso.datetime(),
});

export const expenseListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    branchId: z.uuid().optional(),
    categoryId: z.uuid().optional(),
    method: expensePaymentMethodSchema.optional(),
    status: expenseStatusSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    q: z.string().trim().max(120).optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'The end date must not be before the start date.',
    path: ['to'],
  });

export const expenseSummarySchema = z.object({
  currency: z.string().length(3),
  total: z.string(),
  cashTotal: z.string(),
  count: z.number().int().nonnegative(),
  voidedTotal: z.string(),
  voidedCount: z.number().int().nonnegative(),
});

export const expenseEnvelopeSchema = z.object({
  data: expenseSchema,
});

export const expensesEnvelopeSchema = z.object({
  data: z.array(expenseSchema),
  meta: paginationMetaSchema,
  summary: expenseSummarySchema,
});

export type ExpensePaymentMethod = z.infer<typeof expensePaymentMethodSchema>;
export type ExpenseStatus = z.infer<typeof expenseStatusSchema>;
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;
export type CreateExpenseCategoryRequest = z.infer<typeof createExpenseCategoryRequestSchema>;
export type UpdateExpenseCategoryRequest = z.infer<typeof updateExpenseCategoryRequestSchema>;
export type CreateExpenseRequest = z.infer<typeof createExpenseRequestSchema>;
export type VoidExpenseRequest = z.infer<typeof voidExpenseRequestSchema>;
export type ExpenseVoid = z.infer<typeof expenseVoidSchema>;
export type Expense = z.infer<typeof expenseSchema>;
export type ExpenseListQuery = z.infer<typeof expenseListQuerySchema>;
export type ExpenseSummary = z.infer<typeof expenseSummarySchema>;
