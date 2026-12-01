import type { Request } from 'express';
import { z } from 'zod';
import type { AuthContext, TenantContext } from '../types/auth.js';
import { AppError } from './app-error.js';

const uuidSchema = z.uuid();

export function requireAuth(request: Request): AuthContext {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }

  return request.auth;
}

export function requireTenant(request: Request): TenantContext {
  if (!request.tenant) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  return request.tenant;
}

export function parseUuidParam(
  value: unknown,
  message = 'The requested resource was not found.',
): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(404, 'NOT_FOUND', message);
  }

  return parsed.data;
}
