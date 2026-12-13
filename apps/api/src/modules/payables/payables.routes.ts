import {
  idempotencyKeySchema,
  payableListQuerySchema,
  recordSupplierPaymentRequestSchema,
  supplierPaymentListQuerySchema,
  voidSupplierPaymentRequestSchema,
} from '@retailflow/contracts';
import { Router, type Request } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as payableService from './payable.service.js';
import * as supplierPaymentService from './supplier-payment.service.js';

function requireIdempotencyKey(request: Request, action: string): string {
  const header = request.header('Idempotency-Key');
  if (!header) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: `Send a unique Idempotency-Key header for each ${action}.`,
      },
    ]);
  }

  return idempotencyKeySchema.parse(header);
}

export const payableRouter = Router();

payableRouter.get('/', requirePermission('purchase:read'), async (request, response) => {
  const query = payableListQuerySchema.parse(request.query);
  const result = await payableService.getPayables(requireTenant(request), query);

  response.status(200).json({
    data: result.items,
    meta: result.meta,
    summary: result.summary,
  });
});

export const supplierPaymentRouter = Router();

supplierPaymentRouter.get('/', requirePermission('purchase:read'), async (request, response) => {
  const query = supplierPaymentListQuerySchema.parse(request.query);
  const result = await supplierPaymentService.getSupplierPayments(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});

supplierPaymentRouter.get(
  '/:supplierPaymentId',
  requirePermission('purchase:read'),
  async (request, response) => {
    const supplierPaymentId = parseUuidParam(request.params.supplierPaymentId);
    const payment = await supplierPaymentService.getSupplierPayment(
      requireTenant(request),
      supplierPaymentId,
    );

    response.status(200).json({ data: payment });
  },
);

supplierPaymentRouter.post('/', requirePermission('supplier:pay'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const idempotencyKey = requireIdempotencyKey(request, 'supplier payment');
  const input = recordSupplierPaymentRequestSchema.parse(request.body);
  const result = await supplierPaymentService.recordSupplierPayment(
    tenant,
    auth.user.id,
    idempotencyKey,
    input,
    getRequestMetadata(request),
  );

  if (result.replay) {
    response.setHeader('Idempotent-Replay', 'true');
  }

  response.setHeader(
    'Location',
    `/api/v1/orgs/${tenant.organizationId}/supplier-payments/${result.payment.id}`,
  );
  response.status(result.replay ? 200 : 201).json({ data: result.payment });
});

supplierPaymentRouter.post(
  '/:supplierPaymentId/void',
  requirePermission('supplier:pay'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const supplierPaymentId = parseUuidParam(request.params.supplierPaymentId);
    const idempotencyKey = requireIdempotencyKey(request, 'supplier payment void');
    const input = voidSupplierPaymentRequestSchema.parse(request.body);
    const result = await supplierPaymentService.voidSupplierPayment(
      tenant,
      auth.user.id,
      supplierPaymentId,
      idempotencyKey,
      input,
      getRequestMetadata(request),
    );

    if (result.replay) {
      response.setHeader('Idempotent-Replay', 'true');
    }

    response.status(200).json({ data: result.payment });
  },
);
