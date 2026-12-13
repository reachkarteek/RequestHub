import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['true', '1', 'yes'].includes(v.toLowerCase())));

export const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  APP_DATABASE_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.coerce.number().int().positive().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  REFRESH_IDLE_HOURS: z.coerce.number().int().positive().default(24),
  COOKIE_SECURE: bool.default(false),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  MAIL_FROM: z.string().default('RequestHub Support <support@srmp.local>'),
  MAILHOG_API_URL: z.string().default('http://localhost:8025'),
  SUPPORT_ADDRESS: z.string().email().default('support@srmp.local'),
  INBOUND_SOURCE: z.enum(['mailhog', 'imap', 'none']).default('mailhog'),
  IMAP_HOST: z.string().optional(),
  IMAP_PORT: z.coerce.number().optional(),
  IMAP_USER: z.string().optional(),
  IMAP_PASSWORD: z.string().optional(),
  APP_BASE_URL: z.string().url().default('http://localhost:8080'),
  ATTACHMENTS_DIR: z.string().default('./data/attachments'),
  LOG_LEVEL: z.string().default('info'),
  OPENAPI_PATH: z.string().optional(),
  JOBS_WORKERS: bool.default(true),
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  AZURE_OPENAI_ENDPOINT: z.string().optional().default(''),
  AZURE_OPENAI_API_KEY: z.string().optional().default(''),
  AZURE_OPENAI_API_VERSION: z.string().optional().default('2024-10-21'),
  AZURE_OPENAI_CHAT_DEPLOYMENT: z.string().optional().default(''),
  AZURE_OPENAI_EMBEDDING_DEPLOYMENT: z.string().optional().default(''),
});

export type Env = z.infer<typeof envSchema>;

/** Validates process env and fails fast with a readable message. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
