import type { ProductStatus, ProductUnit, TaxCategory } from '@retailflow/contracts';
import Decimal from 'decimal.js';

export const taxCategoryLabels: Record<TaxCategory, string> = {
  STANDARD: 'Standard GST',
  REDUCED: 'Reduced GST',
  ZERO: 'Zero-rated',
  EXEMPT: 'Exempt',
};

export const productUnitLabels: Record<ProductUnit, string> = {
  EACH: 'each',
  KG: 'kg',
  G: 'g',
  L: 'L',
  ML: 'mL',
  PACK: 'pack',
  BOX: 'box',
};

export const productStatusLabels: Record<ProductStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  ARCHIVED: 'Archived',
};

export const taxCategoryOptions = Object.entries(taxCategoryLabels) as Array<[TaxCategory, string]>;

export const productUnitOptions = Object.entries(productUnitLabels) as Array<[ProductUnit, string]>;

export const productStatusOptions = Object.entries(productStatusLabels) as Array<
  [ProductStatus, string]
>;

/** Gross margin over cost, or null when cost is zero or either price is invalid. */
export function priceMarginPercent(
  costPrice: string | number,
  sellingPrice: string | number,
): string | null {
  try {
    const cost = new Decimal(String(costPrice).trim());

    if (cost.isZero()) {
      return null;
    }

    return new Decimal(String(sellingPrice).trim()).minus(cost).div(cost).mul(100).toFixed(1);
  } catch {
    return null;
  }
}

/** The signed difference between selling and cost price, as a decimal string. */
export function priceMarkupAmount(
  costPrice: string | number,
  sellingPrice: string | number,
): string {
  return new Decimal(sellingPrice).minus(costPrice).toFixed(2);
}

export interface ProductFormValues {
  name: string;
  sku: string;
  barcode: string;
  hsnCode: string;
  categoryId: string;
  costPrice: string;
  sellingPrice: string;
  reorderPoint: string;
}

export function hsnCodeLabel(hsnCode: string | null | undefined): string {
  const trimmed = hsnCode?.trim();
  return trimmed ? trimmed : 'Unclassified';
}

export type ProductFormField = keyof ProductFormValues;
export type ProductFormErrors = Partial<Record<ProductFormField, string>>;

const moneyPattern = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,4})?$/;
const quantityPattern = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,3})?$/;
const skuPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const barcodePattern = /^[0-9A-Za-z._-]+$/;
const hsnPattern = /^(?:\d{4}|\d{6}|\d{8})$/;

/** Validates the product form fields that the shared contracts also enforce. */
export function validateProductForm(values: ProductFormValues): ProductFormErrors {
  const errors: ProductFormErrors = {};
  const name = values.name.trim();
  const sku = values.sku.trim();
  const barcode = values.barcode.trim();
  const hsnCode = values.hsnCode.trim();

  if (name.length < 2) {
    errors.name = 'Product name must be at least 2 characters.';
  } else if (name.length > 200) {
    errors.name = 'Product name must be at most 200 characters.';
  }

  if (sku.length < 2) {
    errors.sku = 'SKU must be at least 2 characters.';
  } else if (sku.length > 64) {
    errors.sku = 'SKU must be at most 64 characters.';
  } else if (!skuPattern.test(sku)) {
    errors.sku = 'SKU may contain letters, numbers, dots, underscores, and hyphens.';
  }

  if (barcode.length > 0) {
    if (barcode.length < 4) {
      errors.barcode = 'Barcode must be at least 4 characters.';
    } else if (barcode.length > 64) {
      errors.barcode = 'Barcode must be at most 64 characters.';
    } else if (!barcodePattern.test(barcode)) {
      errors.barcode = 'Barcode may contain letters, numbers, dots, underscores, and hyphens.';
    }
  }

  if (hsnCode.length > 0 && !hsnPattern.test(hsnCode)) {
    errors.hsnCode = 'HSN code must be 4, 6, or 8 digits.';
  }

  if (!values.categoryId) {
    errors.categoryId = 'Choose a category.';
  }

  if (!moneyPattern.test(values.costPrice.trim())) {
    errors.costPrice = 'Enter a non-negative cost with up to 4 decimal places.';
  }

  if (!moneyPattern.test(values.sellingPrice.trim())) {
    errors.sellingPrice = 'Enter a non-negative price with up to 4 decimal places.';
  }

  if (!quantityPattern.test(values.reorderPoint.trim())) {
    errors.reorderPoint = 'Enter a non-negative quantity with up to 3 decimal places.';
  }

  return errors;
}
