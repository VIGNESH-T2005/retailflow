import { z } from 'zod';
import { moneySchema, productUnitSchema, quantitySchema, taxCategorySchema } from './catalog.js';
import { paginationMetaSchema } from './pagination.js';

const MAX_PAGE_SIZE = 100;

export const supplierStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']);
export const purchaseOrderStatusSchema = z.enum([
  'DRAFT',
  'ORDERED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
]);
export const purchaseReturnReasonSchema = z.enum([
  'DAMAGED',
  'EXPIRED',
  'WRONG_ITEM',
  'EXCESS',
  'QUALITY',
  'OTHER',
]);

const positivePurchaseQuantitySchema = quantitySchema.refine(
  (value) => !/^0(?:\.0{1,3})?$/.test(value),
  'Quantity must be greater than zero.',
);

const supplierNameSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\s+/g, ' '))
  .pipe(z.string().min(2, 'Supplier name must be at least 2 characters.').max(120));

const supplierContactSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\s+/g, ' '))
  .pipe(z.string().min(2).max(120));

const supplierPhoneSchema = z.string().trim().min(3).max(32);
const supplierEmailSchema = z.email('Enter a valid email address.').max(254);
const supplierGstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(5)
  .max(32)
  .regex(/^[0-9A-Z]+$/, 'GSTIN may contain letters and numbers only.');
const supplierAddressSchema = z.string().trim().max(500);
const supplierNotesSchema = z.string().trim().max(500);
const paymentTermsDaysSchema = z.number().int().min(0).max(365);
const supplierInvoiceNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, 'Supplier invoice number is required.')
  .max(64)
  .regex(/^[A-Z0-9][A-Z0-9._/-]*$/, 'Supplier invoice number contains unsupported characters.');

export const createSupplierRequestSchema = z
  .object({
    name: supplierNameSchema,
    contactName: supplierContactSchema.nullable().optional(),
    phone: supplierPhoneSchema.nullable().optional(),
    email: supplierEmailSchema.nullable().optional(),
    gstin: supplierGstinSchema.nullable().optional(),
    address: supplierAddressSchema.nullable().optional(),
    paymentTermsDays: paymentTermsDaysSchema.default(30),
    notes: supplierNotesSchema.nullable().optional(),
    status: supplierStatusSchema.default('ACTIVE'),
  })
  .strict();

export const updateSupplierRequestSchema = z
  .object({
    name: supplierNameSchema.optional(),
    contactName: supplierContactSchema.nullable().optional(),
    phone: supplierPhoneSchema.nullable().optional(),
    email: supplierEmailSchema.nullable().optional(),
    gstin: supplierGstinSchema.nullable().optional(),
    address: supplierAddressSchema.nullable().optional(),
    paymentTermsDays: paymentTermsDaysSchema.optional(),
    notes: supplierNotesSchema.nullable().optional(),
    status: supplierStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });

export const supplierListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    q: z.string().trim().max(120).optional(),
    status: supplierStatusSchema.optional(),
  })
  .strict();

export const supplierSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status: supplierStatusSchema,
});

export const supplierSchema = supplierSummarySchema.extend({
  contactName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  gstin: z.string().nullable(),
  address: z.string().nullable(),
  paymentTermsDays: z.number().int(),
  notes: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const suppliersEnvelopeSchema = z.object({
  data: z.array(supplierSchema),
  meta: paginationMetaSchema,
});

export const supplierEnvelopeSchema = z.object({
  data: supplierSchema,
});

export const purchaseOrderItemInputSchema = z
  .object({
    productId: z.uuid(),
    quantity: positivePurchaseQuantitySchema,
    unitCost: moneySchema.optional(),
  })
  .strict();

const purchaseOrderItemsInputSchema = z
  .array(purchaseOrderItemInputSchema)
  .min(1, 'A purchase order requires at least one item.')
  .max(100)
  .superRefine((items, context) => {
    const seen = new Set<string>();
    for (const [index, item] of items.entries()) {
      if (seen.has(item.productId)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'productId'],
          message: 'Each product may appear only once. Increase its quantity instead.',
        });
      }
      seen.add(item.productId);
    }
  });

export const createPurchaseOrderRequestSchema = z
  .object({
    branchId: z.uuid(),
    supplierId: z.uuid(),
    expectedDate: z.iso.date().optional(),
    notes: supplierNotesSchema.optional(),
    items: purchaseOrderItemsInputSchema,
  })
  .strict();

export const updatePurchaseOrderRequestSchema = z
  .object({
    branchId: z.uuid().optional(),
    supplierId: z.uuid().optional(),
    expectedDate: z.iso.date().nullable().optional(),
    notes: supplierNotesSchema.nullable().optional(),
    items: purchaseOrderItemsInputSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });

export const purchaseOrderListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    q: z.string().trim().max(120).optional(),
    supplierId: z.uuid().optional(),
    branchId: z.uuid().optional(),
    status: purchaseOrderStatusSchema.optional(),
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
  })
  .strict()
  .refine(
    (value) =>
      !value.from || !value.to || new Date(value.from).getTime() <= new Date(value.to).getTime(),
    {
      message: 'The start of the range must not be after the end.',
      path: ['from'],
    },
  );

export const purchaseReceiptItemRequestSchema = z
  .object({
    purchaseOrderItemId: z.uuid(),
    quantity: positivePurchaseQuantitySchema,
  })
  .strict();

export const createPurchaseReceiptRequestSchema = z
  .object({
    items: z
      .array(purchaseReceiptItemRequestSchema)
      .min(1, 'A goods receipt requires at least one item.')
      .max(100),
    note: supplierNotesSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>();
    for (const [index, item] of value.items.entries()) {
      if (seen.has(item.purchaseOrderItemId)) {
        context.addIssue({
          code: 'custom',
          path: ['items', index, 'purchaseOrderItemId'],
          message: 'Each purchase order item may appear only once in a receipt.',
        });
      }
      seen.add(item.purchaseOrderItemId);
    }
  });

export const supplierInvoiceItemRequestSchema = z
  .object({
    purchaseOrderItemId: z.uuid(),
    quantity: positivePurchaseQuantitySchema,
  })
  .strict();

export const createSupplierInvoiceRequestSchema = z
  .object({
    supplierInvoiceNumber: supplierInvoiceNumberSchema,
    invoiceDate: z.iso.date(),
    dueDate: z.iso.date().optional(),
    notes: supplierNotesSchema.optional(),
    items: z
      .array(supplierInvoiceItemRequestSchema)
      .min(1, 'A supplier invoice requires at least one item.')
      .max(100),
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>();
    for (const [index, item] of value.items.entries()) {
      if (seen.has(item.purchaseOrderItemId)) {
        context.addIssue({
          code: 'custom',
          path: ['items', index, 'purchaseOrderItemId'],
          message: 'Each purchase order item may appear only once on an invoice.',
        });
      }
      seen.add(item.purchaseOrderItemId);
    }

    if (value.dueDate && value.dueDate < value.invoiceDate) {
      context.addIssue({
        code: 'custom',
        path: ['dueDate'],
        message: 'The due date must not be before the invoice date.',
      });
    }
  });

export const purchaseReturnItemRequestSchema = z
  .object({
    purchaseOrderItemId: z.uuid(),
    quantity: positivePurchaseQuantitySchema,
  })
  .strict();

export const createPurchaseReturnRequestSchema = z
  .object({
    reason: purchaseReturnReasonSchema,
    note: supplierNotesSchema.optional(),
    items: z
      .array(purchaseReturnItemRequestSchema)
      .min(1, 'A purchase return requires at least one item.')
      .max(100),
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>();
    for (const [index, item] of value.items.entries()) {
      if (seen.has(item.purchaseOrderItemId)) {
        context.addIssue({
          code: 'custom',
          path: ['items', index, 'purchaseOrderItemId'],
          message: 'Each purchase order item may appear only once in a return.',
        });
      }
      seen.add(item.purchaseOrderItemId);
    }
  });

export const purchaseOrderSupplierSummarySchema = supplierSummarySchema;
export const purchaseOrderBranchSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string(),
});

export const purchaseOrderItemSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  unit: productUnitSchema,
  quantityOrdered: z.string(),
  quantityReceived: z.string(),
  quantityReturned: z.string(),
  quantityOutstanding: z.string(),
  quantityReturnable: z.string(),
  unitCost: z.string(),
  taxCategory: taxCategorySchema,
  taxRateBps: z.number().int(),
  taxAmount: z.string(),
  lineTotal: z.string(),
});

export const purchaseReceiptItemSchema = z.object({
  id: z.uuid(),
  purchaseOrderItemId: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  unit: productUnitSchema,
  quantity: z.string(),
  unitCost: z.string(),
});

export const purchaseReceiptSchema = z.object({
  id: z.uuid(),
  receiptNumber: z.string(),
  purchaseOrderId: z.uuid(),
  supplier: purchaseOrderSupplierSummarySchema,
  branch: purchaseOrderBranchSummarySchema,
  note: z.string().nullable(),
  items: z.array(purchaseReceiptItemSchema),
  receivedBy: z.object({ id: z.uuid(), displayName: z.string() }),
  receivedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});

export const supplierInvoiceItemSchema = z.object({
  id: z.uuid(),
  purchaseOrderItemId: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  unit: productUnitSchema,
  quantity: z.string(),
  unitCost: z.string(),
  taxRateBps: z.number().int(),
  taxAmount: z.string(),
  lineTotal: z.string(),
});

export const supplierInvoiceSchema = z.object({
  id: z.uuid(),
  supplierInvoiceNumber: z.string(),
  purchaseOrderId: z.uuid(),
  supplier: purchaseOrderSupplierSummarySchema,
  currency: z.string().length(3),
  invoiceDate: z.iso.date(),
  dueDate: z.iso.date().nullable(),
  subtotal: z.string(),
  taxTotal: z.string(),
  total: z.string(),
  notes: z.string().nullable(),
  items: z.array(supplierInvoiceItemSchema),
  createdBy: z.object({ id: z.uuid(), displayName: z.string() }),
  createdAt: z.iso.datetime(),
});

export const purchaseReturnItemSchema = z.object({
  id: z.uuid(),
  purchaseOrderItemId: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  unit: productUnitSchema,
  quantity: z.string(),
  unitCost: z.string(),
});

export const purchaseReturnSchema = z.object({
  id: z.uuid(),
  returnNumber: z.string(),
  purchaseOrderId: z.uuid(),
  supplier: purchaseOrderSupplierSummarySchema,
  branch: purchaseOrderBranchSummarySchema,
  reason: purchaseReturnReasonSchema,
  note: z.string().nullable(),
  items: z.array(purchaseReturnItemSchema),
  createdBy: z.object({ id: z.uuid(), displayName: z.string() }),
  returnedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});

export const purchaseOrderSummarySchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: purchaseOrderStatusSchema,
  supplier: purchaseOrderSupplierSummarySchema,
  branch: purchaseOrderBranchSummarySchema,
  currency: z.string().length(3),
  subtotal: z.string(),
  taxTotal: z.string(),
  total: z.string(),
  expectedDate: z.iso.date().nullable(),
  notes: z.string().nullable(),
  orderedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  createdBy: z.object({ id: z.uuid(), displayName: z.string() }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const purchaseOrderSchema = purchaseOrderSummarySchema.extend({
  items: z.array(purchaseOrderItemSchema),
  receipts: z.array(purchaseReceiptSchema),
  invoices: z.array(supplierInvoiceSchema),
  returns: z.array(purchaseReturnSchema),
});

export const purchaseOrdersEnvelopeSchema = z.object({
  data: z.array(purchaseOrderSummarySchema),
  meta: paginationMetaSchema,
});

export const purchaseOrderEnvelopeSchema = z.object({
  data: purchaseOrderSchema,
});

export const purchaseReceiptsEnvelopeSchema = z.object({
  data: z.array(purchaseReceiptSchema),
});

export const purchaseReceiptEnvelopeSchema = z.object({
  data: purchaseReceiptSchema,
});

export const supplierInvoicesEnvelopeSchema = z.object({
  data: z.array(supplierInvoiceSchema),
  meta: paginationMetaSchema,
});

export const supplierInvoiceEnvelopeSchema = z.object({
  data: supplierInvoiceSchema,
});

export const purchaseReturnsEnvelopeSchema = z.object({
  data: z.array(purchaseReturnSchema),
  meta: paginationMetaSchema,
});

export const purchaseReturnEnvelopeSchema = z.object({
  data: purchaseReturnSchema,
});

export const supplierInvoiceListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    supplierId: z.uuid().optional(),
    purchaseOrderId: z.uuid().optional(),
  })
  .strict();

export const purchaseReturnListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    supplierId: z.uuid().optional(),
    purchaseOrderId: z.uuid().optional(),
  })
  .strict();

export type SupplierStatus = z.infer<typeof supplierStatusSchema>;
export type PurchaseOrderStatus = z.infer<typeof purchaseOrderStatusSchema>;
export type PurchaseReturnReason = z.infer<typeof purchaseReturnReasonSchema>;
export type CreateSupplierRequest = z.infer<typeof createSupplierRequestSchema>;
export type UpdateSupplierRequest = z.infer<typeof updateSupplierRequestSchema>;
export type SupplierListQuery = z.infer<typeof supplierListQuerySchema>;
export type SupplierSummary = z.infer<typeof supplierSummarySchema>;
export type Supplier = z.infer<typeof supplierSchema>;
export type PurchaseOrderItemInput = z.infer<typeof purchaseOrderItemInputSchema>;
export type CreatePurchaseOrderRequest = z.infer<typeof createPurchaseOrderRequestSchema>;
export type UpdatePurchaseOrderRequest = z.infer<typeof updatePurchaseOrderRequestSchema>;
export type PurchaseOrderListQuery = z.infer<typeof purchaseOrderListQuerySchema>;
export type CreatePurchaseReceiptRequest = z.infer<typeof createPurchaseReceiptRequestSchema>;
export type CreateSupplierInvoiceRequest = z.infer<typeof createSupplierInvoiceRequestSchema>;
export type CreatePurchaseReturnRequest = z.infer<typeof createPurchaseReturnRequestSchema>;
export type PurchaseOrderItem = z.infer<typeof purchaseOrderItemSchema>;
export type PurchaseReceipt = z.infer<typeof purchaseReceiptSchema>;
export type SupplierInvoice = z.infer<typeof supplierInvoiceSchema>;
export type PurchaseReturn = z.infer<typeof purchaseReturnSchema>;
export type PurchaseOrderSummary = z.infer<typeof purchaseOrderSummarySchema>;
export type PurchaseOrder = z.infer<typeof purchaseOrderSchema>;
export type SupplierInvoiceListQuery = z.infer<typeof supplierInvoiceListQuerySchema>;
export type PurchaseReturnListQuery = z.infer<typeof purchaseReturnListQuerySchema>;
