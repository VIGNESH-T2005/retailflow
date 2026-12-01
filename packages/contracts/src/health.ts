import { z } from 'zod';

export const environmentSchema = z.enum(['development', 'test', 'production']);
export const serviceNameSchema = z.literal('retailflow-api');

export const healthCheckSchema = z.object({
  status: z.enum(['up', 'down']),
  latencyMs: z.number().int().nonnegative(),
});

export const healthStatusSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: serviceNameSchema,
  version: z.string().min(1),
  environment: environmentSchema,
  timestamp: z.iso.datetime(),
  uptimeSeconds: z.number().int().nonnegative(),
  checks: z
    .object({
      database: healthCheckSchema,
    })
    .optional(),
});

export const healthEnvelopeSchema = z.object({
  data: healthStatusSchema,
});

export type Environment = z.infer<typeof environmentSchema>;
export type HealthCheck = z.infer<typeof healthCheckSchema>;
export type HealthStatus = z.infer<typeof healthStatusSchema>;
export type HealthEnvelope = z.infer<typeof healthEnvelopeSchema>;
