import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { corsOrigins, env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { safeRateLimitKeyGenerator } from './middleware/clientIp.js';
import { metricsMiddleware, renderPrometheusMetrics } from './middleware/metrics.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { traceContextMiddleware } from './middleware/tracing.js';
import { aiRouter } from './routes/ai.js';
import { authRouter } from './routes/auth.js';
import { brainRouter } from './routes/brain.js';
import { coderRouter } from './routes/coder.js';
import { engineeringRouter } from './routes/engineering.js';
import { enterpriseRouter } from './routes/enterprise.js';
import { githubCallbackRouter, githubRouter, githubWebhookRouter } from './routes/github.js';
import { healthRouter } from './routes/health.js';
import { internalAgentRouter } from './routes/internalAgent.js';
import { jarvisRouter } from './routes/jarvis.js';
import { mcpRouter } from './routes/mcp.js';
import { opsRouter } from './routes/ops.js';
import { orgsRouter } from './routes/orgs.js';
import { predictionsRouter } from './routes/predictions.js';
import { realtimeRouter } from './routes/realtime.js';
import { sandboxRouter } from './routes/sandbox.js';
import { scimRouter } from './routes/scim.js';
import { sreRouter } from './routes/sre.js';
import { ssoRouter } from './routes/sso.js';
import { voiceRouter } from './routes/voice.js';
import { workflowsRouter } from './routes/workflows.js';
export function createApp() {
    const app = express();
    app.set('trust proxy', 1);
    app.use(requestIdMiddleware);
    app.use(traceContextMiddleware);
    app.use(metricsMiddleware);
    app.use(helmet());
    app.use(cors({
        origin: corsOrigins,
        credentials: true,
    }));
    if (env.NODE_ENV !== 'test') {
        app.use(pinoHttp({
            logger,
            genReqId: (req) => req.requestId,
        }));
    }
    app.use(rateLimit({
        windowMs: 15 * 60 * 1000,
        max: env.NODE_ENV === 'production' ? 300 : 1000,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: safeRateLimitKeyGenerator,
    }));
    app.use(cookieParser());
    app.use(express.json({
        limit: '2mb',
        verify: (req, _res, buf) => {
            req.rawBody = buf;
        },
    }));
    app.use('/', healthRouter);
    app.get('/metrics', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; version=0.0.4');
        res.send(renderPrometheusMetrics());
    });
    app.use('/api/v1/webhooks', githubWebhookRouter);
    app.use('/api/v1/auth/sso', ssoRouter);
    app.use('/api/v1/auth', authRouter);
    app.use('/api/v1/internal/agent', internalAgentRouter);
    app.use('/api/v1/scim/v2', scimRouter);
    app.use('/api/v1/orgs', orgsRouter);
    app.use('/api/v1/github', githubCallbackRouter);
    app.use('/api/v1/github', githubRouter);
    app.use('/api/v1/brain', brainRouter);
    app.use('/api/v1/ai', aiRouter);
    app.use('/api/v1/coder', coderRouter);
    app.use('/api/v1/sandbox', sandboxRouter);
    app.use('/api/v1/realtime', realtimeRouter);
    app.use('/api/v1/ops', opsRouter);
    app.use('/api/v1/predictions', predictionsRouter);
    app.use('/api/v1/sre', sreRouter);
    app.use('/api/v1/voice', voiceRouter);
    app.use('/api/v1/workflows', workflowsRouter);
    app.use('/api/v1/enterprise', enterpriseRouter);
    app.use('/api/v1/jarvis', jarvisRouter);
    app.use('/api/v1/mcp', mcpRouter);
    app.use('/api/v1', engineeringRouter);
    app.use((_req, res) => {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
    });
    app.use(errorHandler);
    return app;
}
