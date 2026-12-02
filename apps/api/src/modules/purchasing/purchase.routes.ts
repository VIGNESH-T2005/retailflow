import {
  createPurchaseOrderRequestSchema,
  createPurchaseReceiptRequestSchema,
  createPurchaseReturnRequestSchema,
  createSupplierInvoiceRequestSchema,
  idempotencyKeySchema,
  purchaseOrderListQuerySchema,
  updatePurchaseOrderRequestSchema,
} from '@retailflow/contracts';
import { Router, type Request } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as purchaseOrderService from './purchase-order.service.js';
import * as purchaseReceiptService from './purchase-receipt.service.js';
import * as purchaseReturnService from './purchase-return.service.js';
import * as supplierInvoiceService from './supplier-invoice.service.js';

export const purchaseRouter = Router();

function requireIdempotencyKey(request: Request, attempt: string): string {
  const header = request.header('Idempotency-Key');
  if (!header) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: `Send a unique Idempotency-Key header for each ${attempt}.`,
      },
    ]);
  }

  return idempotencyKeySchema.parse(header);
}

purchaseRouter.get('/', requirePermission('purchase:read'), async (request, response) => {
  const query = purchaseOrderListQuerySchema.parse(request.query);
  const result = await purchaseOrderService.getPurchaseOrders(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});

purchaseRouter.post('/', requirePermission('purchase:manage'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const input = createPurchaseOrderRequestSchema.parse(request.body);
  const purchaseOrder = await purchaseOrderService.createPurchaseOrderDraft(
    tenant,
    auth.user.id,
    input,
    getRequestMetadata(request),
  );

  response.setHeader(
    'Location',
    `/api/v1/orgs/${tenant.organizationId}/purchases/${purchaseOrder.id}`,
  );
  response.status(201).json({ data: purchaseOrder });
});

purchaseRouter.get(
  '/:purchaseOrderId',
  requirePermission('purchase:read'),
  async (request, response) => {
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const purchaseOrder = await purchaseOrderService.getPurchaseOrder(
      requireTenant(request),
      purchaseOrderId,
    );

    response.status(200).json({ data: purchaseOrder });
  },
);

purchaseRouter.patch(
  '/:purchaseOrderId',
  requirePermission('purchase:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const input = updatePurchaseOrderRequestSchema.parse(request.body);
    const purchaseOrder = await purchaseOrderService.updatePurchaseOrder(
      tenant,
      auth.user.id,
      purchaseOrderId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: purchaseOrder });
  },
);

purchaseRouter.post(
  '/:purchaseOrderId/order',
  requirePermission('purchase:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const purchaseOrder = await purchaseOrderService.orderPurchaseOrder(
      tenant,
      auth.user.id,
      purchaseOrderId,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: purchaseOrder });
  },
);

purchaseRouter.post(
  '/:purchaseOrderId/cancel',
  requirePermission('purchase:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const purchaseOrder = await purchaseOrderService.cancelPurchaseOrder(
      tenant,
      auth.user.id,
      purchaseOrderId,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: purchaseOrder });
  },
);

purchaseRouter.get(
  '/:purchaseOrderId/receipts',
  requirePermission('purchase:read'),
  async (request, response) => {
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const receipts = await purchaseReceiptService.getPurchaseOrderReceipts(
      requireTenant(request),
      purchaseOrderId,
    );

    response.status(200).json({ data: receipts });
  },
);

purchaseRouter.post(
  '/:purchaseOrderId/receipts',
  requirePermission('purchase:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const idempotencyKey = requireIdempotencyKey(request, 'goods receipt');
    const input = createPurchaseReceiptRequestSchema.parse(request.body);
    const result = await purchaseReceiptService.receivePurchaseOrder(
      tenant,
      auth.user.id,
      purchaseOrderId,
      idempotencyKey,
      input,
      getRequestMetadata(request),
    );

    if (result.replay) {
      response.setHeader('Idempotent-Replay', 'true');
    }

    response.setHeader(
      'Location',
      `/api/v1/orgs/${tenant.organizationId}/purchases/${purchaseOrderId}/receipts`,
    );
    response.status(result.replay ? 200 : 201).json({ data: result.receipt });
  },
);

purchaseRouter.get(
  '/:purchaseOrderId/invoices',
  requirePermission('purchase:read'),
  async (request, response) => {
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const invoices = await supplierInvoiceService.getPurchaseOrderInvoices(
      requireTenant(request),
      purchaseOrderId,
    );

    response.status(200).json({ data: invoices });
  },
);

purchaseRouter.post(
  '/:purchaseOrderId/invoices',
  requirePermission('purchase:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const input = createSupplierInvoiceRequestSchema.parse(request.body);
    const invoice = await supplierInvoiceService.recordSupplierInvoice(
      tenant,
      auth.user.id,
      purchaseOrderId,
      input,
      getRequestMetadata(request),
    );

    response.setHeader(
      'Location',
      `/api/v1/orgs/${tenant.organizationId}/purchases/${purchaseOrderId}/invoices`,
    );
    response.status(201).json({ data: invoice });
  },
);

purchaseRouter.get(
  '/:purchaseOrderId/returns',
  requirePermission('purchase:read'),
  async (request, response) => {
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const returns = await purchaseReturnService.getPurchaseOrderReturns(
      requireTenant(request),
      purchaseOrderId,
    );

    response.status(200).json({ data: returns });
  },
);

purchaseRouter.post(
  '/:purchaseOrderId/returns',
  requirePermission('purchase:return'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const purchaseOrderId = parseUuidParam(request.params.purchaseOrderId);
    const idempotencyKey = requireIdempotencyKey(request, 'purchase return');
    const input = createPurchaseReturnRequestSchema.parse(request.body);
    const result = await purchaseReturnService.returnPurchaseOrderItems(
      tenant,
      auth.user.id,
      purchaseOrderId,
      idempotencyKey,
      input,
      getRequestMetadata(request),
    );

    if (result.replay) {
      response.setHeader('Idempotent-Replay', 'true');
    }

    response.setHeader(
      'Location',
      `/api/v1/orgs/${tenant.organizationId}/purchases/${purchaseOrderId}/returns`,
    );
    response.status(result.replay ? 200 : 201).json({ data: result.purchaseReturn });
  },
);
