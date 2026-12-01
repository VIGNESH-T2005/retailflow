import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { checkDatabase } from './lib/prisma.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import { requestId } from './middleware/request-id.js';
import { enforceTrustedOrigin } from './middleware/trusted-origin.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { organizationRouter } from './modules/organizations/organization.routes.js';
import { createHealthRouter, type DatabaseProbe } from './routes/health.js';

export interface AppDependencies {
  checkDatabase?: DatabaseProbe;
}

function getRequestId(request: unknown): string {
  return (request as Request).id;
}

export function createApp(dependencies: AppDependencies = {}): Express {
  const app = express();

  app.disable('x-powered-by');

  if (env.isProduction) {
    app.set('trust proxy', 1);
  }

  app.use(requestId);
  app.use(
    pinoHttp<Request, Response>({
      logger,
      genReqId: getRequestId,
      customProps: (request) => ({ requestId: getRequestId(request) }),
      autoLogging: {
        ignore: (request) => request.url?.startsWith('/api/v1/health') ?? false,
      },
      customLogLevel: (_request, response, error) => {
        if (error || response.statusCode >= 500) {
          return 'error';
        }

        if (response.statusCode >= 400) {
          return 'warn';
        }

        return 'info';
      },
    }),
  );

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Accept',
        'Authorization',
        'Content-Type',
        'Idempotency-Key',
        'X-Request-Id',
      ],
      exposedHeaders: [
        'X-Request-Id',
        'Idempotent-Replay',
        'RateLimit-Limit',
        'RateLimit-Remaining',
        'RateLimit-Reset',
        'Retry-After',
      ],
      maxAge: 86_400,
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb', type: 'application/json' }));
  app.use(enforceTrustedOrigin);

  app.use('/api/v1/health', createHealthRouter(dependencies.checkDatabase ?? checkDatabase));
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/orgs', organizationRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
