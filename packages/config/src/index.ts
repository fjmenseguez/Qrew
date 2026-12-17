import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .default('postgresql://qrew:qrew@localhost:5433/qrew?schema=public'),
  REDIS_URL: z.string().default(''),
  APP_VERSION: z.string().default('0.0.0'),
  TENANT_NAME: z.string().default('DISTILLERY'),
  TENANT_LOGO_URL: z.string().default(''),
  AUTH_LOGIN_MODE: z.enum(['ALL', 'PASSWORD_ONLY', 'SSO_ONLY']).default('ALL'),
  COOKIE_SECURE: z.coerce.boolean().default(false),
  SESSION_DAYS: z.coerce.number().int().positive().default(7),
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  MICROSOFT_CLIENT_ID: z.string().default(''),
  MICROSOFT_CLIENT_SECRET: z.string().default(''),
  MICROSOFT_TENANT: z.string().default('common'),
  MAIL_PROVIDER: z.enum(['console', 'resend', 'webhook']).default('console'),
  MAIL_FROM: z.string().default('Qrew <no-reply@qrew.local>'),
  RESEND_API_KEY: z.string().default(''),
  MAIL_WEBHOOK_URL: z.string().default(''),
  // Base64-encoded 32-byte key (openssl rand -base64 32). Seals organization storage credentials.
  STORAGE_ENCRYPTION_KEY: z.string().default(''),
  // Vercel Cron sends Authorization: Bearer <CRON_SECRET> to /api/v1/cron/humand-sync.
  CRON_SECRET: z.string().default(''),
  // AI Gateway (disabled by default in v1; prepared for future LLM providers).
  AI_GATEWAY_ENABLED: z.coerce.boolean().default(false),
  AI_PROVIDER: z.string().default(''),
});

export type AppEnv = z.infer<typeof envSchema>;

let envFilesApplied = false;

export function applyEnvFiles() {
  if (envFilesApplied) {
    return;
  }
  envFilesApplied = true;
  const cwd = process.cwd();
  for (const file of [resolve(cwd, '.env'), resolve(cwd, '../.env'), resolve(cwd, '../../.env')]) {
    if (existsSync(file)) {
      loadDotenv({ path: file, override: false });
    }
  }
}

function normalizeProcessEnv(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const normalized: NodeJS.ProcessEnv = { ...source };
  for (const [key, value] of Object.entries(normalized)) {
    if (typeof value === 'string') {
      normalized[key] = value.trim();
    }
  }
  const loginMode = normalized.AUTH_LOGIN_MODE?.toUpperCase();
  if (loginMode === 'SSO') {
    normalized.AUTH_LOGIN_MODE = 'SSO_ONLY';
  }
  return normalized;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  if (source === process.env) {
    applyEnvFiles();
  }
  return envSchema.parse(normalizeProcessEnv(source));
}

export function redisConnection(url: string): {
  host: string;
  port: number;
  password: string | undefined;
} {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
  };
}
