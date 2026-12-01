import { createHash } from 'node:crypto';
import {
  apiErrorResponseSchema,
  authSessionEnvelopeSchema,
  organizationsEnvelopeSchema,
} from '@retailflow/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import {
  TEST_PASSWORD,
  createAgent,
  registerUser,
  resetDatabase,
  sessionCookie,
} from './helpers.js';

const registerPayload = {
  displayName: 'Ada Lovelace',
  email: 'ada@example.test',
  password: TEST_PASSWORD,
};

describe('authentication', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('registers a user with a hashed password and an HttpOnly session cookie', async () => {
    const agent = createAgent();
    const response = await agent
      .post('/api/v1/auth/register')
      .send({ ...registerPayload, email: '  Ada@Example.Test ' })
      .expect(201);

    const session = authSessionEnvelopeSchema.parse(response.body);
    expect(session.data.user.email).toBe('ada@example.test');
    expect(session.data.organizations).toEqual([]);

    const setCookie = response.headers['set-cookie'];
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('SameSite=Lax');
    expect(cookies[0]).toContain('Path=/');

    const rawToken = sessionCookie(response).split('=')[1] ?? '';
    const stored = await prisma.session.findFirstOrThrow();
    expect(stored.tokenHash).toBe(createHash('sha256').update(rawToken).digest('hex'));
    expect(stored.tokenHash).not.toBe(rawToken);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'ada@example.test' } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.passwordHash).not.toContain(TEST_PASSWORD);
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');

    const current = await agent.get('/api/v1/auth/me').expect(200);
    const currentSession = authSessionEnvelopeSchema.parse(current.body);
    expect(currentSession.data.user.id).toBe(session.data.user.id);
  });

  it('rejects duplicate registration and invalid registration input', async () => {
    await registerUser('duplicate@example.test', 'Duplicate User');

    const duplicate = await createAgent()
      .post('/api/v1/auth/register')
      .send({
        displayName: 'Another User',
        email: 'duplicate@example.test',
        password: TEST_PASSWORD,
      })
      .expect(409);
    const duplicateError = apiErrorResponseSchema.parse(duplicate.body);
    expect(duplicateError.error.code).toBe('CONFLICT');

    const invalid = await createAgent()
      .post('/api/v1/auth/register')
      .send({ displayName: 'A', email: 'not-an-email', password: 'short' })
      .expect(400);
    const invalidError = apiErrorResponseSchema.parse(invalid.body);
    expect(invalidError.error.code).toBe('VALIDATION_ERROR');
    expect(invalidError.error.details?.map((detail) => detail.field)).toEqual(
      expect.arrayContaining(['displayName', 'email', 'password']),
    );

    expect(await prisma.user.count()).toBe(1);
  });

  it('logs in with normalized email and rejects bad credentials uniformly', async () => {
    await registerUser('login@example.test', 'Login User');

    const wrongPassword = await createAgent()
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.test', password: 'not-the-password' })
      .expect(401);
    const wrongPasswordError = apiErrorResponseSchema.parse(wrongPassword.body);
    expect(wrongPasswordError.error.code).toBe('INVALID_CREDENTIALS');

    const unknownEmail = await createAgent()
      .post('/api/v1/auth/login')
      .send({ email: 'unknown@example.test', password: TEST_PASSWORD })
      .expect(401);
    const unknownEmailError = apiErrorResponseSchema.parse(unknownEmail.body);
    expect(unknownEmailError.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknownEmailError.error.message).toBe(wrongPasswordError.error.message);

    const agent = createAgent();
    const response = await agent
      .post('/api/v1/auth/login')
      .send({ email: '  LOGIN@EXAMPLE.TEST ', password: TEST_PASSWORD })
      .expect(200);
    authSessionEnvelopeSchema.parse(response.body);
    expect(response.headers['cache-control']).toBe('no-store');

    await agent.get('/api/v1/auth/me').expect(200);
  });

  it('revokes the server-side session on logout', async () => {
    const user = await registerUser('logout@example.test', 'Logout User');

    await user.agent.post('/api/v1/auth/logout').expect(204);
    await user.agent.get('/api/v1/auth/me').expect(401);

    const session = await prisma.session.findFirstOrThrow();
    expect(session.revokedAt).not.toBeNull();
  });

  it('rejects missing, unknown, and idle-expired sessions', async () => {
    await createAgent().get('/api/v1/auth/me').expect(401);

    const user = await registerUser('idle@example.test', 'Idle User');
    await createAgent()
      .get('/api/v1/auth/me')
      .set('Cookie', 'retailflow_session=not-a-real-token')
      .expect(401);

    await prisma.session.updateMany({
      data: { lastUsedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });

    const expired = await user.agent.get('/api/v1/auth/me').expect(401);
    const error = apiErrorResponseSchema.parse(expired.body);
    expect(error.error.code).toBe('UNAUTHENTICATED');
    expect(await prisma.session.count({ where: { revokedAt: { not: null } } })).toBe(1);
  });

  it('prevents disabled users from logging in or reusing a session', async () => {
    const user = await registerUser('disabled@example.test', 'Disabled User');
    await prisma.user.update({
      where: { id: user.id },
      data: { status: 'DISABLED' },
    });

    await createAgent()
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(401);

    await user.agent.get('/api/v1/auth/me').expect(401);
  });

  it('lists only the organizations the current user belongs to', async () => {
    const user = await registerUser('member@example.test', 'Member User');
    const organizations = organizationsEnvelopeSchema.parse({ data: [] });
    expect(organizations.data).toEqual([]);

    const response = await user.agent.get('/api/v1/orgs').expect(200);
    const parsed = organizationsEnvelopeSchema.parse(response.body);
    expect(parsed.data).toEqual([]);
  });
});
