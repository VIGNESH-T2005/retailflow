import {
  createSupplierRequestSchema,
  supplierListQuerySchema,
  updateSupplierRequestSchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as supplierService from './supplier.service.js';

export const supplierRouter = Router();

supplierRouter.get('/', requirePermission('supplier:read'), async (request, response) => {
  const query = supplierListQuerySchema.parse(request.query);
  const { items, meta } = await supplierService.getSuppliers(requireTenant(request), query);

  response.status(200).json({ data: items, meta });
});

supplierRouter.post('/', requirePermission('supplier:manage'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const input = createSupplierRequestSchema.parse(request.body);
  const supplier = await supplierService.registerSupplier(
    tenant,
    auth.user.id,
    input,
    getRequestMetadata(request),
  );

  response.setHeader('Location', `/api/v1/orgs/${tenant.organizationId}/suppliers/${supplier.id}`);
  response.status(201).json({ data: supplier });
});

supplierRouter.get(
  '/:supplierId',
  requirePermission('supplier:read'),
  async (request, response) => {
    const supplierId = parseUuidParam(request.params.supplierId);
    const supplier = await supplierService.getSupplier(requireTenant(request), supplierId);

    response.status(200).json({ data: supplier });
  },
);

supplierRouter.patch(
  '/:supplierId',
  requirePermission('supplier:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const supplierId = parseUuidParam(request.params.supplierId);
    const input = updateSupplierRequestSchema.parse(request.body);
    const supplier = await supplierService.modifySupplier(
      tenant,
      auth.user.id,
      supplierId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: supplier });
  },
);
