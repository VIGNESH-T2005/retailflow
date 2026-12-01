import {
  createStockAdjustmentRequestSchema,
  inventoryListQuerySchema,
  lowStockQuerySchema,
  movementListQuerySchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as inventoryService from './inventory.service.js';

export const inventoryRouter = Router();

inventoryRouter.get('/', requirePermission('product:read'), async (request, response) => {
  const query = inventoryListQuerySchema.parse(request.query);
  const { items, meta } = await inventoryService.getInventory(requireTenant(request), query);

  response.status(200).json({ data: items, meta });
});

inventoryRouter.get('/low-stock', requirePermission('product:read'), async (request, response) => {
  const query = lowStockQuerySchema.parse(request.query);
  const { items, meta } = await inventoryService.getLowStock(requireTenant(request), query);

  response.status(200).json({ data: items, meta });
});

inventoryRouter.get('/movements', requirePermission('product:read'), async (request, response) => {
  const query = movementListQuerySchema.parse(request.query);
  const { items, meta } = await inventoryService.getMovements(requireTenant(request), query);

  response.status(200).json({ data: items, meta });
});

inventoryRouter.post(
  '/adjustments',
  requirePermission('inventory:adjust'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const input = createStockAdjustmentRequestSchema.parse(request.body);
    const result = await inventoryService.adjustStock(
      tenant,
      auth.user.id,
      input,
      getRequestMetadata(request),
    );

    response.setHeader(
      'Location',
      `/api/v1/orgs/${tenant.organizationId}/inventory/movements?movementId=${result.movement.id}`,
    );
    response.status(201).json({ data: result });
  },
);
