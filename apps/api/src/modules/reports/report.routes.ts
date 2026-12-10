import {
  createDayCloseRequestSchema,
  dayCloseListQuerySchema,
  dayReportQuerySchema,
  idempotencyKeySchema,
  reportExportQuerySchema,
} from '@retailflow/contracts';
import { Router } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as reportService from './report.service.js';

export const reportRouter = Router();

reportRouter.use(requirePermission('report:read'));

reportRouter.get('/day', async (request, response) => {
  const query = dayReportQuerySchema.parse(request.query);
  const report = await reportService.getDayReport(requireTenant(request), query);

  response.status(200).json({ data: report });
});

reportRouter.get('/day-closes', async (request, response) => {
  const query = dayCloseListQuerySchema.parse(request.query);
  const dayCloses = await reportService.getDayCloses(requireTenant(request), query);

  response.status(200).json({ data: dayCloses });
});

reportRouter.post('/day-closes', async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const idempotencyHeader = request.header('Idempotency-Key');

  if (!idempotencyHeader) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: 'Send a unique Idempotency-Key header for each day close attempt.',
      },
    ]);
  }

  const idempotencyKey = idempotencyKeySchema.parse(idempotencyHeader);
  const input = createDayCloseRequestSchema.parse(request.body);
  const result = await reportService.createDayCloseRecord(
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
    `/api/v1/orgs/${tenant.organizationId}/reports/day-closes/${result.value.id}`,
  );
  response.status(result.replay ? 200 : 201).json({ data: result.value });
});

reportRouter.get('/day-closes/:dayCloseId', async (request, response) => {
  const dayCloseId = parseUuidParam(request.params.dayCloseId, 'Day close not found.');
  const dayClose = await reportService.getDayClose(requireTenant(request), dayCloseId);

  response.status(200).json({ data: dayClose });
});

reportRouter.get('/exports/sales.csv', async (request, response) => {
  const query = reportExportQuerySchema.parse(request.query);
  const download = await reportService.exportSalesCsv(requireTenant(request), query);

  response.setHeader('Content-Type', 'text/csv; charset=utf-8');
  response.setHeader('Content-Disposition', `attachment; filename="${download.filename}"`);
  response.setHeader('Cache-Control', 'no-store');
  response.status(200).send(download.content);
});

reportRouter.get('/exports/gst.csv', async (request, response) => {
  const query = reportExportQuerySchema.parse(request.query);
  const download = await reportService.exportGstCsv(requireTenant(request), query);

  response.setHeader('Content-Type', 'text/csv; charset=utf-8');
  response.setHeader('Content-Disposition', `attachment; filename="${download.filename}"`);
  response.setHeader('Cache-Control', 'no-store');
  response.status(200).send(download.content);
});
