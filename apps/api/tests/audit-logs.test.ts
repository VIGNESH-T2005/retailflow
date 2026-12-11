import { auditLogsEnvelopeSchema, rolesEnvelopeSchema } from '@retailflow/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayBusinessDate } from '../src/lib/business-time.js';
import { createOrganization, registerUser, resetDatabase } from './helpers.js';

interface TeamFixture {
  owner: Awaited<ReturnType<typeof registerUser>>;
  manager: Awaited<ReturnType<typeof registerUser>>;
  cashier: Awaited<ReturnType<typeof registerUser>>;
  organizationId: string;
}

async function createTeamFixture(): Promise<TeamFixture> {
  const owner = await registerUser('owner@example.test', 'Olivia Owner');
  const organization = await createOrganization(
    owner.agent,
    'Riverside Market',
    'riverside-market',
  );
  const manager = await registerUser('manager@example.test', 'Mia Manager');
  const cashier = await registerUser('cashier@example.test', 'Charlie Cashier');

  await owner.agent
    .post(`/api/v1/orgs/${organization.id}/members`)
    .send({ email: manager.email, roleKey: 'manager' })
    .expect(201);

  await owner.agent
    .post(`/api/v1/orgs/${organization.id}/members`)
    .send({ email: cashier.email, roleKey: 'cashier' })
    .expect(201);

  return {
    owner,
    manager,
    cashier,
    organizationId: organization.id,
  };
}

function auditPath(organizationId: string, query = ''): string {
  return `/api/v1/orgs/${organizationId}/audit-logs${query}`;
}

describe('audit logs', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('returns tenant-scoped history newest-first with pagination metadata', async () => {
    const fixture = await createTeamFixture();

    const response = await fixture.owner.agent
      .get(auditPath(fixture.organizationId, '?page=1&pageSize=2'))
      .expect(200);
    const body = auditLogsEnvelopeSchema.parse(response.body);

    expect(body.data).toHaveLength(2);
    expect(body.meta).toMatchObject({ page: 1, pageSize: 2, total: 4, totalPages: 2 });
    expect(body.data[0]?.action).toBe('membership.added');
    expect(body.data[0]?.actor).toMatchObject({
      id: fixture.owner.id,
      displayName: 'Olivia Owner',
      email: 'owner@example.test',
    });
    expect(body.data[0]?.targetType).toBe('membership');
    const newestRoleKey = (body.data[0]?.metadata as { roleKey?: string } | null)?.roleKey;
    expect(['manager', 'cashier']).toContain(newestRoleKey);
    expect(body.data[0]?.outcome).toBe('SUCCESS');
    expect(new Date(body.data[0]?.createdAt ?? 0).getTime()).toBeGreaterThanOrEqual(
      new Date(body.data[1]?.createdAt ?? 0).getTime(),
    );

    const secondPage = await fixture.owner.agent
      .get(auditPath(fixture.organizationId, '?page=2&pageSize=2'))
      .expect(200);
    const secondBody = auditLogsEnvelopeSchema.parse(secondPage.body);
    expect(secondBody.data).toHaveLength(2);
    expect(secondBody.data.map((entry) => entry.action).sort()).toEqual([
      'branch.created',
      'organization.created',
    ]);
  });

  it('filters by action, actor, outcome, search text, and business-date range', async () => {
    const fixture = await createTeamFixture();

    const memberEntries = await fixture.owner.agent
      .get(auditPath(fixture.organizationId, '?action=membership.added&pageSize=100'))
      .expect(200);
    const memberBody = auditLogsEnvelopeSchema.parse(memberEntries.body);
    expect(memberBody.data).toHaveLength(2);
    expect(memberBody.data.every((entry) => entry.action === 'membership.added')).toBe(true);

    const actorEntries = await fixture.owner.agent
      .get(auditPath(fixture.organizationId, `?actorUserId=${fixture.owner.id}`))
      .expect(200);
    expect(auditLogsEnvelopeSchema.parse(actorEntries.body).data).toHaveLength(4);

    const searchEntries = await fixture.owner.agent
      .get(auditPath(fixture.organizationId, '?q=membership'))
      .expect(200);
    const searchBody = auditLogsEnvelopeSchema.parse(searchEntries.body);
    expect(searchBody.data).toHaveLength(2);
    expect(searchBody.data.every((entry) => entry.action.includes('membership'))).toBe(true);

    const outcomeEntries = await fixture.owner.agent
      .get(auditPath(fixture.organizationId, '?outcome=FAILURE'))
      .expect(200);
    expect(auditLogsEnvelopeSchema.parse(outcomeEntries.body).data).toHaveLength(0);

    const todayEntries = await fixture.owner.agent
      .get(
        auditPath(
          fixture.organizationId,
          `?from=${todayBusinessDate('Asia/Kolkata')}&to=${todayBusinessDate('Asia/Kolkata')}`,
        ),
      )
      .expect(200);
    expect(auditLogsEnvelopeSchema.parse(todayEntries.body).data).toHaveLength(4);

    const futureEntries = await fixture.owner.agent
      .get(auditPath(fixture.organizationId, '?from=2099-01-01'))
      .expect(200);
    expect(auditLogsEnvelopeSchema.parse(futureEntries.body).data).toHaveLength(0);

    await fixture.owner.agent
      .get(auditPath(fixture.organizationId, '?from=2026-12-31&to=2026-01-01'))
      .expect(400);
  });

  it('rejects members without audit read access and hides foreign organizations', async () => {
    const fixture = await createTeamFixture();

    await fixture.manager.agent.get(auditPath(fixture.organizationId)).expect(403);
    await fixture.cashier.agent.get(auditPath(fixture.organizationId)).expect(403);

    const rolesResponse = await fixture.owner.agent
      .get(`/api/v1/orgs/${fixture.organizationId}/roles`)
      .expect(200);
    const roles = rolesEnvelopeSchema.parse(rolesResponse.body).data;
    expect(roles.map((role) => role.key).sort()).toEqual(['admin', 'cashier', 'manager', 'owner']);
    expect(roles.find((role) => role.key === 'manager')?.permissions).not.toContain('audit:read');

    const foreignOwner = await registerUser('foreign@example.test', 'Frank Foreign');
    const foreignOrganization = await createOrganization(
      foreignOwner.agent,
      'Foreign Market',
      'foreign-market',
    );

    await foreignOwner.agent.get(auditPath(fixture.organizationId)).expect(404);

    const foreignEntries = await foreignOwner.agent
      .get(auditPath(foreignOrganization.id))
      .expect(200);
    const foreignBody = auditLogsEnvelopeSchema.parse(foreignEntries.body);
    expect(foreignBody.data.map((entry) => entry.action).sort()).toEqual([
      'branch.created',
      'organization.created',
    ]);
    expect(foreignBody.data.every((entry) => entry.action !== 'membership.added')).toBe(true);
  });
});
