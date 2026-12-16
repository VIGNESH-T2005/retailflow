import { z } from 'zod';
import { paginationMetaSchema } from './pagination.js';

const MAX_PAGE_SIZE = 100;

export const productStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']);
export const productUnitSchema = z.enum(['EACH', 'KG', 'G', 'L', 'ML', 'PACK', 'BOX']);
export const taxCategorySchema = z.enum(['STANDARD', 'REDUCED', 'ZERO', 'EXEMPT']);

const decimalPattern = (fractionDigits: number) =>
  new RegExp(`^(?:0|[1-9]\\d{0,10})(?:\\.\\d{1,${fractionDigits}})?$`);

const signedDecimalPattern = (fractionDigits: number) =>
  new RegExp(`^-?(?:0|[1-9]\\d{0,10})(?:\\.\\d{1,${fractionDigits}})?$`);

export const moneySchema = z
  .string()
  .trim()
  .regex(decimalPattern(4), 'Enter a non-negative amount with up to 4 decimal places.');

export const quantitySchema = z
  .string()
  .trim()
  .regex(decimalPattern(3), 'Enter a non-negative quantity with up to 3 decimal places.');

export const signedQuantitySchema = z
  .string()
  .trim()
  .regex(signedDecimalPattern(3), 'Enter a quantity with up to 3 decimal places.')
  .refine((value) => !/^-?0(?:\.0{1,3})?$/.test(value), 'Quantity delta must not be zero.');

export const categoryNameSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\s+/g, ' '))
  .pipe(z.string().min(2, 'Category name must be at least 2 characters.').max(120));

export const productNameSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\s+/g, ' '))
  .pipe(z.string().min(2, 'Product name must be at least 2 characters.').max(200));

export const skuSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(2, 'SKU must be at least 2 characters.')
  .max(64, 'SKU must be at most 64 characters.')
  .regex(
    /^[A-Z0-9][A-Z0-9._-]*$/,
    'SKU may contain letters, numbers, dots, underscores, and hyphens.',
  );

export const barcodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(4, 'Barcode must be at least 4 characters.')
  .max(64, 'Barcode must be at most 64 characters.')
  .regex(/^[0-9A-Z._-]+$/, 'Barcode may contain letters, numbers, dots, underscores, and hyphens.');

export const hsnCodeSchema = z
  .string()
  .trim()
  .regex(/^(?:\d{4}|\d{6}|\d{8})$/, 'HSN code must be 4, 6, or 8 digits.');

const categoryDescriptionSchema = z.string().trim().max(500);

export const createCategoryRequestSchema = z
  .object({
    name: categoryNameSchema,
    description: categoryDescriptionSchema.nullable().optional(),
  })
  .strict();

export const updateCategoryRequestSchema = z
  .object({
    name: categoryNameSchema.optional(),
    description: categoryDescriptionSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });

export const createProductRequestSchema = z
  .object({
    name: productNameSchema,
    sku: skuSchema,
    barcode: barcodeSchema.optional(),
    hsnCode: hsnCodeSchema.nullable().optional(),
    categoryId: z.uuid(),
    costPrice: moneySchema,
    sellingPrice: moneySchema,
    taxCategory: taxCategorySchema.default('STANDARD'),
    unit: productUnitSchema.default('EACH'),
    status: productStatusSchema.default('ACTIVE'),
    reorderPoint: quantitySchema.default('0'),
  })
  .strict();

export const updateProductRequestSchema = z
  .object({
    name: productNameSchema.optional(),
    sku: skuSchema.optional(),
    barcode: barcodeSchema.nullable().optional(),
    hsnCode: hsnCodeSchema.nullable().optional(),
    categoryId: z.uuid().optional(),
    costPrice: moneySchema.optional(),
    sellingPrice: moneySchema.optional(),
    taxCategory: taxCategorySchema.optional(),
    unit: productUnitSchema.optional(),
    status: productStatusSchema.optional(),
    reorderPoint: quantitySchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided.',
  });

export const categoryListQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
  })
  .strict();

export const productListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
    q: z.string().trim().max(120).optional(),
    categoryId: z.uuid().optional(),
    status: productStatusSchema.optional(),
  })
  .strict();

export const categorySummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export const categorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  productCount: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const productSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  hsnCode: z.string().nullable(),
  category: categorySummarySchema,
  costPrice: z.string(),
  sellingPrice: z.string(),
  taxCategory: taxCategorySchema,
  unit: productUnitSchema,
  status: productStatusSchema,
  reorderPoint: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const categoriesEnvelopeSchema = z.object({
  data: z.array(categorySchema),
});

export const categoryEnvelopeSchema = z.object({
  data: categorySchema,
});

export const productsEnvelopeSchema = z.object({
  data: z.array(productSchema),
  meta: paginationMetaSchema,
});

export const productEnvelopeSchema = z.object({
  data: productSchema,
});

export type ProductStatus = z.infer<typeof productStatusSchema>;
export type ProductUnit = z.infer<typeof productUnitSchema>;
export type TaxCategory = z.infer<typeof taxCategorySchema>;
export type CreateCategoryRequest = z.infer<typeof createCategoryRequestSchema>;
export type UpdateCategoryRequest = z.infer<typeof updateCategoryRequestSchema>;
export type CreateProductRequest = z.infer<typeof createProductRequestSchema>;
export type UpdateProductRequest = z.infer<typeof updateProductRequestSchema>;
export type CategoryListQuery = z.infer<typeof categoryListQuerySchema>;
export type ProductListQuery = z.infer<typeof productListQuerySchema>;
export type CategorySummary = z.infer<typeof categorySummarySchema>;
export type Category = z.infer<typeof categorySchema>;
export type Product = z.infer<typeof productSchema>;
