import { z } from 'zod';
import { loadEnvironment } from './load-env.js';

loadEnvironment();

const databaseUrlSchema = z
  .string()
  .trim()
  .min(1, 'DATABASE_URL is required')
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'postgres:' || url.protocol === 'postgresql:';
    } catch {
      return false;
    }
  }, 'DATABASE_URL must be a valid PostgreSQL connection string');

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().trim().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    DATABASE_URL: databaseUrlSchema,
    CORS_ORIGIN: z
      .string()
      .trim()
      .min(1)
      .default('http://localhost:5173')
      .refine(
        (value) =>
          value
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean)
            .every((origin) => origin !== '*'),
        'CORS_ORIGIN must list explicit origins because credentials are enabled',
      ),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
    SESSION_IDLE_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  })
  .refine((value) => value.SESSION_IDLE_HOURS <= value.SESSION_TTL_HOURS, {
    message: 'SESSION_IDLE_HOURS must not exceed SESSION_TTL_HOURS',
    path: ['SESSION_IDLE_HOURS'],
  });

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
    .join('\n');

  throw new Error(`Invalid environment configuration:\n${problems}`);
}

const raw = parsed.data;
const corsOrigins = raw.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const env = Object.freeze({
  NODE_ENV: raw.NODE_ENV,
  HOST: raw.HOST,
  PORT: raw.PORT,
  DATABASE_URL: raw.DATABASE_URL,
  LOG_LEVEL: raw.LOG_LEVEL,
  SESSION_TTL_HOURS: raw.SESSION_TTL_HOURS,
  SESSION_IDLE_HOURS: raw.SESSION_IDLE_HOURS,
  CORS_ORIGINS: corsOrigins,
  isProduction: raw.NODE_ENV === 'production',
});

export type Environment = typeof env;
