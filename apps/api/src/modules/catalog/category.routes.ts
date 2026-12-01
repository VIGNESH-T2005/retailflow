import {
  categoryListQuerySchema,
  createCategoryRequestSchema,
  updateCategoryRequestSchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as categoryService from './category.service.js';

export const categoryRouter = Router();

categoryRouter.get('/', requirePermission('product:read'), async (request, response) => {
  const query = categoryListQuerySchema.parse(request.query);
  const categories = await categoryService.getCategories(requireTenant(request), query.q);

  response.status(200).json({ data: categories });
});

categoryRouter.post('/', requirePermission('product:manage'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const input = createCategoryRequestSchema.parse(request.body);
  const category = await categoryService.addCategory(
    tenant,
    auth.user.id,
    input,
    getRequestMetadata(request),
  );

  response.setHeader('Location', `/api/v1/orgs/${tenant.organizationId}/categories/${category.id}`);
  response.status(201).json({ data: category });
});

categoryRouter.get('/:categoryId', requirePermission('product:read'), async (request, response) => {
  const categoryId = parseUuidParam(request.params.categoryId, 'Category not found.');
  const category = await categoryService.getCategory(requireTenant(request), categoryId);

  response.status(200).json({ data: category });
});

categoryRouter.patch(
  '/:categoryId',
  requirePermission('product:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const categoryId = parseUuidParam(request.params.categoryId, 'Category not found.');
    const input = updateCategoryRequestSchema.parse(request.body);
    const category = await categoryService.editCategory(
      tenant,
      auth.user.id,
      categoryId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: category });
  },
);

categoryRouter.delete(
  '/:categoryId',
  requirePermission('product:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const categoryId = parseUuidParam(request.params.categoryId, 'Category not found.');
    await categoryService.removeCategory(
      tenant,
      auth.user.id,
      categoryId,
      getRequestMetadata(request),
    );

    response.status(204).end();
  },
);
