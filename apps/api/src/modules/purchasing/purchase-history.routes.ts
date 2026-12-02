import {
  purchaseReturnListQuerySchema,
  supplierInvoiceListQuerySchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { parseUuidParam, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as purchaseReturnService from './purchase-return.service.js';
import * as supplierInvoiceService from './supplier-invoice.service.js';

export const supplierInvoiceRouter = Router();

supplierInvoiceRouter.get('/', requirePermission('purchase:read'), async (request, response) => {
  const query = supplierInvoiceListQuerySchema.parse(request.query);
  const result = await supplierInvoiceService.getSupplierInvoices(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});

supplierInvoiceRouter.get(
  '/:supplierInvoiceId',
  requirePermission('purchase:read'),
  async (request, response) => {
    const supplierInvoiceId = parseUuidParam(request.params.supplierInvoiceId);
    const invoice = await supplierInvoiceService.getSupplierInvoice(
      requireTenant(request),
      supplierInvoiceId,
    );

    response.status(200).json({ data: invoice });
  },
);

export const purchaseReturnRouter = Router();

purchaseReturnRouter.get('/', requirePermission('purchase:read'), async (request, response) => {
  const query = purchaseReturnListQuerySchema.parse(request.query);
  const result = await purchaseReturnService.getPurchaseReturns(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});

purchaseReturnRouter.get(
  '/:purchaseReturnId',
  requirePermission('purchase:read'),
  async (request, response) => {
    const purchaseReturnId = parseUuidParam(request.params.purchaseReturnId);
    const purchaseReturn = await purchaseReturnService.getPurchaseReturn(
      requireTenant(request),
      purchaseReturnId,
    );

    response.status(200).json({ data: purchaseReturn });
  },
);
