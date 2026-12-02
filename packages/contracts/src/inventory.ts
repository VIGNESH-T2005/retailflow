import { z } from 'zod';
import { productUnitSchema, signedQuantitySchema } from './catalog.js';
import { paginationMetaSchema } from './pagination.js';

const MAX_PAGE_SIZE = 100;

export const stockMovementTypeSchema = z.enum([
  'ADJUSTMENT',
  'SALE',
  'RETURN',
  'RECEIPT',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'OPENING_BALANCE',
]);

export const stockAdjustmentReasonSchema = z.enum([
  'STOCK_COUNT',
  'DAMAGE',
  'LOSS',
  'RECEIPT',
  'CUSTOMER_RETURN',
  'PURCHASE_RETURN',
  'CORRECTION',
  'OTHER',
]);

export const inventoryListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    branchId: z.uuid().optional(),
    productId: z.uuid().optional(),
    q: z.string().trim().max(120).optional(),
  })
  .strict();

export const lowStockQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    branchId: z.uuid().optional(),
  })
  .strict();

export const movementListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    branchId: z.uuid().optional(),
    productId: z.uuid().optional(),
    type: stockMovementTypeSchema.optional(),
    reason: stockAdjustmentReasonSchema.optional(),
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

export const createStockAdjustmentRequestSchema = z
  .object({
    branchId: z.uuid(),
    productId: z.uuid(),
    quantityDelta: signedQuantitySchema,
    reason: stockAdjustmentReasonSchema,
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const inventoryBranchSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string(),
});

export const inventoryProductSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  unit: productUnitSchema,
});

export const inventoryLevelSchema = z.object({
  id: z.uuid(),
  branch: inventoryBranchSummarySchema,
  product: inventoryProductSummarySchema,
  quantity: z.string(),
  reorderPoint: z.string(),
  isLowStock: z.boolean(),
  updatedAt: z.iso.datetime(),
});

export const stockMovementSchema = z.object({
  id: z.uuid(),
  type: stockMovementTypeSchema,
  reason: stockAdjustmentReasonSchema.nullable(),
  quantityDelta: z.string(),
  quantityAfter: z.string(),
  branch: inventoryBranchSummarySchema,
  product: inventoryProductSummarySchema,
  note: z.string().nullable(),
  createdBy: z
    .object({
      id: z.uuid(),
      displayName: z.string(),
    })
    .nullable(),
  createdAt: z.iso.datetime(),
});

export const inventoryLevelsEnvelopeSchema = z.object({
  data: z.array(inventoryLevelSchema),
  meta: paginationMetaSchema,
});

export const stockMovementsEnvelopeSchema = z.object({
  data: z.array(stockMovementSchema),
  meta: paginationMetaSchema,
});

export const stockAdjustmentEnvelopeSchema = z.object({
  data: z.object({
    movement: stockMovementSchema,
    level: inventoryLevelSchema,
  }),
});

export type StockMovementType = z.infer<typeof stockMovementTypeSchema>;
export type StockAdjustmentReason = z.infer<typeof stockAdjustmentReasonSchema>;
export type InventoryListQuery = z.infer<typeof inventoryListQuerySchema>;
export type LowStockQuery = z.infer<typeof lowStockQuerySchema>;
export type MovementListQuery = z.infer<typeof movementListQuerySchema>;
export type CreateStockAdjustmentRequest = z.infer<typeof createStockAdjustmentRequestSchema>;
export type InventoryBranchSummary = z.infer<typeof inventoryBranchSummarySchema>;
export type InventoryProductSummary = z.infer<typeof inventoryProductSummarySchema>;
export type InventoryLevel = z.infer<typeof inventoryLevelSchema>;
export type StockMovement = z.infer<typeof stockMovementSchema>;
