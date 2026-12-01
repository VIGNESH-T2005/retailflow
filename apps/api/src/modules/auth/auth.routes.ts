import { loginRequestSchema, registerRequestSchema } from '@retailflow/contracts';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { AppError } from '../../lib/app-error.js';
import { clientAddress, createRateLimiter } from '../../lib/rate-limit.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { authenticate } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import * as authService from './auth.service.js';
import {
  SESSION_COOKIE_NAME,
  clearedSessionCookieOptions,
  sessionCookieOptions,
} from './session.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

const registerRateLimit = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  max: 30,
  key: (request) => `register:${clientAddress(request)}`,
});

const loginRateLimit = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  max: 10,
  key: (request) => {
    const body = request.body as { email?: unknown } | undefined;
    return `login:${clientAddress(request)}:${
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : 'unknown'
    }`;
  },
});

function setSessionCookie(response: Response, token: string): void {
  response.cookie(SESSION_COOKIE_NAME, token, sessionCookieOptions());
}

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }

  return request.auth;
}

export const authRouter = Router();

authRouter.use(noStore);

authRouter.post('/register', registerRateLimit, async (request, response) => {
  const input = registerRequestSchema.parse(request.body);
  const result = await authService.register(input, getRequestMetadata(request));

  setSessionCookie(response, result.token);
  response.setHeader('Location', '/api/v1/auth/me');
  response.status(201).json({
    data: {
      user: result.user,
      organizations: result.organizations,
    },
  });
});

authRouter.post('/login', loginRateLimit, async (request, response) => {
  const input = loginRequestSchema.parse(request.body);
  const result = await authService.login(input, getRequestMetadata(request));

  setSessionCookie(response, result.token);
  response.status(200).json({
    data: {
      user: result.user,
      organizations: result.organizations,
    },
  });
});

authRouter.post('/logout', async (request, response) => {
  const cookies = request.cookies as Record<string, unknown> | undefined;
  const rawToken = cookies?.[SESSION_COOKIE_NAME];
  await authService.logout(
    typeof rawToken === 'string' ? rawToken : undefined,
    getRequestMetadata(request),
  );

  response.clearCookie(SESSION_COOKIE_NAME, clearedSessionCookieOptions());
  response.status(204).end();
});

authRouter.get('/me', authenticate, async (request, response) => {
  const auth = requireAuth(request);
  const session = await authService.getCurrentSession(auth.user.id, auth.user);

  response.status(200).json({ data: session });
});
