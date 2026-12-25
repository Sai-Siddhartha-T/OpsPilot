import { Router } from 'express';
import { isDatabaseReady } from '../config/db.js';
import { env } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'opspilot-api',
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/ready', (_req, res) => {
  const dbReady = isDatabaseReady();
  const status = dbReady ? 'ready' : 'degraded';

  res.status(dbReady ? 200 : 503).json({
    status,
    service: 'opspilot-api',
    checks: {
      mongodb: dbReady ? 'up' : 'down',
      githubAppConfigured: Boolean(env.GITHUB_APP_ID && env.GITHUB_PRIVATE_KEY_PATH),
      geminiConfigured: Boolean(env.GEMINI_API_KEY),
      openaiConfigured: Boolean(env.OPENAI_API_KEY),
      anthropicConfigured: Boolean(env.ANTHROPIC_API_KEY),
    },
    timestamp: new Date().toISOString(),
  });
});
