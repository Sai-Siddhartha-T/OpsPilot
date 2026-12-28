import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { ensureDatabaseIndexes } from './config/indexes.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeGitHubQueue, initGitHubQueue } from './queues/githubQueue.js';
import { closeSocketServer, initSocketServer } from './realtime/socket.js';
import { startSandboxLeaseReaper, stopSandboxLeaseReaper } from './services/sandboxReaper.js';
import { startOutboxPublisher, stopOutboxPublisher } from './services/outbox.js';

const SHUTDOWN_TIMEOUT_MS = Number(process.env.SHUTDOWN_TIMEOUT_MS || 10_000);

async function main() {
  await connectDatabase();
  await ensureDatabaseIndexes();
  await startSandboxLeaseReaper();
  await initGitHubQueue();

  const app = createApp();
  const server = http.createServer(app);

  // Allow disabling Socket.IO in stateless/headless deployments
  const socketsEnabled = process.env.DISABLE_SOCKETS !== 'true';
  if (socketsEnabled) {
    await initSocketServer(server);
  } else {
    logger.info('Socket.IO server disabled via DISABLE_SOCKETS=true');
  }
  startOutboxPublisher();

  server.on('error', (err) => {
    logger.fatal({ err, code: err.code, port: env.API_PORT }, 'HTTP server failed to bind or errored');
    process.exit(1);
  });

  server.listen(env.API_PORT, () => {
    logger.info({ port: env.API_PORT, env: env.NODE_ENV, socketsEnabled }, 'OpsPilot API listening');
  });

  let shuttingDown = false;
  const shutdown = (signal, exitCode = 0) => {
    if (shuttingDown) {
      logger.warn({ signal }, 'Shutdown already in progress; ignoring duplicate signal');
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down gracefully...');

    // Force-exit fallback so hung sockets or DB/queue disconnects cannot stall shutdown
    const forceTimer = setTimeout(() => {
      logger.error({ signal, timeoutMs: SHUTDOWN_TIMEOUT_MS }, 'Forced shutdown after timeout');
      process.exit(exitCode || 1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceTimer.unref?.();

    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'Error while closing HTTP server');
      }
      try {
        stopSandboxLeaseReaper();
        stopOutboxPublisher();
      } catch (err) {
        logger.error({ err }, 'Error stopping sandbox lease reaper during shutdown');
      }
      try {
        await closeSocketServer();
      } catch (err) {
        logger.error({ err }, 'Error closing Socket.IO server during shutdown');
      }
      try {
        await closeGitHubQueue();
      } catch (err) {
        logger.error({ err }, 'Error closing GitHub queue during shutdown');
      }
      try {
        await disconnectDatabase();
      } catch (err) {
        logger.error({ err }, 'Error disconnecting database during shutdown');
      }
      clearTimeout(forceTimer);
      process.exit(closeErr ? 1 : exitCode);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT', 0));
  process.on('SIGTERM', () => shutdown('SIGTERM', 0));

  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled promise rejection');
    shutdown('unhandledRejection', 1);
  });

  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    shutdown('uncaughtException', 1);
  });
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start OpsPilot API');
  process.exit(1);
});
