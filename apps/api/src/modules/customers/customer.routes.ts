import {
  createCustomerRequestSchema,
  customerListQuerySchema,
  updateCustomerRequestSchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import { getCustomerCredit } from './customer-credit.service.js';
import * as customerService from './customer.service.js';

export const customerRouter = Router();

customerRouter.get('/', requirePermission('customer:read'), async (request, response) => {
  const query = customerListQuerySchema.parse(request.query);
  const customers = await customerService.getCustomers(
    requireTenant(request),
    query.q,
    query.limit,
  );

  response.status(200).json({ data: customers });
});

customerRouter.post('/', requirePermission('customer:manage'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const input = createCustomerRequestSchema.parse(request.body);
  const customer = await customerService.addCustomer(
    tenant,
    auth.user.id,
    input,
    getRequestMetadata(request),
  );

  response.setHeader('Location', `/api/v1/orgs/${tenant.organizationId}/customers/${customer.id}`);
  response.status(201).json({ data: customer });
});

customerRouter.get(
  '/:customerId/credit',
  requirePermission('customer:read'),
  async (request, response) => {
    const customerId = parseUuidParam(request.params.customerId, 'Customer not found.');
    const credit = await getCustomerCredit(requireTenant(request), customerId);

    response.status(200).json({ data: credit });
  },
);

customerRouter.get(
  '/:customerId',
  requirePermission('customer:read'),
  async (request, response) => {
    const customerId = parseUuidParam(request.params.customerId, 'Customer not found.');
    const customer = await customerService.getCustomer(requireTenant(request), customerId);

    response.status(200).json({ data: customer });
  },
);

customerRouter.patch(
  '/:customerId',
  requirePermission('customer:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const customerId = parseUuidParam(request.params.customerId, 'Customer not found.');
    const input = updateCustomerRequestSchema.parse(request.body);
    const customer = await customerService.editCustomer(
      tenant,
      auth.user.id,
      customerId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: customer });
  },
);
