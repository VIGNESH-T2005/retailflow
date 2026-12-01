import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';
import { env } from '../../config/env.js';

export const SESSION_COOKIE_NAME = 'retailflow_session';
export const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

const SESSION_TTL_MS = env.SESSION_TTL_HOURS * 60 * 60 * 1000;
const SESSION_IDLE_MS = env.SESSION_IDLE_HOURS * 60 * 60 * 1000;

export interface NewSessionToken {
  token: string;
  tokenHash: string;
}

export function createSessionToken(): NewSessionToken {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashSessionToken(token) };
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function sessionExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + SESSION_TTL_MS);
}

export function isSessionExpired(
  session: {
    expiresAt: Date;
    lastUsedAt: Date;
    revokedAt: Date | null;
  },
  now: Date = new Date(),
): boolean {
  return (
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= now.getTime() ||
    session.lastUsedAt.getTime() + SESSION_IDLE_MS <= now.getTime()
  );
}

export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
    priority: 'high',
  };
}

export function clearedSessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/',
  };
}
