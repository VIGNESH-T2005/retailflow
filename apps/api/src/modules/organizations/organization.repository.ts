import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

const membershipSelect = {
  id: true,
  userId: true,
  organizationId: true,
  status: true,
  createdAt: true,
  role: { select: { key: true } },
  user: {
    select: {
      id: true,
      email: true,
      displayName: true,
      status: true,
    },
  },
} satisfies Prisma.MembershipSelect;

const roleSelect = {
  key: true,
  name: true,
  description: true,
  isSystem: true,
  permissions: {
    select: { permission: { select: { key: true } } },
  },
} satisfies Prisma.RoleSelect;

export function findOrganizationBySlug(database: DatabaseClient, slug: string) {
  return database.organization.findUnique({
    where: { slug },
    select: { id: true },
  });
}

export function findOrganizationById(database: DatabaseClient, organizationId: string) {
  return database.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      slug: true,
      timezone: true,
      currency: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export function createOrganization(
  database: DatabaseClient,
  input: { name: string; slug: string; timezone: string; currency: string },
) {
  return database.organization.create({
    data: input,
    select: {
      id: true,
      name: true,
      slug: true,
      timezone: true,
      currency: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export function createTaxSetting(
  database: DatabaseClient,
  organizationId: string,
  legalName: string,
) {
  return database.taxSetting.create({
    data: { organizationId, legalName, updatedAt: new Date() },
    select: { organizationId: true },
  });
}

export function findUserByEmail(database: DatabaseClient, email: string) {
  return database.user.findUnique({
    where: { email },
    select: { id: true, email: true, displayName: true, status: true },
  });
}

export function findRoleByKey(database: DatabaseClient, organizationId: string, key: string) {
  return database.role.findUnique({
    where: { organizationId_key: { organizationId, key } },
    select: { id: true, key: true },
  });
}

export function createMembership(
  database: DatabaseClient,
  input: { organizationId: string; userId: string; roleId: string },
) {
  return database.membership.create({
    data: input,
    select: membershipSelect,
  });
}

export function listMemberships(database: DatabaseClient, organizationId: string) {
  return database.membership.findMany({
    where: { organizationId },
    select: membershipSelect,
    orderBy: [{ user: { displayName: 'asc' } }, { createdAt: 'asc' }],
  });
}

export function findMembershipById(
  database: DatabaseClient,
  organizationId: string,
  membershipId: string,
) {
  return database.membership.findUnique({
    where: { id: membershipId, organizationId },
    select: membershipSelect,
  });
}

export function updateMembershipRole(
  database: DatabaseClient,
  organizationId: string,
  membershipId: string,
  roleId: string,
) {
  return database.membership.update({
    where: { id: membershipId, organizationId },
    data: { roleId },
    select: membershipSelect,
  });
}

export function deleteMembership(
  database: DatabaseClient,
  organizationId: string,
  membershipId: string,
): Promise<void> {
  return database.membership
    .delete({ where: { id: membershipId, organizationId }, select: { id: true } })
    .then(() => undefined);
}

export function findBranchByCode(database: DatabaseClient, organizationId: string, code: string) {
  return database.branch.findUnique({
    where: { organizationId_code: { organizationId, code } },
    select: { id: true },
  });
}

export function createBranch(
  database: DatabaseClient,
  input: {
    organizationId: string;
    name: string;
    code: string;
    address?: string | null | undefined;
    phone?: string | null | undefined;
    email?: string | null | undefined;
    opensAt?: string | null | undefined;
    closesAt?: string | null | undefined;
  },
) {
  return database.branch.create({
    data: {
      organizationId: input.organizationId,
      name: input.name,
      code: input.code,
      address: input.address ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      opensAt: input.opensAt ?? null,
      closesAt: input.closesAt ?? null,
    },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      phone: true,
      email: true,
      opensAt: true,
      closesAt: true,
      isActive: true,
      createdAt: true,
    },
  });
}

export function listBranches(database: DatabaseClient, organizationId: string) {
  return database.branch.findMany({
    where: { organizationId },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      phone: true,
      email: true,
      opensAt: true,
      closesAt: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: { name: 'asc' },
  });
}

export function findBranchById(database: DatabaseClient, organizationId: string, branchId: string) {
  return database.branch.findUnique({
    where: { organizationId_id: { organizationId, id: branchId } },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      phone: true,
      email: true,
      opensAt: true,
      closesAt: true,
      isActive: true,
      createdAt: true,
    },
  });
}

export function updateBranch(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
  input: {
    name?: string | undefined;
    address?: string | null | undefined;
    phone?: string | null | undefined;
    email?: string | null | undefined;
    opensAt?: string | null | undefined;
    closesAt?: string | null | undefined;
    isActive?: boolean | undefined;
  },
) {
  return database.branch.update({
    where: { organizationId_id: { organizationId, id: branchId } },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.opensAt !== undefined ? { opensAt: input.opensAt } : {}),
      ...(input.closesAt !== undefined ? { closesAt: input.closesAt } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      phone: true,
      email: true,
      opensAt: true,
      closesAt: true,
      isActive: true,
      createdAt: true,
    },
  });
}

export function countActiveBranches(
  database: DatabaseClient,
  organizationId: string,
  excludingBranchId: string,
) {
  return database.branch.count({
    where: {
      organizationId,
      isActive: true,
      id: { not: excludingBranchId },
    },
  });
}

export function listRoles(database: DatabaseClient, organizationId: string) {
  return database.role.findMany({
    where: { organizationId },
    select: roleSelect,
    orderBy: { key: 'asc' },
  });
}

export type MembershipRow = Awaited<ReturnType<typeof listMemberships>>[number];
export type BranchRow = Awaited<ReturnType<typeof listBranches>>[number];
export type RoleRow = Awaited<ReturnType<typeof listRoles>>[number];
