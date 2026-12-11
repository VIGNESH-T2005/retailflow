import { auditLogListQuerySchema } from '@retailflow/contracts';
import { Router } from 'express';
import { requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as auditLogService from './audit-log.service.js';

export const auditLogRouter = Router();

auditLogRouter.use(requirePermission('audit:read'));

auditLogRouter.get('/', async (request, response) => {
  const query = auditLogListQuerySchema.parse(request.query);
  const result = await auditLogService.getAuditLogs(requireTenant(request), query);

  response.status(200).json({ data: result.items, meta: result.meta });
});
