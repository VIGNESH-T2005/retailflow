import { z } from 'zod';
import { moneySchema } from './catalog.js';
import { paginationMetaSchema } from './pagination.js';
import { purchaseOrderSupplierSummarySchema } from './purchasing.js';

const MAX_PAGE_SIZE = 100;

export const supplierPaymentMethodSchema = z.enum([
  'CASH',
  'UPI',
  'BANK_TRANSFER',
  'CHEQUE',
  'CARD',
]);
export const supplierPaymentStatusSchema = z.enum(['RECORDED', 'VOIDED']);
export const payableStatusSchema = z.enum(['OPEN', 'PARTIALLY_PAID', 'OVERDUE', 'PAID']);
export const payableFilterSchema = z.enum(['OUTSTANDING', 'OVERDUE', 'PAID']);

const positivePaymentAmountSchema = moneySchema.refine(
  (value) => !/^0(?:\.0{1,4})?$/.test(value),
  'Payment amount must be greater than zero.',
);

const paymentReferenceSchema = z.string().trim().max(120);
const paymentNotesSchema = z.string().trim().max(500);
const paymentVoidReasonSchema = z
  .string()
  .trim()
  .min(3, 'Provide a reason for voiding this payment.')
  .max(500);

export const supplierPaymentAllocationRequestSchema = z
  .object({
    supplierInvoiceId: z.uuid(),
    amount: positivePaymentAmountSchema,
  })
  .strict();

export const recordSupplierPaymentRequestSchema = z
  .object({
    supplierId: z.uuid(),
    paymentDate: z.iso.date(),
    method: supplierPaymentMethodSchema,
    reference: paymentReferenceSchema.nullable().optional(),
    notes: paymentNotesSchema.nullable().optional(),
    allocations: z
      .array(supplierPaymentAllocationRequestSchema)
      .min(1, 'A supplier payment requires at least one invoice allocation.')
      .max(50),
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>();
    for (const [index, allocation] of value.allocations.entries()) {
      if (seen.has(allocation.supplierInvoiceId)) {
        context.addIssue({
          code: 'custom',
          path: ['allocations', index, 'supplierInvoiceId'],
          message: 'Each supplier invoice may appear only once on a payment.',
        });
      }
      seen.add(allocation.supplierInvoiceId);
    }
  });

export const voidSupplierPaymentRequestSchema = z
  .object({
    reason: paymentVoidReasonSchema,
  })
  .strict();

export const supplierPaymentAllocationSchema = z.object({
  id: z.uuid(),
  supplierInvoiceId: z.uuid(),
  supplierInvoiceNumber: z.string(),
  invoiceTotal: z.string(),
  invoiceDueDate: z.iso.date().nullable(),
  amount: z.string(),
});

export const supplierPaymentVoidSchema = z.object({
  reason: z.string(),
  voidedBy: z.object({ id: z.uuid(), displayName: z.string() }),
  voidedAt: z.iso.datetime(),
});

export const supplierPaymentSchema = z.object({
  id: z.uuid(),
  paymentNumber: z.string(),
  supplier: purchaseOrderSupplierSummarySchema,
  currency: z.string().length(3),
  paymentDate: z.iso.date(),
  method: supplierPaymentMethodSchema,
  reference: z.string().nullable(),
  notes: z.string().nullable(),
  amount: z.string(),
  status: supplierPaymentStatusSchema,
  allocations: z.array(supplierPaymentAllocationSchema),
  void: supplierPaymentVoidSchema.nullable(),
  createdBy: z.object({ id: z.uuid(), displayName: z.string() }),
  createdAt: z.iso.datetime(),
});

export const supplierPaymentListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    supplierId: z.uuid().optional(),
    supplierInvoiceId: z.uuid().optional(),
    status: supplierPaymentStatusSchema.optional(),
  })
  .strict();

export const supplierPaymentEnvelopeSchema = z.object({
  data: supplierPaymentSchema,
});

export const supplierPaymentsEnvelopeSchema = z.object({
  data: z.array(supplierPaymentSchema),
  meta: paginationMetaSchema,
});

export const payableSchema = z.object({
  supplierInvoiceId: z.uuid(),
  supplierInvoiceNumber: z.string(),
  purchaseOrderId: z.uuid(),
  supplier: purchaseOrderSupplierSummarySchema,
  currency: z.string().length(3),
  invoiceDate: z.iso.date(),
  dueDate: z.iso.date().nullable(),
  total: z.string(),
  amountPaid: z.string(),
  balanceDue: z.string(),
  status: payableStatusSchema,
  daysOverdue: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
});

export const payablesSummarySchema = z.object({
  currency: z.string().length(3),
  outstanding: z.string(),
  overdue: z.string(),
  paid: z.string(),
  invoiceCount: z.number().int().nonnegative(),
  overdueCount: z.number().int().nonnegative(),
});

export const payablesEnvelopeSchema = z.object({
  data: z.array(payableSchema),
  meta: paginationMetaSchema,
  summary: payablesSummarySchema,
});

export const payableListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    supplierId: z.uuid().optional(),
    status: payableFilterSchema.optional(),
    q: z.string().trim().max(120).optional(),
  })
  .strict();

export type SupplierPaymentMethod = z.infer<typeof supplierPaymentMethodSchema>;
export type SupplierPaymentStatus = z.infer<typeof supplierPaymentStatusSchema>;
export type PayableStatus = z.infer<typeof payableStatusSchema>;
export type PayableFilter = z.infer<typeof payableFilterSchema>;
export type SupplierPaymentAllocationRequest = z.infer<
  typeof supplierPaymentAllocationRequestSchema
>;
export type RecordSupplierPaymentRequest = z.infer<typeof recordSupplierPaymentRequestSchema>;
export type VoidSupplierPaymentRequest = z.infer<typeof voidSupplierPaymentRequestSchema>;
export type SupplierPaymentAllocation = z.infer<typeof supplierPaymentAllocationSchema>;
export type SupplierPaymentVoid = z.infer<typeof supplierPaymentVoidSchema>;
export type SupplierPayment = z.infer<typeof supplierPaymentSchema>;
export type SupplierPaymentListQuery = z.infer<typeof supplierPaymentListQuerySchema>;
export type Payable = z.infer<typeof payableSchema>;
export type PayablesSummary = z.infer<typeof payablesSummarySchema>;
export type PayableListQuery = z.infer<typeof payableListQuerySchema>;
