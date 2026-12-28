import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load repo-root .env when running from apps/api (without overriding explicit process env)
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const DEV_ACCESS_SECRET = 'dev-only-access-secret-change-in-production-32ch';
const DEV_REFRESH_SECRET = 'dev-only-refresh-secret-change-in-production-32ch';
const DEV_AI_TOKEN = 'dev-internal-ai-token';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.string().default('info'),
    API_PORT: z.coerce.number().int().positive().default(4000),
    WEB_URL: z.string().default('http://localhost:5173'),
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/opspilot'),
    MONGODB_DB_NAME: z.string().default('opspilot'),
    JWT_ACCESS_SECRET: z.string().min(16).default(DEV_ACCESS_SECRET),
    JWT_REFRESH_SECRET: z.string().min(16).default(DEV_REFRESH_SECRET),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
    COOKIE_SECURE: z
      .union([z.boolean(), z.string()])
      .default(false)
      .transform((v) => v === true || String(v).toLowerCase() === 'true'),
    AI_SERVICE_URL: z.string().default('http://localhost:8000'),
    AI_SERVICE_TOKEN: z.string().min(1).default(DEV_AI_TOKEN),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    GITHUB_APP_ID: z.string().optional(),
    GITHUB_APP_SLUG: z.string().optional(),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),
    GITHUB_PRIVATE_KEY_PATH: z.string().optional(),
    GITHUB_WEBHOOK_SECRET: z.string().optional(),
    GITHUB_CALLBACK_URL: z.string().optional(),
    GITHUB_INSTALLATION_ID: z.string().optional(),
    OIDC_CLIENT_ID: z.string().optional(),
    OIDC_CLIENT_SECRET: z.string().optional(),
    OIDC_CALLBACK_URL: z.string().optional(),
    OIDC_JWKS_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
    GEMINI_API_KEY: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (data.JWT_ACCESS_SECRET === DEV_ACCESS_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_ACCESS_SECRET'],
          message: 'Must not use default development secret in production',
        });
      }
      if (data.JWT_REFRESH_SECRET === DEV_REFRESH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'Must not use default development secret in production',
        });
      }
      if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in production',
        });
      }
      if (data.AI_SERVICE_TOKEN === DEV_AI_TOKEN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AI_SERVICE_TOKEN'],
          message: 'Must not use default development AI_SERVICE_TOKEN in production',
        });
      }
      if (!data.COOKIE_SECURE) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['COOKIE_SECURE'],
          message: 'COOKIE_SECURE must be true in production',
        });
      }
    }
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
