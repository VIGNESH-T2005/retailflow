import { z } from 'zod';
import { saleBranchSummarySchema } from './sales.js';

export const customerCreditEntryTypeSchema = z.enum(['ISSUE', 'REDEEM', 'RESTORE']);

export const customerCreditEntrySchema = z.object({
  id: z.uuid(),
  type: customerCreditEntryTypeSchema,
  amount: z.string(),
  balanceAfter: z.string(),
  branch: saleBranchSummarySchema,
  saleId: z.uuid().nullable(),
  saleReturnId: z.uuid().nullable(),
  paymentId: z.uuid().nullable(),
  note: z.string().nullable(),
  createdBy: z.object({ id: z.uuid(), displayName: z.string() }),
  createdAt: z.iso.datetime(),
});

export const customerCreditSchema = z.object({
  customerId: z.uuid(),
  customerName: z.string(),
  currency: z.string().length(3),
  balance: z.string(),
  entries: z.array(customerCreditEntrySchema),
});

export const customerCreditEnvelopeSchema = z.object({
  data: customerCreditSchema,
});

export type CustomerCreditEntryType = z.infer<typeof customerCreditEntryTypeSchema>;
export type CustomerCreditEntry = z.infer<typeof customerCreditEntrySchema>;
export type CustomerCredit = z.infer<typeof customerCreditSchema>;
