import { barcodeSchema, posProductSearchQuerySchema } from '@retailflow/contracts';
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/app-error.js';
import { requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as posService from './pos.service.js';

export const posRouter = Router();

posRouter.get('/products/search', requirePermission('product:read'), async (request, response) => {
  const query = posProductSearchQuerySchema.parse(request.query);
  const products = await posService.searchProducts(
    requireTenant(request),
    query.branchId,
    query.q,
    query.limit,
  );

  response.status(200).json({ data: products });
});

posRouter.get(
  '/products/barcode/:barcode',
  requirePermission('product:read'),
  async (request, response) => {
    const query = z.object({ branchId: z.uuid() }).strict().parse(request.query);
    const barcode = barcodeSchema.safeParse(request.params.barcode);

    if (!barcode.success) {
      throw new AppError(404, 'NOT_FOUND', 'No active product matches this barcode.');
    }

    const product = await posService.getProductByBarcode(
      requireTenant(request),
      query.branchId,
      barcode.data,
    );

    response.status(200).json({ data: product });
  },
);
