import { z } from 'zod';
import { moneySchema, productUnitSchema, quantitySchema, taxCategorySchema } from './catalog.js';
import { paginationMetaSchema } from './pagination.js';

const MAX_PAGE_SIZE = 100;

export const positiveMoneySchema = moneySchema.refine(
  (value) => !/^0(?:\.0{1,4})?$/.test(value),
  'Amount must be greater than zero.',
);

export const positiveQuantitySchema = quantitySchema.refine(
  (value) => !/^0(?:\.0{1,3})?$/.test(value),
  'Quantity must be greater than zero.',
);

export const basisPointsSchema = z.number().int().min(0).max(10000);
export const gstSchemeSchema = z.enum(['INTRA_STATE', 'INTER_STATE']);

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'Idempotency keys must be at least 8 characters.')
  .max(128, 'Idempotency keys must be at most 128 characters.')
  .regex(/^[A-Za-z0-9._:-]+$/, 'Idempotency keys contain unsupported characters.');

export const paymentMethodSchema = z.enum(['CASH', 'UPI', 'CARD', 'STORE_CREDIT']);
export const paymentStatusSchema = z.enum(['CAPTURED', 'FAILED']);
export const saleStatusSchema = z.enum(['COMPLETED', 'VOIDED']);
export const invoiceStatusSchema = z.enum(['ISSUED', 'VOIDED']);

export const customerNameSchema = z.string().trim().min(2).max(120);
const customerPhoneSchema = z.string().trim().min(3).max(32);
const customerEmailSchema = z.email('Enter a valid email address.').max(254);
const customerGstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(5)
  .max(32)
  .regex(/^[0-9A-Z]+$/, 'GSTIN may contain letters and numbers only.');
const customerAddressSchema = z.string().trim().max(500);

export const createCustomerRequestSchema = z
  .object({
    name: customerNameSchema,
    phone: customerPhoneSchema.optional(),
    email: customerEmailSchema.optional(),
    gstin: customerGstinSchema.optional(),
    address: customerAddressSchema.optional(),
  })
  .strict();

export const updateCustomerRequestSchema = z
  .object({
    name: customerNameSchema.optional(),
    phone: customerPhoneSchema.nullable().optional(),
    email: customerEmailSchema.nullable().optional(),
    gstin: customerGstinSchema.nullable().optional(),
    address: customerAddressSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });

export const customerListQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const customerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  gstin: z.string().nullable(),
  address: z.string().nullable(),
  creditBalance: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const customersEnvelopeSchema = z.object({
  data: z.array(customerSchema),
});

export const customerEnvelopeSchema = z.object({
  data: customerSchema,
});

export const taxSettingSchema = z.object({
  legalName: z.string().nullable(),
  gstin: z.string().nullable(),
  address: z.string().nullable(),
  standardRateBps: z.number().int(),
  reducedRateBps: z.number().int(),
  pricesIncludeTax: z.boolean(),
  gstScheme: gstSchemeSchema,
  invoicePrefix: z.string(),
  updatedAt: z.iso.datetime(),
});

export const updateTaxSettingRequestSchema = z
  .object({
    legalName: z.string().trim().max(200).nullable().optional(),
    gstin: customerGstinSchema.nullable().optional(),
    address: customerAddressSchema.nullable().optional(),
    standardRateBps: basisPointsSchema.optional(),
    reducedRateBps: basisPointsSchema.optional(),
    pricesIncludeTax: z.boolean().optional(),
    gstScheme: gstSchemeSchema.optional(),
    invoicePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .min(1)
      .max(16)
      .regex(/^[A-Z0-9-]+$/, 'Invoice prefix may contain letters, numbers, and hyphens.')
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });

export const taxSettingEnvelopeSchema = z.object({
  data: taxSettingSchema,
});

export const posProductSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  category: z.object({ id: z.uuid(), name: z.string() }),
  sellingPrice: z.string(),
  taxCategory: taxCategorySchema,
  unit: productUnitSchema,
  availableQuantity: z.string(),
});

export const posProductSearchQuerySchema = z
  .object({
    branchId: z.uuid(),
    q: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict();

export const posProductsEnvelopeSchema = z.object({
  data: z.array(posProductSchema),
});

export const posProductEnvelopeSchema = z.object({
  data: posProductSchema,
});

export const checkoutItemRequestSchema = z
  .object({
    productId: z.uuid(),
    quantity: positiveQuantitySchema,
    discount: moneySchema.default('0'),
  })
  .strict();

export const checkoutPaymentRequestSchema = z
  .object({
    method: paymentMethodSchema,
    amount: positiveMoneySchema,
    tenderedAmount: moneySchema.optional(),
    reference: z.string().trim().max(120).optional(),
  })
  .strict()
  .refine((value) => value.method === 'CASH' || value.tenderedAmount === undefined, {
    message: 'Only cash payments may include a tendered amount.',
    path: ['tenderedAmount'],
  });

export const checkoutRequestSchema = z
  .object({
    branchId: z.uuid(),
    customerId: z.uuid().optional(),
    items: z.array(checkoutItemRequestSchema).min(1).max(100),
    payments: z.array(checkoutPaymentRequestSchema).min(1).max(10),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>();
    for (const [index, item] of value.items.entries()) {
      if (seen.has(item.productId)) {
        context.addIssue({
          code: 'custom',
          path: ['items', index, 'productId'],
          message: 'Each product may appear only once. Increase its quantity instead.',
        });
      }
      seen.add(item.productId);
    }

    if (!value.customerId && value.payments.some((payment) => payment.method === 'STORE_CREDIT')) {
      context.addIssue({
        code: 'custom',
        path: ['customerId'],
        message: 'Select a customer before paying with store credit.',
      });
    }
  });

export const saleBranchSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string(),
});

export const saleCustomerSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  gstin: z.string().nullable(),
});

export const saleItemSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  hsnCode: z.string().nullable(),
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
});

export const paymentSchema = z.object({
  id: z.uuid(),
  method: paymentMethodSchema,
  status: paymentStatusSchema,
  amount: z.string(),
  tenderedAmount: z.string().nullable(),
  changeAmount: z.string().nullable(),
  reference: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const invoicePaymentSnapshotSchema = z.object({
  method: paymentMethodSchema,
  amount: z.string(),
  tenderedAmount: z.string().nullable(),
  changeAmount: z.string().nullable(),
  reference: z.string().nullable(),
});

export const invoiceLineSnapshotSchema = z.object({
  name: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  hsnCode: z.string().nullable().optional(),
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
});

export const invoiceSnapshotSchema = z.object({
  invoiceNumber: z.string(),
  issuedAt: z.iso.datetime(),
  currency: z.string().length(3),
  timezone: z.string(),
  gstScheme: gstSchemeSchema.optional(),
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
  items: z.array(invoiceLineSnapshotSchema),
  subtotal: z.string(),
  discountTotal: z.string(),
  taxTotal: z.string(),
  total: z.string(),
  amountPaid: z.string(),
  changeDue: z.string(),
  pricesIncludeTax: z.boolean(),
  payments: z.array(invoicePaymentSnapshotSchema),
  notes: z.string().nullable(),
});

export const invoiceSchema = z.object({
  id: z.uuid(),
  saleId: z.uuid(),
  invoiceNumber: z.string(),
  sequence: z.number().int(),
  status: invoiceStatusSchema,
  currency: z.string().length(3),
  issuedAt: z.iso.datetime(),
  snapshot: invoiceSnapshotSchema,
});

export const saleSchema = z.object({
  id: z.uuid(),
  status: saleStatusSchema,
  branch: saleBranchSummarySchema,
  customer: saleCustomerSummarySchema.nullable(),
  currency: z.string().length(3),
  subtotal: z.string(),
  discountTotal: z.string(),
  taxTotal: z.string(),
  total: z.string(),
  amountPaid: z.string(),
  changeDue: z.string(),
  pricesIncludeTax: z.boolean(),
  notes: z.string().nullable(),
  items: z.array(saleItemSchema),
  payments: z.array(paymentSchema),
  invoice: invoiceSchema.nullable(),
  createdBy: z.object({ id: z.uuid(), displayName: z.string() }),
  completedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});

export const saleEnvelopeSchema = z.object({
  data: saleSchema,
});

export const salesListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    branchId: z.uuid().optional(),
    customerId: z.uuid().optional(),
  })
  .strict();

export const salesEnvelopeSchema = z.object({
  data: z.array(saleSchema),
  meta: paginationMetaSchema,
});

export const invoiceEnvelopeSchema = z.object({
  data: invoiceSchema,
});

export type Customer = z.infer<typeof customerSchema>;
export type CreateCustomerRequest = z.infer<typeof createCustomerRequestSchema>;
export type UpdateCustomerRequest = z.infer<typeof updateCustomerRequestSchema>;
export type CustomerListQuery = z.infer<typeof customerListQuerySchema>;
export type GstScheme = z.infer<typeof gstSchemeSchema>;
export type TaxSetting = z.infer<typeof taxSettingSchema>;
export type UpdateTaxSettingRequest = z.infer<typeof updateTaxSettingRequestSchema>;
export type PosProduct = z.infer<typeof posProductSchema>;
export type PosProductSearchQuery = z.infer<typeof posProductSearchQuerySchema>;
export type CheckoutItemRequest = z.infer<typeof checkoutItemRequestSchema>;
export type CheckoutPaymentRequest = z.infer<typeof checkoutPaymentRequestSchema>;
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;
export type SaleStatus = z.infer<typeof saleStatusSchema>;
export type SaleItem = z.infer<typeof saleItemSchema>;
export type Payment = z.infer<typeof paymentSchema>;
export type Invoice = z.infer<typeof invoiceSchema>;
export type InvoiceSnapshot = z.infer<typeof invoiceSnapshotSchema>;
export type Sale = z.infer<typeof saleSchema>;
export type SalesListQuery = z.infer<typeof salesListQuerySchema>;
