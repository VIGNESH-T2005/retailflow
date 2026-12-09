import { z } from 'zod';
import {
  checkoutItemRequestSchema,
  checkoutPaymentRequestSchema,
  paymentMethodSchema,
  saleBranchSummarySchema,
  saleCustomerSummarySchema,
} from './sales.js';
import { saleReturnItemRequestSchema, saleReturnReasonSchema } from './returns.js';

export const saleVoidReasonSchema = z.enum([
  'CUSTOMER_REQUEST',
  'PRICING_ERROR',
  'PAYMENT_ERROR',
  'DUPLICATE',
  'OTHER',
]);

export const createSaleVoidRequestSchema = z
  .object({
    reason: saleVoidReasonSchema,
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const saleVoidRefundSchema = z.object({
  id: z.uuid(),
  method: paymentMethodSchema,
  amount: z.string(),
  reference: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const saleVoidSchema = z.object({
  id: z.uuid(),
  voidNumber: z.string(),
  saleId: z.uuid(),
  invoiceNumber: z.string().nullable(),
  branch: saleBranchSummarySchema,
  customer: saleCustomerSummarySchema.nullable(),
  currency: z.string().length(3),
  subtotal: z.string(),
  discountTotal: z.string(),
  taxTotal: z.string(),
  total: z.string(),
  reason: saleVoidReasonSchema,
  notes: z.string().nullable(),
  refunds: z.array(saleVoidRefundSchema),
  voidedBy: z.object({ id: z.uuid(), displayName: z.string() }),
  completedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});

export const saleVoidEnvelopeSchema = z.object({
  data: saleVoidSchema,
});

export const exchangeSettlementTypeSchema = z.enum(['CUSTOMER_PAYS', 'STORE_REFUNDS', 'EVEN']);

export const createSaleExchangeRequestSchema = z
  .object({
    reason: saleReturnReasonSchema,
    notes: z.string().trim().max(500).optional(),
    returnItems: z
      .array(saleReturnItemRequestSchema)
      .min(1, 'An exchange requires at least one returned item.')
      .max(100),
    items: z
      .array(checkoutItemRequestSchema)
      .min(1, 'An exchange requires at least one replacement item.')
      .max(100),
    payments: z.array(checkoutPaymentRequestSchema).max(10).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    const seenReturnItems = new Set<string>();
    for (const [index, item] of value.returnItems.entries()) {
      if (seenReturnItems.has(item.saleItemId)) {
        context.addIssue({
          code: 'custom',
          path: ['returnItems', index, 'saleItemId'],
          message: 'Each sale item may appear only once in an exchange.',
        });
      }
      seenReturnItems.add(item.saleItemId);
    }

    const seenProducts = new Set<string>();
    for (const [index, item] of value.items.entries()) {
      if (seenProducts.has(item.productId)) {
        context.addIssue({
          code: 'custom',
          path: ['items', index, 'productId'],
          message: 'Each replacement product may appear only once. Increase its quantity instead.',
        });
      }
      seenProducts.add(item.productId);
    }
  });

export const saleExchangeSchema = z.object({
  id: z.uuid(),
  exchangeNumber: z.string(),
  originalSaleId: z.uuid(),
  replacementSaleId: z.uuid(),
  originalInvoiceNumber: z.string().nullable(),
  replacementInvoiceNumber: z.string().nullable(),
  saleReturnId: z.uuid(),
  returnNumber: z.string(),
  creditNoteNumber: z.string().nullable(),
  currency: z.string().length(3),
  returnTotal: z.string(),
  replacementTotal: z.string(),
  customerPaymentTotal: z.string(),
  storeRefundTotal: z.string(),
  settlementType: exchangeSettlementTypeSchema,
  reason: saleReturnReasonSchema,
  notes: z.string().nullable(),
  createdBy: z.object({ id: z.uuid(), displayName: z.string() }),
  completedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});

export const saleExchangeEnvelopeSchema = z.object({
  data: saleExchangeSchema,
});

export const saleExchangesEnvelopeSchema = z.object({
  data: z.array(saleExchangeSchema),
});

export type SaleVoidReason = z.infer<typeof saleVoidReasonSchema>;
export type CreateSaleVoidRequest = z.infer<typeof createSaleVoidRequestSchema>;
export type SaleVoidRefund = z.infer<typeof saleVoidRefundSchema>;
export type SaleVoid = z.infer<typeof saleVoidSchema>;
export type ExchangeSettlementType = z.infer<typeof exchangeSettlementTypeSchema>;
export type CreateSaleExchangeRequest = z.infer<typeof createSaleExchangeRequestSchema>;
export type SaleExchange = z.infer<typeof saleExchangeSchema>;
