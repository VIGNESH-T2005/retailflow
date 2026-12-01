import type { RequestHandler } from 'express';
import type { PermissionKey } from '../modules/rbac/rbac.js';
import { assertTenantPermission } from '../modules/rbac/rbac.js';

export function requirePermission(permission: PermissionKey): RequestHandler {
  return (request, _response, next) => {
    try {
      if (!request.tenant) {
        throw new Error('Tenant context is required before checking permissions.');
      }

      assertTenantPermission(request.tenant, permission);
      next();
    } catch (error) {
      next(error);
    }
  };
}
