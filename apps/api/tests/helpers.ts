import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

export const TEST_PASSWORD = 'RetailFlow!Test2026';

export const testApp: Express = createApp();

export function createAgent() {
  return request.agent(testApp);
}

export type TestAgent = ReturnType<typeof createAgent>;

export async function resetDatabase(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured for tests.');
  }

  const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '');
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to reset non-test database "${databaseName}". Set TEST_DATABASE_URL to a *_test database.`,
    );
  }

  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "audit_logs", "sessions", "memberships", "role_permissions", "roles", "branches", "organizations", "users" RESTART IDENTITY CASCADE',
  );
}

export interface RegisteredUser {
  id: string;
  email: string;
  displayName: string;
  agent: TestAgent;
  password: string;
}

export async function registerUser(
  email: string,
  displayName: string,
  password: string = TEST_PASSWORD,
): Promise<RegisteredUser> {
  const agent = createAgent();
  const response = await agent
    .post('/api/v1/auth/register')
    .send({ email, displayName, password })
    .expect(201);

  const body = response.body as {
    data: { user: { id: string; email: string; displayName: string } };
  };

  return {
    id: body.data.user.id,
    email: body.data.user.email,
    displayName: body.data.user.displayName,
    agent,
    password,
  };
}

export async function loginUser(email: string, password: string): Promise<TestAgent> {
  const agent = createAgent();
  await agent.post('/api/v1/auth/login').send({ email, password }).expect(200);
  return agent;
}

export async function createOrganization(
  agent: TestAgent,
  name: string,
  slug: string,
): Promise<{ id: string }> {
  const response = await agent.post('/api/v1/orgs').send({ name, slug }).expect(201);

  const body = response.body as { data: { id: string } };
  return { id: body.data.id };
}

export function sessionCookie(response: {
  headers: Record<string, string | string[] | undefined>;
}): string {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header : [header];
  const session = cookies.find((cookie) => cookie?.startsWith('retailflow_session='));

  if (!session) {
    throw new Error('Session cookie was not set.');
  }

  return session.split(';')[0] ?? '';
}
