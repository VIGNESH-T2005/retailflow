import type { HealthEnvelope, HealthStatus } from '@retailflow/contracts';
import { Router } from 'express';
import { env } from '../config/env.js';
import { serviceInfo } from '../config/version.js';
import { logger } from '../lib/logger.js';

export type DatabaseProbe = () => Promise<void>;

type HealthBase = Omit<HealthStatus, 'status' | 'checks'>;

function healthBase(): HealthBase {
  return {
    service: serviceInfo.name,
    version: serviceInfo.version,
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  };
}

export function createHealthRouter(databaseProbe: DatabaseProbe): Router {
  const router = Router();

  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/live', (_request, response) => {
    const payload: HealthStatus = {
      ...healthBase(),
      status: 'ok',
    };

    response.status(200).json({ data: payload } satisfies HealthEnvelope);
  });

  router.get('/ready', async (request, response) => {
    const startedAt = performance.now();

    try {
      await databaseProbe();
      const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
      const payload: HealthStatus = {
        ...healthBase(),
        status: 'ok',
        checks: {
          database: {
            status: 'up',
            latencyMs,
          },
        },
      };

      response.status(200).json({ data: payload } satisfies HealthEnvelope);
    } catch (error) {
      const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
      logger.warn({ err: error, requestId: request.id }, 'database readiness check failed');

      const payload: HealthStatus = {
        ...healthBase(),
        status: 'degraded',
        checks: {
          database: {
            status: 'down',
            latencyMs,
          },
        },
      };

      response.status(503).json({ data: payload } satisfies HealthEnvelope);
    }
  });

  return router;
}
