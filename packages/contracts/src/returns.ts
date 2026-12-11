import { z } from 'zod';
import { productUnitSchema, taxCategorySchema } from './catalog.js';
import { paginationMetaSchema } from './pagination.js';
import {
  gstSchemeSchema,
  invoiceLineSnapshotSchema,
  paymentMethodSchema,
  positiveQuantitySchema,
  saleBranchSummarySchema,
  saleCustomerSummarySchema,
  saleStatusSchema,
} from './sales.js';

const MAX_PAGE_SIZE = 100;

export const saleReturnStatusSchema = z.enum(['PENDING_APPROVAL', 'COMPLETED', 'REJECTED']);
export const returnDispositionSchema = z.enum(['RESTOCK', 'WRITE_OFF']);
export const returnRefundDestinationSchema = z.enum(['ORIGINAL', 'STORE_CREDIT']);
export const saleReturnReasonSchema = z.enum([
  'DAMAGED',
  'EXPIRED',
  'WRONG_ITEM',
  'CHANGED_MIND',
  'QUALITY',
  'OTHER',
]);

export const saleReturnItemRequestSchema = z
  .object({
    saleItemId: z.uuid(),
    quantity: positiveQuantitySchema,
    disposition: returnDispositionSchema,
  })
  .strict();

export const createSaleReturnRequestSchema = z
  .object({
    reason: saleReturnReasonSchema,
    refundDestination: returnRefundDestinationSchema.default('ORIGINAL'),
    notes: z.string().trim().max(500).optional(),
    items: z
      .array(saleReturnItemRequestSchema)
      .min(1, 'A return requires at least one item.')
      .max(100),
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>();
    for (const [index, item] of value.items.entries()) {
      if (seen.has(item.saleItemId)) {
        context.addIssue({
          code: 'custom',
          path: ['items', index, 'saleItemId'],
          message: 'Each sale item may appear only once in a return.',
        });
      }
      seen.add(item.saleItemId);
    }
  });

export const rejectSaleReturnRequestSchema = z
  .object({
    reason: z.string().trim().min(3, 'A rejection reason is required.').max(500),
  })
  .strict();

export const saleReturnItemSchema = z.object({
  id: z.uuid(),
  saleItemId: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  unit: productUnitSchema,
  quantity: z.string(),
  unitPrice: z.string(),
  grossAmount: z.string(),
  discountAmount: z.string(),
  netAmount: z.string(),
  taxCategory: taxCategorySchema,
  taxRateBps: z.number().int(),
  taxAmount: z.string(),
  lineTotal: z.string(),
  disposition: returnDispositionSchema,
});

export const saleRefundSchema = z.object({
  id: z.uuid(),
  method: paymentMethodSchema,
  amount: z.string(),
  reference: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const creditNoteSummarySchema = z.object({
  id: z.uuid(),
  creditNoteNumber: z.string(),
  issuedAt: z.iso.datetime(),
});

export const saleReturnSchema = z.object({
  id: z.uuid(),
  returnNumber: z.string(),
  status: saleReturnStatusSchema,
  saleId: z.uuid(),
  invoiceNumber: z.string().nullable(),
  branch: saleBranchSummarySchema,
  customer: saleCustomerSummarySchema.nullable(),
  currency: z.string().length(3),
  subtotal: z.string(),
  discountTotal: z.string(),
  taxTotal: z.string(),
  total: z.string(),
  reason: saleReturnReasonSchema,
  refundDestination: returnRefundDestinationSchema,
  notes: z.string().nullable(),
  items: z.array(saleReturnItemSchema),
  refunds: z.array(saleRefundSchema),
  creditNote: creditNoteSummarySchema.nullable(),
  requestedBy: z.object({ id: z.uuid(), displayName: z.string() }),
  decidedBy: z.object({ id: z.uuid(), displayName: z.string() }).nullable(),
  completedAt: z.iso.datetime().nullable(),
  rejectedAt: z.iso.datetime().nullable(),
  rejectionReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const saleReturnsEnvelopeSchema = z.object({
  data: z.array(saleReturnSchema),
  meta: paginationMetaSchema,
});

export const saleReturnEnvelopeSchema = z.object({
  data: saleReturnSchema,
});

export const saleReturnListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    saleId: z.uuid().optional(),
    status: saleReturnStatusSchema.optional(),
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
  })
  .strict()
  .refine(
    (value) =>
      !value.from || !value.to || new Date(value.from).getTime() <= new Date(value.to).getTime(),
    { message: 'The start of the range must not be after the end.', path: ['from'] },
  );

export const returnableSaleItemSchema = z.object({
  saleItemId: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  unit: productUnitSchema,
  soldQuantity: z.string(),
  returnedQuantity: z.string(),
  pendingQuantity: z.string(),
  returnableQuantity: z.string(),
  unitPrice: z.string(),
  lineTotal: z.string(),
  taxCategory: taxCategorySchema,
  taxRateBps: z.number().int(),
  refundedAmount: z.string(),
  refundableAmount: z.string(),
});

export const saleReturnableSaleSchema = z.object({
  id: z.uuid(),
  invoiceNumber: z.string().nullable(),
  status: saleStatusSchema,
  currency: z.string().length(3),
  total: z.string(),
  refundedTotal: z.string(),
  refundableTotal: z.string(),
  completedAt: z.iso.datetime(),
  branch: saleBranchSummarySchema,
  customer: saleCustomerSummarySchema.nullable(),
});

export const saleReturnableSchema = z.object({
  sale: saleReturnableSaleSchema,
  items: z.array(returnableSaleItemSchema),
  returns: z.array(saleReturnSchema),
});

export const saleReturnableEnvelopeSchema = z.object({
  data: saleReturnableSchema,
});

export const creditNoteSnapshotItemSchema = invoiceLineSnapshotSchema.extend({
  saleItemId: z.uuid(),
  disposition: returnDispositionSchema,
});

export const creditNoteSnapshotSchema = z.object({
  creditNoteNumber: z.string(),
  issuedAt: z.iso.datetime(),
  currency: z.string().length(3),
  timezone: z.string(),
  gstScheme: gstSchemeSchema.optional(),
  invoiceNumber: z.string().nullable(),
  invoiceIssuedAt: z.iso.datetime().nullable(),
  saleId: z.uuid(),
  returnId: z.uuid(),
  returnNumber: z.string(),
  reason: saleReturnReasonSchema,
  seller: z.object({
    legalName: z.string().nullable(),
    gstin: z.string().nullable(),
    address: z.string().nullable(),
  }),
  customer: z
    .object({
      name: z.string(),
      phone: z.string().nullable(),
      email: z.string().nullable(),
      gstin: z.string().nullable(),
      address: z.string().nullable(),
    })
    .nullable(),
  items: z.array(creditNoteSnapshotItemSchema),
  subtotal: z.string(),
  discountTotal: z.string(),
  taxTotal: z.string(),
  total: z.string(),
  pricesIncludeTax: z.boolean(),
  refunds: z.array(
    z.object({
      method: paymentMethodSchema,
      amount: z.string(),
      reference: z.string().nullable(),
    }),
  ),
  notes: z.string().nullable(),
});

export const creditNoteSchema = z.object({
  id: z.uuid(),
  saleId: z.uuid(),
  saleReturnId: z.uuid(),
  creditNoteNumber: z.string(),
  sequence: z.number().int(),
  status: z.enum(['ISSUED']),
  currency: z.string().length(3),
  issuedAt: z.iso.datetime(),
  snapshot: creditNoteSnapshotSchema,
});

export const creditNoteEnvelopeSchema = z.object({
  data: creditNoteSchema,
});

export type SaleReturnStatus = z.infer<typeof saleReturnStatusSchema>;
export type ReturnDisposition = z.infer<typeof returnDispositionSchema>;
export type ReturnRefundDestination = z.infer<typeof returnRefundDestinationSchema>;
export type SaleReturnReason = z.infer<typeof saleReturnReasonSchema>;
export type SaleReturnItemRequest = z.infer<typeof saleReturnItemRequestSchema>;
export type CreateSaleReturnRequest = z.infer<typeof createSaleReturnRequestSchema>;
export type RejectSaleReturnRequest = z.infer<typeof rejectSaleReturnRequestSchema>;
export type SaleReturnItem = z.infer<typeof saleReturnItemSchema>;
export type SaleRefund = z.infer<typeof saleRefundSchema>;
export type CreditNoteSummary = z.infer<typeof creditNoteSummarySchema>;
export type SaleReturn = z.infer<typeof saleReturnSchema>;
export type SaleReturnListQuery = z.infer<typeof saleReturnListQuerySchema>;
export type ReturnableSaleItem = z.infer<typeof returnableSaleItemSchema>;
export type SaleReturnable = z.infer<typeof saleReturnableSchema>;
export type CreditNoteSnapshotItem = z.infer<typeof creditNoteSnapshotItemSchema>;
export type CreditNoteSnapshot = z.infer<typeof creditNoteSnapshotSchema>;
export type CreditNote = z.infer<typeof creditNoteSchema>;
