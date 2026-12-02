import {
  authSessionEnvelopeSchema,
  type AuthSession,
  type LoginRequest,
} from '@retailflow/contracts';
import { z } from 'zod';
import { ApiRequestError, apiRequest } from '@/lib/api-client';

export const sessionQueryKey = ['auth', 'session'] as const;

export async function fetchSession(signal?: AbortSignal): Promise<AuthSession | null> {
  try {
    const envelope = await apiRequest('/auth/me', {
      schema: authSessionEnvelopeSchema,
      ...(signal ? { signal } : {}),
    });

    return envelope.data;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      return null;
    }

    throw error;
  }
}

export async function loginRequest(input: LoginRequest): Promise<AuthSession> {
  const envelope = await apiRequest('/auth/login', {
    schema: authSessionEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function logoutRequest(): Promise<void> {
  await apiRequest('/auth/logout', {
    schema: z.unknown(),
    method: 'POST',
  });
}
