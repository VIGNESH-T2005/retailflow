import { z } from 'zod';

const webEnvironmentSchema = z.object({
  VITE_API_URL: z
    .string()
    .trim()
    .min(1)
    .default('/api/v1')
    .refine(
      (value) => value.startsWith('/') || /^https?:\/\//.test(value),
      'VITE_API_URL must be an absolute http(s) URL or a path starting with /',
    ),
});

const parsed = webEnvironmentSchema.safeParse(import.meta.env);

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
    .join('\n');

  throw new Error(`Invalid web environment configuration:\n${problems}`);
}

const apiBaseUrl = parsed.data.VITE_API_URL.replace(/\/+$/, '');

export const webEnv = Object.freeze({
  apiBaseUrl,
  mode: import.meta.env.MODE,
  isDevelopment: import.meta.env.DEV,
  isProduction: import.meta.env.PROD,
});
