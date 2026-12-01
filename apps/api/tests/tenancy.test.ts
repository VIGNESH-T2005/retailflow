import { apiErrorResponseSchema } from '@retailflow/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { createAgent, createOrganization, registerUser, resetDatabase } from './helpers.js';

describe('tenant isolation', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('returns 404 instead of 403 when accessing another organization', async () => {
    const ownerA = await registerUser('owner-a@example.test', 'Owner A');
    const ownerB = await registerUser('owner-b@example.test', 'Owner B');
    const outsider = await registerUser('outsider@example.test', 'Outsider');

    const organizationA = await createOrganization(ownerA.agent, 'Alpha Market', 'alpha-market');
    const organizationB = await createOrganization(ownerB.agent, 'Beta Market', 'beta-market');

    for (const path of [
      `/api/v1/orgs/${organizationB.id}`,
      `/api/v1/orgs/${organizationB.id}/members`,
      `/api/v1/orgs/${organizationB.id}/branches`,
      `/api/v1/orgs/${organizationB.id}/roles`,
    ]) {
      const response = await ownerA.agent.get(path).expect(404);
      const error = apiErrorResponseSchema.parse(response.body);
      expect(error.error.code).toBe('NOT_FOUND');
      expect(error.error.message).toBe('Organization not found.');
      expect(JSON.stringify(response.body)).not.toContain('Beta Market');
    }

    const writeAttempt = await ownerA.agent
      .post(`/api/v1/orgs/${organizationB.id}/branches`)
      .send({ name: 'Cross Tenant Branch', code: 'CROSS' })
      .expect(404);
    expect(apiErrorResponseSchema.parse(writeAttempt.body).error.code).toBe('NOT_FOUND');

    expect(
      await prisma.branch.count({
        where: { organizationId: organizationB.id, code: 'CROSS' },
      }),
    ).toBe(0);

    const memberWriteAttempt = await ownerA.agent
      .post(`/api/v1/orgs/${organizationB.id}/members`)
      .send({ email: outsider.email, roleKey: 'cashier' })
      .expect(404);
    expect(apiErrorResponseSchema.parse(memberWriteAttempt.body).error.code).toBe('NOT_FOUND');

    await ownerB.agent.get(`/api/v1/orgs/${organizationB.id}`).expect(200);
    await ownerB.agent.get(`/api/v1/orgs/${organizationA.id}`).expect(404);

    await outsider.agent.get(`/api/v1/orgs/${organizationA.id}`).expect(404);
  });

  it('rejects unauthenticated and malformed organization identifiers', async () => {
    const owner = await registerUser('owner@example.test', 'Owner');
    const organization = await createOrganization(owner.agent, 'Alpha Market', 'alpha-market');

    const unauthenticated = await createAgent()
      .get(`/api/v1/orgs/${organization.id}/members`)
      .expect(401);
    expect(apiErrorResponseSchema.parse(unauthenticated.body).error.code).toBe('UNAUTHENTICATED');

    await owner.agent.get('/api/v1/orgs/not-a-uuid').expect(404);
    await owner.agent.get('/api/v1/orgs/00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('lists only memberships owned by the requesting account', async () => {
    const ownerA = await registerUser('owner-a@example.test', 'Owner A');
    const ownerB = await registerUser('owner-b@example.test', 'Owner B');

    await createOrganization(ownerA.agent, 'Alpha Market', 'alpha-market');
    await createOrganization(ownerB.agent, 'Beta Market', 'beta-market');

    const response = await ownerA.agent.get('/api/v1/orgs').expect(200);
    const body = response.body as { data: Array<{ name: string }> };
    expect(body.data.map((organization) => organization.name)).toEqual(['Alpha Market']);
  });

  it('prevents a membership from referencing a role in another organization', async () => {
    const ownerA = await registerUser('owner-a@example.test', 'Owner A');
    const ownerB = await registerUser('owner-b@example.test', 'Owner B');
    const outsider = await registerUser('outsider@example.test', 'Outsider');

    const organizationA = await createOrganization(ownerA.agent, 'Alpha Market', 'alpha-market');
    const organizationB = await createOrganization(ownerB.agent, 'Beta Market', 'beta-market');

    const foreignRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: organizationB.id, key: 'cashier' } },
      select: { id: true },
    });

    await expect(
      prisma.membership.create({
        data: {
          organizationId: organizationA.id,
          userId: outsider.id,
          roleId: foreignRole.id,
        },
      }),
    ).rejects.toThrow(/membership role must belong to the same organization/);

    await expect(
      prisma.role.update({
        where: { id: foreignRole.id },
        data: { organizationId: organizationA.id },
      }),
    ).rejects.toThrow(/role organization cannot be changed/);
  });

  it('keeps audit logs append-only', async () => {
    const owner = await registerUser('owner@example.test', 'Owner');
    await createOrganization(owner.agent, 'Alpha Market', 'alpha-market');

    const audit = await prisma.auditLog.findFirstOrThrow({ select: { id: true } });

    await expect(
      prisma.auditLog.update({
        where: { id: audit.id },
        data: { action: 'tampered' },
      }),
    ).rejects.toThrow(/audit_logs are append-only/);

    await expect(prisma.auditLog.delete({ where: { id: audit.id } })).rejects.toThrow(
      /audit_logs are append-only/,
    );
  });
});
