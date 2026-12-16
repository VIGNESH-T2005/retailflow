import {
  addMemberRequestSchema,
  createBranchRequestSchema,
  createOrganizationRequestSchema,
  updateBranchRequestSchema,
  updateMemberRoleRequestSchema,
} from '@retailflow/contracts';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requirePermission } from '../../middleware/authorize.js';
import { noStore } from '../../middleware/no-store.js';
import { resolveTenant } from '../../middleware/tenant.js';
import type { AuthContext, TenantContext } from '../../types/auth.js';
import { auditLogRouter } from '../audit-logs/audit-log.routes.js';
import { categoryRouter } from '../catalog/category.routes.js';
import { productRouter } from '../catalog/product.routes.js';
import { customerRouter } from '../customers/customer.routes.js';
import { expenseRouter } from '../expenses/expense.routes.js';
import { gstRouter } from '../gst/gst.routes.js';
import { inventoryRouter } from '../inventory/inventory.routes.js';
import {
  purchaseReturnRouter,
  supplierInvoiceRouter,
} from '../purchasing/purchase-history.routes.js';
import { purchaseRouter } from '../purchasing/purchase.routes.js';
import { payableRouter, supplierPaymentRouter } from '../payables/payables.routes.js';
import { posRouter } from '../sales/pos.routes.js';
import { saleReturnRouter } from '../sales/sale-return.routes.js';
import { saleRouter } from '../sales/sale.routes.js';
import { taxSettingRouter } from '../sales/tax-setting.routes.js';
import { reportRouter } from '../reports/report.routes.js';
import { supplierRouter } from '../suppliers/supplier.routes.js';
import { stockCountRouter } from '../stock-counts/stock-count.routes.js';
import { stockTransferRouter } from '../transfers/stock-transfer.routes.js';
import * as organizationService from './organization.service.js';

function requireAuth(request: Request): AuthContext {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }

  return request.auth;
}

function requireTenant(request: Request): TenantContext {
  if (!request.tenant) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  return request.tenant;
}

const resourceIdSchema = z.uuid();

function parseResourceId(value: unknown): string {
  const parsed = resourceIdSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
  }

  return parsed.data;
}

export const organizationRouter = Router();

organizationRouter.use(noStore);

organizationRouter.post('/', authenticate, async (request, response) => {
  const auth = requireAuth(request);
  const input = createOrganizationRequestSchema.parse(request.body);
  const organization = await organizationService.createOrganizationForUser(
    auth.user.id,
    input,
    getRequestMetadata(request),
  );

  response.setHeader('Location', `/api/v1/orgs/${organization.id}`);
  response.status(201).json({ data: organization });
});

organizationRouter.get('/', authenticate, async (request, response) => {
  const auth = requireAuth(request);
  const organizations = await organizationService.listOrganizationsForUser(auth.user.id);

  response.status(200).json({ data: organizations });
});

organizationRouter.use('/:orgId', authenticate, resolveTenant);

organizationRouter.use('/:orgId/audit-logs', auditLogRouter);
organizationRouter.use('/:orgId/categories', categoryRouter);
organizationRouter.use('/:orgId/products', productRouter);
organizationRouter.use('/:orgId/customers', customerRouter);
organizationRouter.use('/:orgId/suppliers', supplierRouter);
organizationRouter.use('/:orgId/expenses', expenseRouter);
organizationRouter.use('/:orgId/inventory', inventoryRouter);
organizationRouter.use('/:orgId/transfers', stockTransferRouter);
organizationRouter.use('/:orgId/stock-counts', stockCountRouter);
organizationRouter.use('/:orgId/tax-settings', taxSettingRouter);
organizationRouter.use('/:orgId/purchases', purchaseRouter);
organizationRouter.use('/:orgId/purchase-invoices', supplierInvoiceRouter);
organizationRouter.use('/:orgId/purchase-returns', purchaseReturnRouter);
organizationRouter.use('/:orgId/payables', payableRouter);
organizationRouter.use('/:orgId/supplier-payments', supplierPaymentRouter);
organizationRouter.use('/:orgId/sales', saleRouter);
organizationRouter.use('/:orgId/returns', saleReturnRouter);
organizationRouter.use('/:orgId/reports', reportRouter);
organizationRouter.use('/:orgId/gst', gstRouter);
organizationRouter.use('/:orgId/pos', posRouter);

organizationRouter.get(
  '/:orgId',
  requirePermission('organization:read'),
  async (request, response) => {
    const organization = await organizationService.getOrganization(requireTenant(request));
    response.status(200).json({ data: organization });
  },
);

organizationRouter.get(
  '/:orgId/members',
  requirePermission('member:read'),
  async (request, response) => {
    const members = await organizationService.getMembers(requireTenant(request));
    response.status(200).json({ data: members });
  },
);

organizationRouter.post(
  '/:orgId/members',
  requirePermission('member:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const input = addMemberRequestSchema.parse(request.body);
    const membership = await organizationService.addMember(
      tenant,
      auth.user.id,
      input,
      getRequestMetadata(request),
    );

    response.setHeader('Location', `/api/v1/orgs/${tenant.organizationId}/members`);
    response.status(201).json({ data: membership });
  },
);

organizationRouter.patch(
  '/:orgId/members/:membershipId',
  requirePermission('member:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const membershipId = parseResourceId(request.params.membershipId);
    const input = updateMemberRoleRequestSchema.parse(request.body);
    const membership = await organizationService.changeMemberRole(
      requireTenant(request),
      auth.user.id,
      membershipId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: membership });
  },
);

organizationRouter.delete(
  '/:orgId/members/:membershipId',
  requirePermission('member:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const membershipId = parseResourceId(request.params.membershipId);
    await organizationService.removeMember(
      requireTenant(request),
      auth.user.id,
      membershipId,
      getRequestMetadata(request),
    );

    response.status(204).end();
  },
);

organizationRouter.get(
  '/:orgId/branches',
  requirePermission('branch:read'),
  async (request, response) => {
    const branches = await organizationService.getBranches(requireTenant(request));
    response.status(200).json({ data: branches });
  },
);

organizationRouter.post(
  '/:orgId/branches',
  requirePermission('branch:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const input = createBranchRequestSchema.parse(request.body);
    const branch = await organizationService.addBranch(
      tenant,
      auth.user.id,
      input,
      getRequestMetadata(request),
    );

    response.setHeader('Location', `/api/v1/orgs/${tenant.organizationId}/branches`);
    response.status(201).json({ data: branch });
  },
);

organizationRouter.patch(
  '/:orgId/branches/:branchId',
  requirePermission('branch:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const branchId = parseResourceId(request.params.branchId);
    const input = updateBranchRequestSchema.parse(request.body);
    const branch = await organizationService.updateBranch(
      requireTenant(request),
      auth.user.id,
      branchId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: branch });
  },
);

organizationRouter.get(
  '/:orgId/roles',
  requirePermission('role:read'),
  async (request, response) => {
    const roles = await organizationService.getRoles(requireTenant(request));
    response.status(200).json({ data: roles });
  },
);
