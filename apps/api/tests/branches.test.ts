import {
  apiErrorResponseSchema,
  auditLogsEnvelopeSchema,
  branchEnvelopeSchema,
  branchesEnvelopeSchema,
} from '@retailflow/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import {
  createOrganization,
  getBranch,
  registerUser,
  resetDatabase,
  type RegisteredUser,
} from './helpers.js';

interface BranchFixture {
  owner: RegisteredUser;
  admin: RegisteredUser;
  manager: RegisteredUser;
  cashier: RegisteredUser;
  organizationId: string;
}

async function createBranchFixture(): Promise<BranchFixture> {
  const owner = await registerUser('owner@example.test', 'Olivia Owner');
  const organization = await createOrganization(
    owner.agent,
    'Riverside Market',
    'riverside-market',
  );
  const admin = await registerUser('admin@example.test', 'Aarav Admin');
  const manager = await registerUser('manager@example.test', 'Mia Manager');
  const cashier = await registerUser('cashier@example.test', 'Charlie Cashier');

  for (const [user, roleKey] of [
    [admin, 'admin'],
    [manager, 'manager'],
    [cashier, 'cashier'],
  ] as const) {
    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/members`)
      .send({ email: user.email, roleKey })
      .expect(201);
  }

  return {
    owner,
    admin,
    manager,
    cashier,
    organizationId: organization.id,
  };
}

function branchPath(organizationId: string, branchId: string): string {
  return `/api/v1/orgs/${organizationId}/branches/${branchId}`;
}

describe('branch administration', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('renames branches and records an audit entry', async () => {
    const fixture = await createBranchFixture();
    const main = await getBranch(fixture.owner.agent, fixture.organizationId, 'MAIN');

    const renamed = await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({ name: 'T. Nagar Flagship' })
      .expect(200);
    const branch = branchEnvelopeSchema.parse(renamed.body).data;
    expect(branch).toMatchObject({
      id: main.id,
      name: 'T. Nagar Flagship',
      code: 'MAIN',
      isActive: true,
    });

    const firstPage = await fixture.owner.agent
      .get(`/api/v1/orgs/${fixture.organizationId}/audit-logs?action=branch.updated&pageSize=100`)
      .expect(200);
    const entries = auditLogsEnvelopeSchema.parse(firstPage.body).data;
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: 'branch.updated',
      targetType: 'branch',
      targetId: main.id,
      metadata: { previousName: 'Main Branch', name: 'T. Nagar Flagship' },
    });

    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({ name: 'T. Nagar Flagship' })
      .expect(200);
    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({})
      .expect(400);
    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({ code: 'WEST' })
      .expect(400);

    expect(await prisma.auditLog.count({ where: { action: 'branch.updated' } })).toBe(1);
  });

  it('stores branch contact profiles and operating hours', async () => {
    const fixture = await createBranchFixture();

    const created = await fixture.owner.agent
      .post(`/api/v1/orgs/${fixture.organizationId}/branches`)
      .send({
        name: 'Adyar',
        code: 'NORTH',
        address: '45 Sardar Patel Road, Adyar, Chennai',
        phone: '+91 44 4000 2000',
        email: 'adyar@example.test',
        opensAt: '09:00',
        closesAt: '21:00',
      })
      .expect(201);
    const north = branchEnvelopeSchema.parse(created.body).data;
    expect(north).toMatchObject({
      name: 'Adyar',
      code: 'NORTH',
      address: '45 Sardar Patel Road, Adyar, Chennai',
      phone: '+91 44 4000 2000',
      email: 'adyar@example.test',
      opensAt: '09:00',
      closesAt: '21:00',
    });

    const updated = await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({
        phone: '+91 44 4000 2999',
        email: 'north@example.test',
        opensAt: '10:00',
        closesAt: '20:00',
      })
      .expect(200);
    expect(branchEnvelopeSchema.parse(updated.body).data).toMatchObject({
      phone: '+91 44 4000 2999',
      email: 'north@example.test',
      opensAt: '10:00',
      closesAt: '20:00',
    });

    const cleared = await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ address: null, phone: null, email: null, opensAt: null, closesAt: null })
      .expect(200);
    expect(branchEnvelopeSchema.parse(cleared.body).data).toMatchObject({
      address: null,
      phone: null,
      email: null,
      opensAt: null,
      closesAt: null,
    });

    const auditEntries = await fixture.owner.agent
      .get(`/api/v1/orgs/${fixture.organizationId}/audit-logs?action=branch.updated&pageSize=100`)
      .expect(200);
    const entries = auditLogsEnvelopeSchema.parse(auditEntries.body).data;
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({
      targetId: north.id,
      metadata: {
        changedFields: ['phone', 'email', 'opensAt', 'closesAt'],
        phone: '+91 44 4000 2999',
        email: 'north@example.test',
        opensAt: '10:00',
        closesAt: '20:00',
      },
    });
    expect(entries[0]?.metadata).toMatchObject({
      changedFields: ['address', 'phone', 'email', 'opensAt', 'closesAt'],
      address: null,
      phone: null,
      email: null,
      opensAt: null,
      closesAt: null,
    });

    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ opensAt: '08:00' })
      .expect(400);
    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ opensAt: '09:00', closesAt: '09:00' })
      .expect(400);
    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ opensAt: '9:00', closesAt: '17:00' })
      .expect(400);
    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ email: 'not-an-email' })
      .expect(400);
    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ phone: 'call the store' })
      .expect(400);
    await fixture.owner.agent
      .post(`/api/v1/orgs/${fixture.organizationId}/branches`)
      .send({ name: 'Mylapore', code: 'SOUTH', opensAt: '09:00' })
      .expect(400);
    await fixture.owner.agent
      .post(`/api/v1/orgs/${fixture.organizationId}/branches`)
      .send({ name: 'Mylapore', code: 'SOUTH', opensAt: '09:00', closesAt: '09:00' })
      .expect(400);
  });

  it('deactivates and reactivates branches while keeping at least one active', async () => {
    const fixture = await createBranchFixture();
    const main = await getBranch(fixture.owner.agent, fixture.organizationId, 'MAIN');
    const created = await fixture.owner.agent
      .post(`/api/v1/orgs/${fixture.organizationId}/branches`)
      .send({ name: 'Adyar', code: 'NORTH' })
      .expect(201);
    const north = branchEnvelopeSchema.parse(created.body).data;

    const deactivated = await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ isActive: false })
      .expect(200);
    expect(branchEnvelopeSchema.parse(deactivated.body).data.isActive).toBe(false);

    await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ isActive: false })
      .expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'branch.deactivated' } })).toBe(1);

    const blocked = await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({ isActive: false })
      .expect(409);
    expect(apiErrorResponseSchema.parse(blocked.body).error.code).toBe('CONFLICT');

    const reactivated = await fixture.owner.agent
      .patch(branchPath(fixture.organizationId, north.id))
      .send({ isActive: true })
      .expect(200);
    expect(branchEnvelopeSchema.parse(reactivated.body).data.isActive).toBe(true);

    const auditEntries = await fixture.owner.agent
      .get(`/api/v1/orgs/${fixture.organizationId}/audit-logs?pageSize=100`)
      .expect(200);
    const actions = auditLogsEnvelopeSchema
      .parse(auditEntries.body)
      .data.filter((entry) => entry.targetId === north.id)
      .map((entry) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining(['branch.created', 'branch.deactivated', 'branch.reactivated']),
    );
  });

  it('serializes concurrent deactivations so one branch stays active', async () => {
    const fixture = await createBranchFixture();
    const main = await getBranch(fixture.owner.agent, fixture.organizationId, 'MAIN');
    const created = await fixture.owner.agent
      .post(`/api/v1/orgs/${fixture.organizationId}/branches`)
      .send({ name: 'Adyar', code: 'NORTH' })
      .expect(201);
    const north = branchEnvelopeSchema.parse(created.body).data;

    const deactivate = (branchId: string) =>
      fixture.owner.agent
        .patch(branchPath(fixture.organizationId, branchId))
        .send({ isActive: false })
        .then((response) => response.status);

    const statuses = await Promise.all([deactivate(main.id), deactivate(north.id)]);

    expect(statuses.sort()).toEqual([200, 409]);
    expect(
      await prisma.branch.count({
        where: { organizationId: fixture.organizationId, isActive: true },
      }),
    ).toBe(1);
  });

  it('enforces branch permissions and tenant isolation', async () => {
    const fixture = await createBranchFixture();
    const main = await getBranch(fixture.owner.agent, fixture.organizationId, 'MAIN');

    await fixture.manager.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({ name: 'Manager Rename' })
      .expect(403);
    await fixture.cashier.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({ isActive: false })
      .expect(403);
    await fixture.cashier.agent.get(`/api/v1/orgs/${fixture.organizationId}/branches`).expect(200);

    const adminRename = await fixture.admin.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({ name: 'Administrator Rename' })
      .expect(200);
    expect(branchEnvelopeSchema.parse(adminRename.body).data.name).toBe('Administrator Rename');

    const foreignOwner = await registerUser('foreign@example.test', 'Frank Foreign');
    await createOrganization(foreignOwner.agent, 'Foreign Market', 'foreign-market');

    const hidden = await foreignOwner.agent
      .patch(branchPath(fixture.organizationId, main.id))
      .send({ name: 'Foreign Rename' })
      .expect(404);
    expect(apiErrorResponseSchema.parse(hidden.body).error.code).toBe('NOT_FOUND');

    const branches = branchesEnvelopeSchema.parse(
      (await fixture.owner.agent.get(`/api/v1/orgs/${fixture.organizationId}/branches`).expect(200))
        .body,
    ).data;
    expect(branches.find((branch) => branch.id === main.id)?.name).toBe('Administrator Rename');
  });
});
