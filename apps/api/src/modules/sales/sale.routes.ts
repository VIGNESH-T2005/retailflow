import {
  checkoutRequestSchema,
  createSaleExchangeRequestSchema,
  createSaleReturnRequestSchema,
  createSaleVoidRequestSchema,
  idempotencyKeySchema,
  salesListQuerySchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as saleExchangeService from './sale-exchange.service.js';
import * as saleReturnService from './sale-return.service.js';
import * as saleService from './sale.service.js';
import * as saleVoidService from './sale-void.service.js';

export const saleRouter = Router();

saleRouter.get('/', requirePermission('sale:create'), async (request, response) => {
  const query = salesListQuerySchema.parse(request.query);
  const result = await saleService.getSales(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});

saleRouter.post('/', requirePermission('sale:create'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const idempotencyHeader = request.header('Idempotency-Key');

  if (!idempotencyHeader) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: 'Send a unique Idempotency-Key header for each checkout attempt.',
      },
    ]);
  }

  const idempotencyKey = idempotencyKeySchema.parse(idempotencyHeader);
  const input = checkoutRequestSchema.parse(request.body);
  const result = await saleService.checkoutSale(
    tenant,
    auth.user.id,
    idempotencyKey,
    input,
    getRequestMetadata(request),
  );

  if (result.replay) {
    response.setHeader('Idempotent-Replay', 'true');
  }

  response.setHeader('Location', `/api/v1/orgs/${tenant.organizationId}/sales/${result.sale.id}`);
  response.status(result.replay ? 200 : 201).json({ data: result.sale });
});

saleRouter.get(
  '/:saleId/returnable',
  requirePermission('sale:create'),
  async (request, response) => {
    const saleId = parseUuidParam(request.params.saleId, 'Sale not found.');
    const returnable = await saleReturnService.getSaleReturnable(requireTenant(request), saleId);

    response.status(200).json({ data: returnable });
  },
);

saleRouter.get('/:saleId/returns', requirePermission('sale:create'), async (request, response) => {
  const saleId = parseUuidParam(request.params.saleId, 'Sale not found.');
  const returns = await saleReturnService.getSaleReturnsForSale(requireTenant(request), saleId);

  response.status(200).json({ data: returns });
});

saleRouter.post('/:saleId/returns', requirePermission('sale:create'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const saleId = parseUuidParam(request.params.saleId, 'Sale not found.');
  const idempotencyHeader = request.header('Idempotency-Key');

  if (!idempotencyHeader) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: 'Send a unique Idempotency-Key header for each return attempt.',
      },
    ]);
  }

  const idempotencyKey = idempotencyKeySchema.parse(idempotencyHeader);
  const input = createSaleReturnRequestSchema.parse(request.body);
  const result = await saleReturnService.createSaleReturn(
    tenant,
    auth.user.id,
    saleId,
    idempotencyKey,
    input,
    getRequestMetadata(request),
  );

  if (result.replay) {
    response.setHeader('Idempotent-Replay', 'true');
  }

  response.setHeader(
    'Location',
    `/api/v1/orgs/${tenant.organizationId}/returns/${result.saleReturn.id}`,
  );
  response.status(result.replay ? 200 : 201).json({ data: result.saleReturn });
});

saleRouter.get('/:saleId/void', requirePermission('sale:create'), async (request, response) => {
  const saleId = parseUuidParam(request.params.saleId, 'Void not found.');
  const saleVoid = await saleVoidService.getSaleVoid(requireTenant(request), saleId);

  response.status(200).json({ data: saleVoid });
});

saleRouter.post('/:saleId/void', requirePermission('sale:void'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const saleId = parseUuidParam(request.params.saleId, 'Sale not found.');
  const idempotencyHeader = request.header('Idempotency-Key');

  if (!idempotencyHeader) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: 'Send a unique Idempotency-Key header for each void attempt.',
      },
    ]);
  }

  const idempotencyKey = idempotencyKeySchema.parse(idempotencyHeader);
  const input = createSaleVoidRequestSchema.parse(request.body);
  const result = await saleVoidService.voidSale(
    tenant,
    auth.user.id,
    saleId,
    idempotencyKey,
    input,
    getRequestMetadata(request),
  );

  if (result.replay) {
    response.setHeader('Idempotent-Replay', 'true');
  }

  response.status(result.replay ? 200 : 201).json({ data: result.saleVoid });
});

saleRouter.get(
  '/:saleId/exchanges',
  requirePermission('sale:create'),
  async (request, response) => {
    const saleId = parseUuidParam(request.params.saleId, 'Sale not found.');
    const exchanges = await saleExchangeService.getSaleExchangesForSale(
      requireTenant(request),
      saleId,
    );

    response.status(200).json({ data: exchanges });
  },
);

saleRouter.post(
  '/:saleId/exchanges',
  requirePermission('sale:create'),
  requirePermission('sale:refund'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const saleId = parseUuidParam(request.params.saleId, 'Sale not found.');
    const idempotencyHeader = request.header('Idempotency-Key');

    if (!idempotencyHeader) {
      throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
        {
          field: 'Idempotency-Key',
          code: 'REQUIRED',
          message: 'Send a unique Idempotency-Key header for each exchange attempt.',
        },
      ]);
    }

    const idempotencyKey = idempotencyKeySchema.parse(idempotencyHeader);
    const input = createSaleExchangeRequestSchema.parse(request.body);
    const result = await saleExchangeService.createSaleExchange(
      tenant,
      auth.user.id,
      saleId,
      idempotencyKey,
      input,
      getRequestMetadata(request),
    );

    if (result.replay) {
      response.setHeader('Idempotent-Replay', 'true');
    }

    response.setHeader(
      'Location',
      `/api/v1/orgs/${tenant.organizationId}/sales/${result.saleExchange.replacementSaleId}`,
    );
    response.status(result.replay ? 200 : 201).json({ data: result.saleExchange });
  },
);

saleRouter.get('/:saleId', requirePermission('sale:create'), async (request, response) => {
  const saleId = parseUuidParam(request.params.saleId, 'Sale not found.');
  const sale = await saleService.getSale(requireTenant(request), saleId);

  response.status(200).json({ data: sale });
});

saleRouter.get('/:saleId/invoice', requirePermission('sale:create'), async (request, response) => {
  const saleId = parseUuidParam(request.params.saleId, 'Invoice not found.');
  const invoice = await saleService.getInvoice(requireTenant(request), saleId);

  response.status(200).json({ data: invoice });
});
