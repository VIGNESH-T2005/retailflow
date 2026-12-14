import { z } from 'zod';
import { moneySchema } from './catalog.js';
import { gstSchemeSchema, paymentMethodSchema, saleBranchSummarySchema } from './sales.js';

/**
 * A business date (`YYYY-MM-DD`) in the organization's time zone. Business
 * dates are date-only keys, never instants, so a report never shifts because
 * of a time-zone or daylight-saving boundary.
 */
export const businessDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a business date in YYYY-MM-DD format.')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === (month ?? 1) - 1 &&
      date.getUTCDate() === day
    );
  }, 'Enter a valid calendar date.');

export const dayReportQuerySchema = z
  .object({
    date: businessDateSchema.optional(),
    branchId: z.uuid().optional(),
  })
  .strict();

export const dayCloseListQuerySchema = z
  .object({
    branchId: z.uuid().optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'The end date must not be before the start date.',
    path: ['to'],
  });

export const reportExportQuerySchema = z
  .object({
    from: businessDateSchema,
    to: businessDateSchema,
    branchId: z.uuid().optional(),
  })
  .strict()
  .refine((value) => value.from <= value.to, {
    message: 'The end date must not be before the start date.',
    path: ['to'],
  });

export const reportTenderSchema = z.object({
  method: paymentMethodSchema,
  captured: z.string(),
  refunded: z.string(),
  net: z.string(),
});

export const reportTaxRowSchema = z.object({
  taxRateBps: z.number().int(),
  scheme: gstSchemeSchema,
  taxableAmount: z.string(),
  taxAmount: z.string(),
  cgst: z.string(),
  sgst: z.string(),
  igst: z.string(),
});

export const dayReportExpensesSchema = z.object({
  count: z.number().int(),
  total: z.string(),
  cashTotal: z.string(),
});

export const dayReportSchema = z.object({
  businessDate: businessDateSchema,
  timezone: z.string(),
  currency: z.string().length(3),
  generatedAt: z.iso.datetime(),
  branch: saleBranchSummarySchema.nullable(),
  sales: z.object({
    billCount: z.number().int(),
    itemCount: z.string(),
    grossAmount: z.string(),
    discountTotal: z.string(),
    netAmount: z.string(),
    taxTotal: z.string(),
    total: z.string(),
  }),
  returns: z.object({
    count: z.number().int(),
    total: z.string(),
    taxTotal: z.string(),
    refundTotal: z.string(),
  }),
  voids: z.object({
    count: z.number().int(),
    total: z.string(),
    taxTotal: z.string(),
    refundTotal: z.string(),
  }),
  exchanges: z.object({
    count: z.number().int(),
    returnTotal: z.string(),
    replacementTotal: z.string(),
    customerPaymentTotal: z.string(),
    storeRefundTotal: z.string(),
  }),
  expenses: dayReportExpensesSchema.optional(),
  netSales: z.string(),
  tenders: z.array(reportTenderSchema),
  taxes: z.array(reportTaxRowSchema),
  pendingReturnCount: z.number().int(),
});

export const dayReportEnvelopeSchema = z.object({
  data: dayReportSchema,
});

export const createDayCloseRequestSchema = z
  .object({
    branchId: z.uuid(),
    businessDate: businessDateSchema,
    countedCash: moneySchema,
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const dayCloseSummarySchema = z.object({
  id: z.uuid(),
  closeNumber: z.string(),
  branch: saleBranchSummarySchema,
  businessDate: businessDateSchema,
  currency: z.string().length(3),
  billCount: z.number().int(),
  salesTotal: z.string(),
  returnsTotal: z.string(),
  voidsTotal: z.string(),
  netSales: z.string(),
  expectedCash: z.string(),
  countedCash: z.string(),
  cashVariance: z.string(),
  notes: z.string().nullable(),
  closedBy: z.object({ id: z.uuid(), displayName: z.string() }),
  closedAt: z.iso.datetime(),
});

export const dayCloseSchema = dayCloseSummarySchema.extend({
  report: dayReportSchema,
});

export const dayClosesEnvelopeSchema = z.object({
  data: z.array(dayCloseSummarySchema),
});

export const dayCloseEnvelopeSchema = z.object({
  data: dayCloseSchema,
});

export type BusinessDate = z.infer<typeof businessDateSchema>;
export type DayReportExpenses = z.infer<typeof dayReportExpensesSchema>;
export type DayReportQuery = z.infer<typeof dayReportQuerySchema>;
export type DayReport = z.infer<typeof dayReportSchema>;
export type DayCloseListQuery = z.infer<typeof dayCloseListQuerySchema>;
export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;
export type CreateDayCloseRequest = z.infer<typeof createDayCloseRequestSchema>;
export type DayCloseSummary = z.infer<typeof dayCloseSummarySchema>;
export type DayClose = z.infer<typeof dayCloseSchema>;
