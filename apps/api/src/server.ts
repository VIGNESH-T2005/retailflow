import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { disconnectDatabase } from './lib/prisma.js';

const app = createApp();
const server = createServer(app);

server.requestTimeout = 30_000;
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

server.on('error', (error) => {
  logger.fatal({ err: error }, 'HTTP server failed');
  process.exit(1);
});

server.listen(env.PORT, env.HOST, () => {
  logger.info(
    {
      host: env.HOST,
      port: env.PORT,
      environment: env.NODE_ENV,
      health: `http://localhost:${env.PORT}/api/v1/health/live`,
    },
    'RetailFlow API listening',
  );
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  logger.info({ signal }, 'Shutting down RetailFlow API');

  const forceExitTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close((error) => {
    void (async () => {
      try {
        await disconnectDatabase();
      } catch (disconnectError) {
        logger.error({ err: disconnectError }, 'Failed to disconnect from PostgreSQL');
      } finally {
        clearTimeout(forceExitTimer);
      }

      if (error) {
        logger.error({ err: error }, 'HTTP server closed with an error');
        process.exit(1);
      }

      process.exit(0);
    })();
  });

  server.closeIdleConnections();
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception');
  process.exit(1);
});
