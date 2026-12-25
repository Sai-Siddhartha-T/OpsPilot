import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load repo-root .env when running from apps/api
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();
const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.string().default('info'),
    API_PORT: z.coerce.number().int().positive().default(4000),
    WEB_URL: z.string().default('http://localhost:5173'),
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/opspilot'),
    MONGODB_DB_NAME: z.string().default('opspilot'),
    JWT_ACCESS_SECRET: z
        .string()
        .min(16)
        .default('dev-only-access-secret-change-in-production-32ch'),
    JWT_REFRESH_SECRET: z
        .string()
        .min(16)
        .default('dev-only-refresh-secret-change-in-production-32ch'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
    COOKIE_SECURE: z
        .string()
        .transform((v) => v === 'true')
        .default('false'),
    AI_SERVICE_URL: z.string().default('http://localhost:8000'),
    AI_SERVICE_TOKEN: z.string().default('dev-internal-ai-token'),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    GITHUB_APP_ID: z.string().optional(),
    GITHUB_APP_SLUG: z.string().optional(),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),
    GITHUB_PRIVATE_KEY_PATH: z.string().optional(),
    GITHUB_WEBHOOK_SECRET: z.string().optional(),
    GITHUB_CALLBACK_URL: z.string().optional(),
    GITHUB_INSTALLATION_ID: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
});
const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
    console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
    process.exit(1);
}
export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
