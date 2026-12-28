import { Router } from 'express';
import { getDatabaseHealthDetails } from '../config/db.js';
import { env } from '../config/env.js';
import { isRedisReady } from '../queues/githubQueue.js';
import { getSocketAdapterStatus } from '../realtime/socket.js';
import { isGitHubAppConfigured } from '../services/github.js';
export const healthRouter = Router();
healthRouter.get('/health', (_req, res) => {
    res.json({
        status: 'ok',
        service: 'opspilot-api',
        timestamp: new Date().toISOString(),
    });
});
healthRouter.get('/ready', async (_req, res) => {
    const dbHealth = await getDatabaseHealthDetails();
    const ready = dbHealth.ready && dbHealth.transactions;
    const status = ready ? 'ready' : 'degraded';
    res.status(ready ? 200 : 503).json({
        status,
        service: 'opspilot-api',
        checks: {
            mongodb: dbHealth.ready ? 'up' : 'down',
            dbLatencyMs: dbHealth.pingMs,
            mongoTopology: dbHealth.topology,
            mongoTransactions: dbHealth.transactions ? 'supported' : 'unsupported',
            redis: isRedisReady() ? 'up' : 'offline-inline-fallback',
            socketAdapter: getSocketAdapterStatus().mode,
            githubAppConfigured: isGitHubAppConfigured(),
            geminiConfigured: Boolean(env.GEMINI_API_KEY),
            openaiConfigured: Boolean(env.OPENAI_API_KEY),
            anthropicConfigured: Boolean(env.ANTHROPIC_API_KEY),
        },
        timestamp: new Date().toISOString(),
    });
});
