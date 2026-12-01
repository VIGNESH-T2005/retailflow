import { healthEnvelopeSchema, type HealthStatus } from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export async function fetchHealth(signal?: AbortSignal): Promise<HealthStatus> {
  const envelope = await apiRequest('/health/ready', {
    schema: healthEnvelopeSchema,
    allowStatuses: [503],
    timeoutMs: 8_000,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}
