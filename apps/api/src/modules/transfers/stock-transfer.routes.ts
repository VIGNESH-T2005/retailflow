import {
  createStockTransferRequestSchema,
  idempotencyKeySchema,
  stockTransferListQuerySchema,
} from '@retailflow/contracts';
import { Router, type Request } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as stockTransferService from './stock-transfer.service.js';

export const stockTransferRouter = Router();

function requireIdempotencyKey(request: Request): string {
  const header = request.header('Idempotency-Key');
  if (!header) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: 'Send a unique Idempotency-Key header for each stock transfer draft.',
      },
    ]);
  }

  return idempotencyKeySchema.parse(header);
}

stockTransferRouter.get('/', requirePermission('product:read'), async (request, response) => {
  const query = stockTransferListQuerySchema.parse(request.query);
  const result = await stockTransferService.getStockTransfers(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});

stockTransferRouter.get(
  '/:transferId',
  requirePermission('product:read'),
  async (request, response) => {
    const transferId = parseUuidParam(request.params.transferId);
    const transfer = await stockTransferService.getStockTransfer(
      requireTenant(request),
      transferId,
    );

    response.status(200).json({ data: transfer });
  },
);

stockTransferRouter.post('/', requirePermission('inventory:adjust'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const idempotencyKey = requireIdempotencyKey(request);
  const input = createStockTransferRequestSchema.parse(request.body);
  const result = await stockTransferService.createStockTransferDraft(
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
    `/api/v1/orgs/${tenant.organizationId}/transfers/${result.transfer.id}`,
  );
  response.status(result.replay ? 200 : 201).json({ data: result.transfer });
});

stockTransferRouter.post(
  '/:transferId/dispatch',
  requirePermission('inventory:adjust'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const transferId = parseUuidParam(request.params.transferId);
    const transfer = await stockTransferService.dispatchStockTransfer(
      tenant,
      auth.user.id,
      transferId,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: transfer });
  },
);

stockTransferRouter.post(
  '/:transferId/receive',
  requirePermission('inventory:adjust'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const transferId = parseUuidParam(request.params.transferId);
    const transfer = await stockTransferService.receiveStockTransfer(
      tenant,
      auth.user.id,
      transferId,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: transfer });
  },
);

stockTransferRouter.post(
  '/:transferId/cancel',
  requirePermission('inventory:adjust'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const transferId = parseUuidParam(request.params.transferId);
    const transfer = await stockTransferService.cancelStockTransfer(
      tenant,
      auth.user.id,
      transferId,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: transfer });
  },
);
