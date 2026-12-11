import { z } from 'zod';
import { productUnitSchema, quantitySchema } from './catalog.js';
import { inventoryBranchSummarySchema } from './inventory.js';
import { paginationMetaSchema } from './pagination.js';

const MAX_PAGE_SIZE = 100;
const MAX_COUNT_ITEMS = 100;

export const stockCountStatusSchema = z.enum(['DRAFT', 'POSTED', 'CANCELLED']);

export const stockCountActorSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
});

export const createStockCountRequestSchema = z
  .object({
    branchId: z.uuid(),
    note: z.string().trim().max(500).optional(),
    productIds: z.array(z.uuid()).min(1).max(MAX_COUNT_ITEMS),
  })
  .strict()
  .refine((value) => new Set(value.productIds).size === value.productIds.length, {
    message: 'Each product can appear only once on a stock count.',
    path: ['productIds'],
  });

export const saveStockCountCountsRequestSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            itemId: z.uuid(),
            countedQuantity: quantitySchema.nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_COUNT_ITEMS),
  })
  .strict()
  .refine((value) => new Set(value.items.map((item) => item.itemId)).size === value.items.length, {
    message: 'Each stock count line can be saved only once.',
    path: ['items'],
  });

export const stockCountListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    status: stockCountStatusSchema.optional(),
    branchId: z.uuid().optional(),
    q: z.string().trim().max(120).optional(),
  })
  .strict();

export const stockCountItemSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  name: z.string(),
  sku: z.string(),
  unit: productUnitSchema,
  expectedQuantity: z.string(),
  countedQuantity: z.string().nullable(),
  varianceQuantity: z.string().nullable(),
});

export const stockCountSummarySchema = z.object({
  id: z.uuid(),
  countNumber: z.string(),
  status: stockCountStatusSchema,
  branch: inventoryBranchSummarySchema,
  note: z.string().nullable(),
  itemCount: z.number().int().positive(),
  countedItemCount: z.number().int().nonnegative(),
  varianceItemCount: z.number().int().nonnegative(),
  netVarianceQuantity: z.string(),
  createdBy: stockCountActorSchema.nullable(),
  postedBy: stockCountActorSchema.nullable(),
  cancelledBy: stockCountActorSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  postedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
});

export const stockCountSchema = stockCountSummarySchema.extend({
  items: z.array(stockCountItemSchema),
});

export const stockCountsEnvelopeSchema = z.object({
  data: z.array(stockCountSummarySchema),
  meta: paginationMetaSchema,
});

export const stockCountEnvelopeSchema = z.object({
  data: stockCountSchema,
});

export type StockCountStatus = z.infer<typeof stockCountStatusSchema>;
export type StockCountActor = z.infer<typeof stockCountActorSchema>;
export type CreateStockCountRequest = z.infer<typeof createStockCountRequestSchema>;
export type SaveStockCountCountsRequest = z.infer<typeof saveStockCountCountsRequestSchema>;
export type StockCountListQuery = z.infer<typeof stockCountListQuerySchema>;
export type StockCountItem = z.infer<typeof stockCountItemSchema>;
export type StockCountSummary = z.infer<typeof stockCountSummarySchema>;
export type StockCount = z.infer<typeof stockCountSchema>;
