import { z } from 'zod';
import { businessDateSchema } from './reports.js';
import { saleBranchSummarySchema } from './sales.js';

/**
 * A monthly GST period in `YYYY-MM` form. Periods are resolved to UTC instants
 * in the organization's time zone when the summary is computed.
 */
export const gstPeriodSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, 'Use a GST period in YYYY-MM format.');

export const gstPeriodQuerySchema = z
  .object({
    period: gstPeriodSchema,
    branchId: z.uuid().optional(),
  })
  .strict();

export const gstReturnListQuerySchema = z
  .object({
    branchId: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(24),
  })
  .strict();

export const fileGstReturnRequestSchema = z
  .object({
    period: gstPeriodSchema,
    branchId: z.uuid().optional(),
  })
  .strict();

export const gstAmountSummarySchema = z.object({
  taxableAmount: z.string(),
  cgst: z.string(),
  sgst: z.string(),
  igst: z.string(),
  taxAmount: z.string(),
  invoiceValue: z.string(),
});

export const gstPartySummarySchema = gstAmountSummarySchema.extend({
  invoiceCount: z.number().int(),
  creditNoteCount: z.number().int(),
});

export const gstCreditNoteSummarySchema = gstAmountSummarySchema.extend({
  count: z.number().int(),
});

export const gstRateRowSchema = z.object({
  taxRateBps: z.number().int(),
  taxableAmount: z.string(),
  cgst: z.string(),
  sgst: z.string(),
  igst: z.string(),
  taxAmount: z.string(),
});

export const gstHsnRowSchema = z.object({
  hsnCode: z.string().nullable(),
  quantity: z.string(),
  taxableAmount: z.string(),
  cgst: z.string(),
  sgst: z.string(),
  igst: z.string(),
  taxAmount: z.string(),
});

export const gstReturnSnapshotSchema = z.object({
  period: gstPeriodSchema,
  periodStart: businessDateSchema,
  periodEnd: businessDateSchema,
  timezone: z.string(),
  currency: z.string().length(3),
  generatedAt: z.iso.datetime(),
  branch: saleBranchSummarySchema.nullable(),
  invoiceCount: z.number().int(),
  creditNoteCount: z.number().int(),
  totals: gstAmountSummarySchema,
  b2b: gstPartySummarySchema,
  b2c: gstPartySummarySchema,
  creditNotes: gstCreditNoteSummarySchema,
  rates: z.array(gstRateRowSchema),
  hsn: z.array(gstHsnRowSchema),
});

export const gstReturnSummarySchema = z.object({
  id: z.uuid(),
  returnNumber: z.string(),
  period: gstPeriodSchema,
  periodStart: businessDateSchema,
  periodEnd: businessDateSchema,
  currency: z.string().length(3),
  timezone: z.string(),
  branch: saleBranchSummarySchema.nullable(),
  invoiceCount: z.number().int(),
  creditNoteCount: z.number().int(),
  taxableTotal: z.string(),
  cgstTotal: z.string(),
  sgstTotal: z.string(),
  igstTotal: z.string(),
  taxTotal: z.string(),
  invoiceValue: z.string(),
  filedBy: z.object({ id: z.uuid(), displayName: z.string() }),
  filedAt: z.iso.datetime(),
});

export const gstReturnPreviewSchema = gstReturnSnapshotSchema.extend({
  filedReturn: gstReturnSummarySchema.nullable(),
});

export const gstReturnSchema = gstReturnSummarySchema.extend({
  snapshot: gstReturnSnapshotSchema,
});

export const gstReturnPreviewEnvelopeSchema = z.object({
  data: gstReturnPreviewSchema,
});

export const gstReturnsEnvelopeSchema = z.object({
  data: z.array(gstReturnSummarySchema),
});

export const gstReturnEnvelopeSchema = z.object({
  data: gstReturnSchema,
});

export type GstPeriodQuery = z.infer<typeof gstPeriodQuerySchema>;
export type GstReturnListQuery = z.infer<typeof gstReturnListQuerySchema>;
export type FileGstReturnRequest = z.infer<typeof fileGstReturnRequestSchema>;
export type GstAmountSummary = z.infer<typeof gstAmountSummarySchema>;
export type GstPartySummary = z.infer<typeof gstPartySummarySchema>;
export type GstCreditNoteSummary = z.infer<typeof gstCreditNoteSummarySchema>;
export type GstRateRow = z.infer<typeof gstRateRowSchema>;
export type GstHsnRow = z.infer<typeof gstHsnRowSchema>;
export type GstReturnSnapshot = z.infer<typeof gstReturnSnapshotSchema>;
export type GstReturnSummary = z.infer<typeof gstReturnSummarySchema>;
export type GstReturnPreview = z.infer<typeof gstReturnPreviewSchema>;
export type GstReturn = z.infer<typeof gstReturnSchema>;
