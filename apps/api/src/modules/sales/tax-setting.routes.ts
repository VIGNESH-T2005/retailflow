import { updateTaxSettingRequestSchema } from '@retailflow/contracts';
import { Router } from 'express';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as taxSettingService from './tax-setting.service.js';

export const taxSettingRouter = Router();

taxSettingRouter.get('/', requirePermission('organization:read'), async (request, response) => {
  const setting = await taxSettingService.getTaxSetting(requireTenant(request));
  response.status(200).json({ data: setting });
});

taxSettingRouter.patch('/', requirePermission('organization:manage'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const input = updateTaxSettingRequestSchema.parse(request.body);
  const setting = await taxSettingService.editTaxSetting(
    tenant,
    auth.user.id,
    input,
    getRequestMetadata(request),
  );

  response.status(200).json({ data: setting });
});
