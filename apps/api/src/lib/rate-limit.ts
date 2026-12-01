import type { Request, RequestHandler } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../lib/app-error.js';

interface RateLimitOptions {
  windowMs: number;
  max: number;
  key: (request: Request) => string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const CLEANUP_INTERVAL_MS = 60_000;

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  // Automated integration tests share one client address and would otherwise
  // exhaust the production policy. Limiter behaviour is covered separately.
  if (env.NODE_ENV === 'test') {
    return (_request, _response, next) => {
      next();
    };
  }

  const buckets = new Map<string, Bucket>();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, CLEANUP_INTERVAL_MS);
  cleanup.unref();

  return (request, response, next) => {
    const now = Date.now();
    const key = options.key(request);
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    const remaining = Math.max(0, options.max - bucket.count);
    response.setHeader('RateLimit-Limit', options.max);
    response.setHeader('RateLimit-Remaining', remaining);
    response.setHeader('RateLimit-Reset', Math.ceil(bucket.resetAt / 1000));

    if (bucket.count > options.max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      response.setHeader('Retry-After', retryAfter);
      next(new AppError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.'));
      return;
    }

    next();
  };
}

export function clientAddress(request: Request): string {
  return request.ip ?? request.socket.remoteAddress ?? 'unknown';
}
