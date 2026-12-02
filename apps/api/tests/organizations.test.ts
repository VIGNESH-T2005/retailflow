import {
  apiErrorResponseSchema,
  branchEnvelopeSchema,
  branchesEnvelopeSchema,
  membershipEnvelopeSchema,
  membersEnvelopeSchema,
  organizationEnvelopeSchema,
  organizationsEnvelopeSchema,
  rolesEnvelopeSchema,
} from '@retailflow/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { createAgent, createOrganization, registerUser, resetDatabase } from './helpers.js';

async function membershipId(organizationId: string, userId: string): Promise<string> {
  const membership = await prisma.membership.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId, userId } },
    select: { id: true },
  });
  return membership.id;
}

describe('organizations and memberships', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('creates an organization with owner access, system roles, and a default branch', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const response = await owner.agent
      .post('/api/v1/orgs')
      .send({ name: 'Riverside Market', slug: 'riverside-market' })
      .expect(201);

    const organization = organizationEnvelopeSchema.parse(response.body).data;
    expect(organization.roleKey).toBe('owner');
    expect(organization.permissions).toEqual(
      expect.arrayContaining(['organization:manage', 'member:manage', 'branch:manage']),
    );
    expect(response.headers.location).toBe(`/api/v1/orgs/${organization.id}`);
    expect(response.headers['cache-control']).toBe('no-store');

    const membership = await prisma.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: { organizationId: organization.id, userId: owner.id },
      },
      select: { status: true, role: { select: { key: true, isSystem: true } } },
    });
    expect(membership.status).toBe('ACTIVE');
    expect(membership.role).toMatchObject({ key: 'owner', isSystem: true });

    expect(await prisma.role.count({ where: { organizationId: organization.id } })).toBe(4);

    const branchesResponse = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/branches`)
      .expect(200);
    const branches = branchesEnvelopeSchema.parse(branchesResponse.body).data;
    expect(branches).toHaveLength(1);
    expect(branches[0]).toMatchObject({ code: 'MAIN', name: 'Main Branch', isActive: true });

    const audits = await prisma.auditLog.findMany({
      where: { organizationId: organization.id },
      select: { action: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((entry) => entry.action)).toEqual(['organization.created', 'branch.created']);
  });

  it('validates organization input and rejects duplicate slugs', async () => {
    const first = await registerUser('first@example.test', 'First Owner');
    const second = await registerUser('second@example.test', 'Second Owner');

    const invalid = await first.agent
      .post('/api/v1/orgs')
      .send({ name: 'Bad Slug Org', slug: 'Not A Valid Slug' })
      .expect(400);
    expect(apiErrorResponseSchema.parse(invalid.body).error.code).toBe('VALIDATION_ERROR');

    await createOrganization(first.agent, 'Riverside Market', 'riverside-market');

    const duplicate = await second.agent
      .post('/api/v1/orgs')
      .send({ name: 'Another Riverside', slug: 'riverside-market' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicate.body).error.code).toBe('CONFLICT');

    await first.agent
      .post('/api/v1/orgs')
      .send({ name: 'Riverside Market', slug: 'riverside-market' })
      .expect(409);

    const unauthenticated = await createAgent()
      .post('/api/v1/orgs')
      .send({ name: 'No Auth', slug: 'no-auth' })
      .expect(401);
    expect(apiErrorResponseSchema.parse(unauthenticated.body).error.code).toBe('UNAUTHENTICATED');
  });

  it('lists every organization the user belongs to and none for outsiders', async () => {
    const owner = await registerUser('list@example.test', 'List Owner');
    const outsider = await registerUser('outsider@example.test', 'Outsider User');

    await createOrganization(owner.agent, 'Zeta Store', 'zeta-store');
    await createOrganization(owner.agent, 'Alpha Store', 'alpha-store');

    const response = await owner.agent.get('/api/v1/orgs').expect(200);
    const organizations = organizationsEnvelopeSchema.parse(response.body).data;
    expect(organizations.map((organization) => organization.name)).toEqual([
      'Alpha Store',
      'Zeta Store',
    ]);
    expect(organizations.every((organization) => organization.roleKey === 'owner')).toBe(true);

    const outsiderResponse = await outsider.agent.get('/api/v1/orgs').expect(200);
    expect(organizationsEnvelopeSchema.parse(outsiderResponse.body).data).toEqual([]);
  });

  it('adds members and enforces role-based permissions', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const manager = await registerUser('manager@example.test', 'Morgan Manager');
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );

    const addManager = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: manager.email, roleKey: 'manager' })
      .expect(201);
    const managerMembership = membershipEnvelopeSchema.parse(addManager.body).data;
    expect(managerMembership).toMatchObject({
      roleKey: 'manager',
      status: 'ACTIVE',
      user: { email: manager.email },
    });

    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: cashier.email, roleKey: 'cashier' })
      .expect(201);

    const current = await cashier.agent.get('/api/v1/auth/me').expect(200);
    const cashierOrganizations = organizationsEnvelopeSchema.parse({
      data: (current.body as { data: { organizations: unknown } }).data.organizations,
    }).data;
    expect(cashierOrganizations[0]).toMatchObject({
      id: organization.id,
      roleKey: 'cashier',
    });

    await cashier.agent.get(`/api/v1/orgs/${organization.id}/branches`).expect(200);
    await cashier.agent.get(`/api/v1/orgs/${organization.id}/members`).expect(403);
    await cashier.agent.get(`/api/v1/orgs/${organization.id}/roles`).expect(403);
    await cashier.agent
      .post(`/api/v1/orgs/${organization.id}/branches`)
      .send({ name: 'Cashier Branch', code: 'CASH' })
      .expect(403);

    await manager.agent.get(`/api/v1/orgs/${organization.id}/members`).expect(200);
    await manager.agent
      .post(`/api/v1/orgs/${organization.id}/branches`)
      .send({ name: 'Manager Branch', code: 'MGR' })
      .expect(403);

    const membersResponse = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/members`)
      .expect(200);
    const members = membersEnvelopeSchema.parse(membersResponse.body).data;
    expect(members).toHaveLength(3);
    expect(members.map((member) => member.roleKey).sort()).toEqual(['cashier', 'manager', 'owner']);
  });

  it('rejects duplicate, unknown, and owner role membership additions', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const member = await registerUser('member@example.test', 'Mia Member');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );

    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: member.email, roleKey: 'cashier' })
      .expect(201);

    const duplicate = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: member.email, roleKey: 'manager' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicate.body).error.code).toBe('CONFLICT');

    const unknown = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: 'missing@example.test', roleKey: 'cashier' })
      .expect(404);
    expect(apiErrorResponseSchema.parse(unknown.body).error.code).toBe('NOT_FOUND');

    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: member.email, roleKey: 'owner' })
      .expect(400);
  });

  it('prevents administrators from escalating privileges or changing owners', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const admin = await registerUser('admin@example.test', 'Avery Admin');
    const otherAdmin = await registerUser('admin2@example.test', 'Alex Admin');
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );

    for (const [user, roleKey] of [
      [admin, 'admin'],
      [cashier, 'cashier'],
    ] as const) {
      await owner.agent
        .post(`/api/v1/orgs/${organization.id}/members`)
        .send({ email: user.email, roleKey })
        .expect(201);
    }

    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: otherAdmin.email, roleKey: 'admin' })
      .expect(201);

    const otherAdminMembership = await membershipId(organization.id, otherAdmin.id);
    const cashierMembership = await membershipId(organization.id, cashier.id);
    const adminMembership = await membershipId(organization.id, admin.id);
    const ownerMembership = await membershipId(organization.id, owner.id);

    await admin.agent
      .patch(`/api/v1/orgs/${organization.id}/members/${otherAdminMembership}`)
      .send({ roleKey: 'manager' })
      .expect(403);

    await admin.agent
      .patch(`/api/v1/orgs/${organization.id}/members/${cashierMembership}`)
      .send({ roleKey: 'manager' })
      .expect(200);

    await admin.agent
      .patch(`/api/v1/orgs/${organization.id}/members/${cashierMembership}`)
      .send({ roleKey: 'admin' })
      .expect(403);

    await admin.agent
      .patch(`/api/v1/orgs/${organization.id}/members/${adminMembership}`)
      .send({ roleKey: 'manager' })
      .expect(403);

    await owner.agent
      .patch(`/api/v1/orgs/${organization.id}/members/${ownerMembership}`)
      .send({ roleKey: 'manager' })
      .expect(403);

    await admin.agent
      .delete(`/api/v1/orgs/${organization.id}/members/${otherAdminMembership}`)
      .expect(403);

    await owner.agent
      .patch(`/api/v1/orgs/${organization.id}/members/${adminMembership}`)
      .send({ roleKey: 'manager' })
      .expect(200);

    const audits = await prisma.auditLog.findMany({
      where: { organizationId: organization.id, action: 'membership.role_changed' },
      select: { metadata: true },
    });
    expect(audits).toHaveLength(2);
    expect(audits[0]?.metadata).toMatchObject({
      previousRoleKey: 'cashier',
      roleKey: 'manager',
    });
  });

  it('removes members while protecting the owner and the acting user', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const admin = await registerUser('admin@example.test', 'Avery Admin');
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );

    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: admin.email, roleKey: 'admin' })
      .expect(201);
    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: cashier.email, roleKey: 'cashier' })
      .expect(201);

    const cashierMembership = await membershipId(organization.id, cashier.id);
    const ownerMembership = await membershipId(organization.id, owner.id);

    await owner.agent
      .delete(`/api/v1/orgs/${organization.id}/members/${ownerMembership}`)
      .expect(403);
    await owner.agent
      .delete(`/api/v1/orgs/${organization.id}/members/${cashierMembership}`)
      .expect(204);

    expect(
      await prisma.membership.count({
        where: { organizationId: organization.id, userId: cashier.id },
      }),
    ).toBe(0);

    await admin.agent
      .delete(`/api/v1/orgs/${organization.id}/members/${ownerMembership}`)
      .expect(403);

    const removedAudit = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: organization.id, action: 'membership.removed' },
      select: { targetId: true },
    });
    expect(removedAudit.targetId).toBe(cashierMembership);
  });

  it('creates branches with normalized unique codes', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );

    const created = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/branches`)
      .send({ name: 'Riverside North', code: ' north ' })
      .expect(201);
    const branch = branchEnvelopeSchema.parse(created.body).data;
    expect(branch.code).toBe('NORTH');

    const duplicate = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/branches`)
      .send({ name: 'Duplicate North', code: 'NORTH' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicate.body).error.code).toBe('CONFLICT');

    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/branches`)
      .send({ name: 'Invalid Branch', code: 'NORTH-2' })
      .expect(400);

    const branches = branchesEnvelopeSchema.parse(
      (await owner.agent.get(`/api/v1/orgs/${organization.id}/branches`).expect(200)).body,
    ).data;
    expect(branches.map((entry) => entry.code)).toEqual(['MAIN', 'NORTH']);
  });

  it('returns the role catalog with permission grants', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );

    const response = await owner.agent.get(`/api/v1/orgs/${organization.id}/roles`).expect(200);
    const roles = rolesEnvelopeSchema.parse(response.body).data;

    expect(roles.map((role) => role.key)).toEqual(['admin', 'cashier', 'manager', 'owner']);
    expect(roles.every((role) => role.isSystem)).toBe(true);

    const cashier = roles.find((role) => role.key === 'cashier');
    expect(cashier?.permissions).toEqual([
      'branch:read',
      'customer:manage',
      'customer:read',
      'organization:read',
      'product:read',
      'sale:create',
    ]);

    const ownerRole = roles.find((role) => role.key === 'owner');
    expect(ownerRole?.permissions).toContain('discount:override');
    expect(ownerRole?.permissions).toContain('audit:read');
  });
});
