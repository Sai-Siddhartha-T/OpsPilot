import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeGitHubQueue, initGitHubQueue } from './queues/githubQueue.js';
import { initSocketServer } from './realtime/socket.js';
async function main() {
    await connectDatabase();
    await initGitHubQueue();
    const app = createApp();
    const server = http.createServer(app);
    initSocketServer(server);
    server.listen(env.API_PORT, () => {
        logger.info({ port: env.API_PORT, env: env.NODE_ENV }, 'OpsPilot API listening');
    });
    const shutdown = async (signal) => {
        logger.info({ signal }, 'Shutting down gracefully...');
        server.close(async () => {
            await closeGitHubQueue();
            await disconnectDatabase();
            process.exit(0);
        });
    };
    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
main().catch((err) => {
    logger.fatal({ err }, 'Failed to start OpsPilot API');
    process.exit(1);
});
