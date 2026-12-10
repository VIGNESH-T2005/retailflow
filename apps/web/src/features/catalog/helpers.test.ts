import { describe, expect, it } from 'vitest';
import {
  priceMarginPercent,
  priceMarkupAmount,
  productStatusLabels,
  productUnitLabels,
  taxCategoryLabels,
  validateProductForm,
  type ProductFormValues,
} from './helpers';

const validForm: ProductFormValues = {
  name: 'Butter Croissant',
  sku: 'CRS-001',
  barcode: '8901234567890',
  categoryId: 'category-1',
  costPrice: '24.00',
  sellingPrice: '42.00',
  reorderPoint: '6',
};

describe('catalog labels', () => {
  it('labels every tax category, unit, and product status', () => {
    expect(taxCategoryLabels.STANDARD).toBe('Standard GST');
    expect(taxCategoryLabels.EXEMPT).toBe('Exempt');
    expect(productUnitLabels.KG).toBe('kg');
    expect(productUnitLabels.ML).toBe('mL');
    expect(productStatusLabels.ARCHIVED).toBe('Archived');
  });
});

describe('catalog pricing helpers', () => {
  it('computes margin over cost without binary floating-point drift', () => {
    expect(priceMarginPercent('40.00', '60.00')).toBe('50.0');
    expect(priceMarginPercent('33.33', '49.99')).toBe('50.0');
    expect(priceMarkupAmount('40.00', '60.00')).toBe('20.00');
  });

  it('returns no margin when the cost price is zero', () => {
    expect(priceMarginPercent('0.0000', '10.00')).toBeNull();
  });
});

describe('product form validation', () => {
  it('accepts a complete product form', () => {
    expect(validateProductForm(validForm)).toEqual({});
  });

  it('requires a name, SKU pattern, category, and valid money', () => {
    const errors = validateProductForm({
      ...validForm,
      name: ' ',
      sku: 'BAD SKU',
      barcode: '12',
      categoryId: '',
      costPrice: '-1',
      sellingPrice: '1.23456',
      reorderPoint: '1.2345',
    });

    expect(errors.name).toBeDefined();
    expect(errors.sku).toBeDefined();
    expect(errors.barcode).toBeDefined();
    expect(errors.categoryId).toBeDefined();
    expect(errors.costPrice).toBeDefined();
    expect(errors.sellingPrice).toBeDefined();
    expect(errors.reorderPoint).toBeDefined();
  });

  it('treats a blank barcode as optional', () => {
    expect(validateProductForm({ ...validForm, barcode: '' })).toEqual({});
  });
});
