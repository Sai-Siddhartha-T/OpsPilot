import pino from 'pino';
import { env } from './env.js';
export const logger = pino({
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-hub-signature"]',
            'req.headers["x-hub-signature-256"]',
            'req.headers["x-api-key"]',
            'req.headers["x-service-token"]',
            '*.password',
            '*.passwordHash',
            '*.token',
            '*.refreshToken',
            '*.privateKey',
            '*.webhookSecret',
            '*.apiKey',
        ],
        censor: '[REDACTED]',
    },
    base: {
        service: 'opspilot-api',
        env: env.NODE_ENV,
    },
});
