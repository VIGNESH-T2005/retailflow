import { z } from 'zod';
import { inventoryBranchSummarySchema } from './inventory.js';
import { paginationMetaSchema } from './pagination.js';
import { productUnitSchema, quantitySchema } from './catalog.js';

const MAX_PAGE_SIZE = 100;
const MAX_TRANSFER_ITEMS = 50;

export const stockTransferStatusSchema = z.enum(['DRAFT', 'DISPATCHED', 'RECEIVED', 'CANCELLED']);

export const stockTransferActorSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
});

const positiveTransferQuantitySchema = quantitySchema.refine(
  (value) => !/^0(?:\.0{1,3})?$/.test(value),
  'Transfer quantity must be greater than zero.',
);

export const createStockTransferItemRequestSchema = z
  .object({
    productId: z.uuid(),
    quantity: positiveTransferQuantitySchema,
  })
  .strict();

export const createStockTransferRequestSchema = z
  .object({
    fromBranchId: z.uuid(),
    toBranchId: z.uuid(),
    note: z.string().trim().max(500).optional(),
    items: z.array(createStockTransferItemRequestSchema).min(1).max(MAX_TRANSFER_ITEMS),
  })
  .strict()
  .refine((value) => value.fromBranchId !== value.toBranchId, {
    message: 'Choose two different branches for a transfer.',
    path: ['toBranchId'],
  })
  .refine(
    (value) => new Set(value.items.map((item) => item.productId)).size === value.items.length,
    {
      message: 'Each product can appear only once on a transfer.',
      path: ['items'],
    },
  );

export const stockTransferListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    status: stockTransferStatusSchema.optional(),
    branchId: z.uuid().optional(),
    q: z.string().trim().max(120).optional(),
  })
  .strict();

export const stockTransferItemSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  unit: productUnitSchema,
  quantity: z.string(),
});

export const stockTransferSummarySchema = z.object({
  id: z.uuid(),
  transferNumber: z.string(),
  status: stockTransferStatusSchema,
  fromBranch: inventoryBranchSummarySchema,
  toBranch: inventoryBranchSummarySchema,
  note: z.string().nullable(),
  itemCount: z.number().int().positive(),
  totalQuantity: z.string(),
  createdBy: stockTransferActorSchema.nullable(),
  dispatchedBy: stockTransferActorSchema.nullable(),
  receivedBy: stockTransferActorSchema.nullable(),
  cancelledBy: stockTransferActorSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  dispatchedAt: z.iso.datetime().nullable(),
  receivedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
});

export const stockTransferSchema = stockTransferSummarySchema.extend({
  items: z.array(stockTransferItemSchema),
});

export const stockTransfersEnvelopeSchema = z.object({
  data: z.array(stockTransferSummarySchema),
  meta: paginationMetaSchema,
});

export const stockTransferEnvelopeSchema = z.object({
  data: stockTransferSchema,
});

export type StockTransferStatus = z.infer<typeof stockTransferStatusSchema>;
export type StockTransferActor = z.infer<typeof stockTransferActorSchema>;
export type CreateStockTransferItemRequest = z.infer<typeof createStockTransferItemRequestSchema>;
export type CreateStockTransferRequest = z.infer<typeof createStockTransferRequestSchema>;
export type StockTransferListQuery = z.infer<typeof stockTransferListQuerySchema>;
export type StockTransferItem = z.infer<typeof stockTransferItemSchema>;
export type StockTransferSummary = z.infer<typeof stockTransferSummarySchema>;
export type StockTransfer = z.infer<typeof stockTransferSchema>;
