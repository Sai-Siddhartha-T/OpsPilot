import pino from 'pino';
import { env } from './env.js';
export const logger = pino({
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            '*.password',
            '*.passwordHash',
            '*.token',
            '*.refreshToken',
            '*.privateKey',
        ],
        censor: '[REDACTED]',
    },
    base: {
        service: 'opspilot-api',
        env: env.NODE_ENV,
    },
});
