import { AppError } from '../lib/app-error.js';
import { prisma } from '../lib/prisma.js';
import {
  findSessionByTokenHash,
  revokeSession,
  touchSession,
} from '../modules/auth/auth.repository.js';
import {
  SESSION_COOKIE_NAME,
  SESSION_TOUCH_INTERVAL_MS,
  hashSessionToken,
  isSessionExpired,
} from '../modules/auth/session.js';
import type { RequestHandler } from 'express';

export const authenticate: RequestHandler = async (request, _response, next) => {
  try {
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const rawToken = cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== 'string' || rawToken.length === 0) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    const session = await findSessionByTokenHash(prisma, hashSessionToken(rawToken));
    const now = new Date();

    if (!session || session.user.status !== 'ACTIVE') {
      if (session && session.revokedAt === null) {
        await revokeSession(prisma, session.id);
      }
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    if (isSessionExpired(session, now)) {
      await revokeSession(prisma, session.id);
      throw new AppError(401, 'UNAUTHENTICATED', 'Your session has expired. Sign in again.');
    }

    if (now.getTime() - session.lastUsedAt.getTime() >= SESSION_TOUCH_INTERVAL_MS) {
      await touchSession(prisma, session.id);
    }

    request.auth = {
      sessionId: session.id,
      user: {
        id: session.user.id,
        email: session.user.email,
        displayName: session.user.displayName,
        status: session.user.status,
        createdAt: session.user.createdAt,
      },
    };

    next();
  } catch (error) {
    next(error);
  }
};
