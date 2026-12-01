import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../lib/app-error.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Cookie-authenticated writes require a same-origin browser context. SameSite
 * cookies already block cross-site form posts; this rejects a mismatched
 * Origin header as defense in depth. Non-browser clients that omit Origin are
 * unaffected because they cannot be tricked into sending a browser cookie.
 */
export const enforceTrustedOrigin: RequestHandler = (request, _response, next) => {
  if (SAFE_METHODS.has(request.method)) {
    next();
    return;
  }

  const origin = request.get('origin');
  if (origin && !env.CORS_ORIGINS.includes(origin)) {
    next(new AppError(403, 'FORBIDDEN', 'Request origin is not allowed.'));
    return;
  }

  next();
};
