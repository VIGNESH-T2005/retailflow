import {
  idempotencyKeySchema,
  rejectSaleReturnRequestSchema,
  saleReturnListQuerySchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as saleReturnService from './sale-return.service.js';

export const saleReturnRouter = Router();

function requireIdempotencyKey(value: string | undefined): string {
  if (!value) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: 'Send a unique Idempotency-Key header for each return attempt.',
      },
    ]);
  }

  return idempotencyKeySchema.parse(value);
}

saleReturnRouter.get('/', requirePermission('sale:create'), async (request, response) => {
  const query = saleReturnListQuerySchema.parse(request.query);
  const result = await saleReturnService.getSaleReturns(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});

saleReturnRouter.get(
  '/:saleReturnId',
  requirePermission('sale:create'),
  async (request, response) => {
    const saleReturnId = parseUuidParam(request.params.saleReturnId, 'Return not found.');
    const saleReturn = await saleReturnService.getSaleReturn(requireTenant(request), saleReturnId);

    response.status(200).json({ data: saleReturn });
  },
);

saleReturnRouter.post(
  '/:saleReturnId/approve',
  requirePermission('sale:refund'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const saleReturnId = parseUuidParam(request.params.saleReturnId, 'Return not found.');
    const idempotencyKey = requireIdempotencyKey(request.header('Idempotency-Key'));
    const result = await saleReturnService.approveSaleReturn(
      tenant,
      auth.user.id,
      saleReturnId,
      idempotencyKey,
      getRequestMetadata(request),
    );

    if (result.replay) {
      response.setHeader('Idempotent-Replay', 'true');
    }

    response.status(result.replay ? 200 : 201).json({ data: result.saleReturn });
  },
);

saleReturnRouter.post(
  '/:saleReturnId/reject',
  requirePermission('sale:refund'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const saleReturnId = parseUuidParam(request.params.saleReturnId, 'Return not found.');
    const idempotencyKey = requireIdempotencyKey(request.header('Idempotency-Key'));
    const input = rejectSaleReturnRequestSchema.parse(request.body);
    const result = await saleReturnService.rejectSaleReturn(
      tenant,
      auth.user.id,
      saleReturnId,
      idempotencyKey,
      input,
      getRequestMetadata(request),
    );

    if (result.replay) {
      response.setHeader('Idempotent-Replay', 'true');
    }

    response.status(result.replay ? 200 : 201).json({ data: result.saleReturn });
  },
);

saleReturnRouter.get(
  '/:saleReturnId/credit-note',
  requirePermission('sale:create'),
  async (request, response) => {
    const saleReturnId = parseUuidParam(request.params.saleReturnId, 'Credit note not found.');
    const creditNote = await saleReturnService.getCreditNote(requireTenant(request), saleReturnId);

    response.status(200).json({ data: creditNote });
  },
);
