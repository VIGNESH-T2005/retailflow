import {
  barcodeSchema,
  createProductRequestSchema,
  productListQuerySchema,
  updateProductRequestSchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as productService from './product.service.js';

export const productRouter = Router();

productRouter.get('/', requirePermission('product:read'), async (request, response) => {
  const query = productListQuerySchema.parse(request.query);
  const { items, meta } = await productService.getProducts(requireTenant(request), query);

  response.status(200).json({ data: items, meta });
});

productRouter.post('/', requirePermission('product:manage'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const input = createProductRequestSchema.parse(request.body);
  const product = await productService.addProduct(
    tenant,
    auth.user.id,
    input,
    getRequestMetadata(request),
  );

  response.setHeader('Location', `/api/v1/orgs/${tenant.organizationId}/products/${product.id}`);
  response.status(201).json({ data: product });
});

productRouter.get(
  '/barcode/:barcode',
  requirePermission('product:read'),
  async (request, response) => {
    const parsedBarcode = barcodeSchema.safeParse(request.params.barcode);
    if (!parsedBarcode.success) {
      throw new AppError(404, 'NOT_FOUND', 'Product not found.');
    }

    const product = await productService.getProductByBarcode(
      requireTenant(request),
      parsedBarcode.data,
    );

    response.status(200).json({ data: product });
  },
);

productRouter.get('/:productId', requirePermission('product:read'), async (request, response) => {
  const productId = parseUuidParam(request.params.productId, 'Product not found.');
  const product = await productService.getProduct(requireTenant(request), productId);

  response.status(200).json({ data: product });
});

productRouter.patch(
  '/:productId',
  requirePermission('product:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const productId = parseUuidParam(request.params.productId, 'Product not found.');
    const input = updateProductRequestSchema.parse(request.body);
    const product = await productService.editProduct(
      tenant,
      auth.user.id,
      productId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: product });
  },
);

productRouter.delete(
  '/:productId',
  requirePermission('product:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const productId = parseUuidParam(request.params.productId, 'Product not found.');
    await productService.archiveProduct(
      tenant,
      auth.user.id,
      productId,
      getRequestMetadata(request),
    );

    response.status(204).end();
  },
);
