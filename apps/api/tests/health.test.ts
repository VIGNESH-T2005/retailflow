import {
  apiErrorResponseSchema,
  healthEnvelopeSchema,
  type HealthStatus,
} from '@retailflow/contracts';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import type { DatabaseProbe } from '../src/routes/health.js';

const successfulProbe: DatabaseProbe = () => Promise.resolve();

describe('health endpoints', () => {
  it('reports liveness without touching the database', async () => {
    const probe = vi.fn<DatabaseProbe>(() => Promise.resolve());
    const app = createApp({ checkDatabase: probe });

    const response = await request(app).get('/api/v1/health/live').expect(200);
    const body: unknown = response.body;
    const envelope = healthEnvelopeSchema.parse(body);
    const health: HealthStatus = envelope.data;

    expect(health.status).toBe('ok');
    expect(health.service).toBe('retailflow-api');
    expect(health.environment).toBe('test');
    expect(health.checks).toBeUndefined();
    expect(probe).not.toHaveBeenCalled();
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reports readiness when the database is reachable', async () => {
    const app = createApp({ checkDatabase: successfulProbe });

    const response = await request(app).get('/api/v1/health/ready').expect(200);
    const body: unknown = response.body;
    const envelope = healthEnvelopeSchema.parse(body);

    expect(envelope.data.status).toBe('ok');
    expect(envelope.data.checks?.database.status).toBe('up');
    expect(envelope.data.checks?.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns 503 with a degraded payload when the database is down', async () => {
    const app = createApp({
      checkDatabase: () => Promise.reject(new Error('connection refused')),
    });

    const response = await request(app).get('/api/v1/health/ready').expect(503);
    const body: unknown = response.body;
    const envelope = healthEnvelopeSchema.parse(body);

    expect(envelope.data.status).toBe('degraded');
    expect(envelope.data.checks?.database.status).toBe('down');
    expect(JSON.stringify(body)).not.toContain('connection refused');
  });

  it('echoes a safe caller-supplied request ID', async () => {
    const app = createApp({ checkDatabase: successfulProbe });

    const response = await request(app)
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'caller-request-123')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('caller-request-123');
  });

  it('returns the standard error envelope for unknown routes', async () => {
    const app = createApp({ checkDatabase: successfulProbe });

    const response = await request(app).get('/api/v1/does-not-exist').expect(404);
    const body: unknown = response.body;
    const error = apiErrorResponseSchema.parse(body);

    expect(error.error.code).toBe('NOT_FOUND');
    expect(error.error.requestId).toBe(response.headers['x-request-id']);
  });

  it('returns a validation-safe error for malformed JSON', async () => {
    const app = createApp({ checkDatabase: successfulProbe });

    const response = await request(app)
      .post('/api/v1/health/live')
      .set('Content-Type', 'application/json')
      .send('{"broken":')
      .expect(400);
    const body: unknown = response.body;
    const error = apiErrorResponseSchema.parse(body);

    expect(error.error.code).toBe('INVALID_JSON');
  });
});
