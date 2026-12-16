import {
  fileGstReturnRequestSchema,
  gstPeriodQuerySchema,
  gstReturnListQuerySchema,
  idempotencyKeySchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as gstService from './gst.service.js';

export const gstRouter = Router();

gstRouter.get('/summary', requirePermission('gst:read'), async (request, response) => {
  const query = gstPeriodQuerySchema.parse(request.query);
  const preview = await gstService.getGstPreview(requireTenant(request), query);

  response.status(200).json({ data: preview });
});

gstRouter.get('/returns', requirePermission('gst:read'), async (request, response) => {
  const query = gstReturnListQuerySchema.parse(request.query);
  const returns = await gstService.getGstReturns(requireTenant(request), query);

  response.status(200).json({ data: returns });
});

gstRouter.post('/returns', requirePermission('gst:file'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const idempotencyHeader = request.header('Idempotency-Key');

  if (!idempotencyHeader) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: 'Send a unique Idempotency-Key header for each GST return filing attempt.',
      },
    ]);
  }

  const idempotencyKey = idempotencyKeySchema.parse(idempotencyHeader);
  const input = fileGstReturnRequestSchema.parse(request.body);
  const result = await gstService.fileGstReturn(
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
    `/api/v1/orgs/${tenant.organizationId}/gst/returns/${result.value.id}`,
  );
  response.status(result.replay ? 200 : 201).json({ data: result.value });
});

gstRouter.get('/returns/:returnId', requirePermission('gst:read'), async (request, response) => {
  const returnId = parseUuidParam(request.params.returnId, 'GST return not found.');
  const gstReturn = await gstService.getGstReturn(requireTenant(request), returnId);

  response.status(200).json({ data: gstReturn });
});

gstRouter.get('/exports/summary.csv', requirePermission('gst:read'), async (request, response) => {
  const query = gstPeriodQuerySchema.parse(request.query);
  const download = await gstService.exportGstSummaryCsv(requireTenant(request), query);

  response.setHeader('Content-Type', 'text/csv; charset=utf-8');
  response.setHeader('Content-Disposition', `attachment; filename="${download.filename}"`);
  response.setHeader('Cache-Control', 'no-store');
  response.status(200).send(download.content);
});
