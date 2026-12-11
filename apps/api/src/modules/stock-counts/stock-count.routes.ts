import {
  createStockCountRequestSchema,
  idempotencyKeySchema,
  saveStockCountCountsRequestSchema,
  stockCountListQuerySchema,
} from '@retailflow/contracts';
import { Router, type Request } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as stockCountService from './stock-count.service.js';

export const stockCountRouter = Router();

function requireIdempotencyKey(request: Request): string {
  const header = request.header('Idempotency-Key');
  if (!header) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: 'Send a unique Idempotency-Key header for each stock count draft.',
      },
    ]);
  }

  return idempotencyKeySchema.parse(header);
}

stockCountRouter.get('/', requirePermission('product:read'), async (request, response) => {
  const query = stockCountListQuerySchema.parse(request.query);
  const result = await stockCountService.getStockCounts(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});

stockCountRouter.get('/:countId', requirePermission('product:read'), async (request, response) => {
  const stockCountId = parseUuidParam(request.params.countId, 'Stock count not found.');
  const stockCount = await stockCountService.getStockCount(requireTenant(request), stockCountId);

  response.status(200).json({ data: stockCount });
});

stockCountRouter.post('/', requirePermission('inventory:adjust'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const idempotencyKey = requireIdempotencyKey(request);
  const input = createStockCountRequestSchema.parse(request.body);
  const result = await stockCountService.createStockCountDraft(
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
    `/api/v1/orgs/${tenant.organizationId}/stock-counts/${result.stockCount.id}`,
  );
  response.status(result.replay ? 200 : 201).json({ data: result.stockCount });
});

stockCountRouter.patch(
  '/:countId/counts',
  requirePermission('inventory:adjust'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const stockCountId = parseUuidParam(request.params.countId, 'Stock count not found.');
    const input = saveStockCountCountsRequestSchema.parse(request.body);
    const stockCount = await stockCountService.saveStockCountCounts(
      tenant,
      auth.user.id,
      stockCountId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: stockCount });
  },
);

stockCountRouter.post(
  '/:countId/post',
  requirePermission('inventory:adjust'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const stockCountId = parseUuidParam(request.params.countId, 'Stock count not found.');
    const stockCount = await stockCountService.postStockCount(
      tenant,
      auth.user.id,
      stockCountId,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: stockCount });
  },
);

stockCountRouter.post(
  '/:countId/cancel',
  requirePermission('inventory:adjust'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const stockCountId = parseUuidParam(request.params.countId, 'Stock count not found.');
    const stockCount = await stockCountService.cancelStockCount(
      tenant,
      auth.user.id,
      stockCountId,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: stockCount });
  },
);
