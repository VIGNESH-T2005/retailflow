import type {
  AddMemberRequest,
  Branch,
  CreateBranchRequest,
  CreateOrganizationRequest,
  Membership,
  Organization,
  OrganizationSummary,
  Role,
  RoleKey,
  UpdateBranchRequest,
  UpdateMemberRoleRequest,
} from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { findMembershipsForUser } from '../auth/auth.repository.js';
import { provisionDefaultExpenseCategories } from '../expenses/expense.defaults.js';
import { ALL_PERMISSIONS, isRoleKey } from '../rbac/rbac.js';
import { ensureSystemRoles } from '../rbac/role-setup.js';
import {
  countActiveBranches,
  createBranch,
  createMembership,
  createOrganization,
  createTaxSetting,
  deleteMembership,
  findBranchByCode,
  findBranchById,
  findMembershipById,
  findOrganizationById,
  findOrganizationBySlug,
  findRoleByKey,
  findUserByEmail,
  listBranches,
  listMemberships,
  listRoles,
  updateBranch as updateBranchRecord,
  updateMembershipRole,
  type BranchRow,
  type MembershipRow,
  type RoleRow,
} from './organization.repository.js';

function toRoleKey(value: string): RoleKey {
  if (!isRoleKey(value)) {
    throw new Error(`Organization role "${value}" is not a supported role key.`);
  }

  return value;
}

function auditFields(metadata: RequestMetadata) {
  return {
    requestId: metadata.requestId,
    ...(metadata.ipAddress ? { ipAddress: metadata.ipAddress } : {}),
    ...(metadata.userAgent ? { userAgent: metadata.userAgent } : {}),
  };
}

function toOrganization(
  organization: NonNullable<Awaited<ReturnType<typeof findOrganizationById>>>,
  roleKey: RoleKey,
  permissions: Iterable<string>,
): Organization {
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    timezone: organization.timezone,
    currency: organization.currency,
    roleKey,
    permissions: [...permissions].sort(),
    createdAt: organization.createdAt.toISOString(),
    updatedAt: organization.updatedAt.toISOString(),
  };
}

function toOrganizationSummary(
  row: Awaited<ReturnType<typeof findMembershipsForUser>>[number],
): OrganizationSummary {
  return {
    id: row.organization.id,
    name: row.organization.name,
    slug: row.organization.slug,
    timezone: row.organization.timezone,
    currency: row.organization.currency,
    roleKey: toRoleKey(row.role.key),
    permissions: row.role.permissions.map((grant) => grant.permission.key).sort(),
  };
}

function toMembership(row: MembershipRow): Membership {
  return {
    id: row.id,
    user: {
      id: row.user.id,
      email: row.user.email,
      displayName: row.user.displayName,
      status: row.user.status,
    },
    roleKey: toRoleKey(row.role.key),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

function toBranch(row: BranchRow): Branch {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    address: row.address,
    phone: row.phone,
    email: row.email,
    opensAt: row.opensAt,
    closesAt: row.closesAt,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

function toRole(row: RoleRow): Role {
  return {
    key: toRoleKey(row.key),
    name: row.name,
    description: row.description,
    isSystem: row.isSystem,
    permissions: row.permissions.map((grant) => grant.permission.key).sort(),
  };
}

export async function createOrganizationForUser(
  userId: string,
  input: CreateOrganizationRequest,
  metadata: RequestMetadata,
): Promise<Organization> {
  const existing = await findOrganizationBySlug(prisma, input.slug);
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An organization with this slug already exists.');
  }

  const organization = await prisma.$transaction(async (transaction) => {
    const created = await createOrganization(transaction, input);
    const roles = await ensureSystemRoles(transaction, created.id);
    const ownerRole = roles.get('owner');

    if (!ownerRole) {
      throw new Error('Owner role was not created.');
    }

    await createTaxSetting(transaction, created.id, created.name);
    await provisionDefaultExpenseCategories(transaction, created.id);

    await createMembership(transaction, {
      organizationId: created.id,
      userId,
      roleId: ownerRole.id,
    });

    const branch = await createBranch(transaction, {
      organizationId: created.id,
      name: 'Main Branch',
      code: 'MAIN',
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.ORGANIZATION_CREATED,
      organizationId: created.id,
      actorUserId: userId,
      targetType: 'organization',
      targetId: created.id,
      metadata: { slug: created.slug },
      ...auditFields(metadata),
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.BRANCH_CREATED,
      organizationId: created.id,
      actorUserId: userId,
      targetType: 'branch',
      targetId: branch.id,
      metadata: { code: branch.code, default: true },
      ...auditFields(metadata),
    });

    return created;
  });

  return toOrganization(organization, 'owner', ALL_PERMISSIONS);
}

export async function listOrganizationsForUser(userId: string): Promise<OrganizationSummary[]> {
  const memberships = await findMembershipsForUser(prisma, userId);
  return memberships.map(toOrganizationSummary);
}

export async function getOrganization(tenant: TenantContext): Promise<Organization> {
  const organization = await findOrganizationById(prisma, tenant.organizationId);
  if (!organization) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  return toOrganization(organization, tenant.roleKey, tenant.permissions);
}

export async function getMembers(tenant: TenantContext): Promise<Membership[]> {
  const memberships = await listMemberships(prisma, tenant.organizationId);
  return memberships.map(toMembership);
}

export async function addMember(
  tenant: TenantContext,
  actorUserId: string,
  input: AddMemberRequest,
  metadata: RequestMetadata,
): Promise<Membership> {
  if (input.roleKey === 'admin' && tenant.roleKey !== 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'Only an owner can add administrators.');
  }

  const user = await findUserByEmail(prisma, input.email);
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'No RetailFlow account was found for this email.');
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError(409, 'CONFLICT', 'This account is disabled.');
  }

  const role = await findRoleByKey(prisma, tenant.organizationId, input.roleKey);
  if (!role) {
    throw new Error(
      `Role "${input.roleKey}" is missing from organization ${tenant.organizationId}.`,
    );
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const membership = await createMembership(transaction, {
        organizationId: tenant.organizationId,
        userId: user.id,
        roleId: role.id,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.MEMBER_ADDED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'membership',
        targetId: membership.id,
        metadata: { userId: user.id, roleKey: input.roleKey },
        ...auditFields(metadata),
      });

      return toMembership(membership);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'This user is already a member of the organization.');
    }

    throw error;
  }
}

export async function changeMemberRole(
  tenant: TenantContext,
  actorUserId: string,
  membershipId: string,
  input: UpdateMemberRoleRequest,
  metadata: RequestMetadata,
): Promise<Membership> {
  const membership = await findMembershipById(prisma, tenant.organizationId, membershipId);
  if (!membership) {
    throw new AppError(404, 'NOT_FOUND', 'Membership not found.');
  }

  const currentRoleKey = toRoleKey(membership.role.key);
  if (membership.userId === actorUserId) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot change your own role.');
  }

  if (currentRoleKey === 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'The owner membership cannot be changed.');
  }

  if (tenant.roleKey !== 'owner' && (currentRoleKey === 'admin' || input.roleKey === 'admin')) {
    throw new AppError(403, 'FORBIDDEN', 'Only an owner can manage administrators.');
  }

  if (currentRoleKey === input.roleKey) {
    return toMembership(membership);
  }

  const role = await findRoleByKey(prisma, tenant.organizationId, input.roleKey);
  if (!role) {
    throw new Error(
      `Role "${input.roleKey}" is missing from organization ${tenant.organizationId}.`,
    );
  }

  const updated = await prisma.$transaction(async (transaction) => {
    const row = await updateMembershipRole(
      transaction,
      tenant.organizationId,
      membershipId,
      role.id,
    );

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.MEMBER_ROLE_CHANGED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'membership',
      targetId: membershipId,
      metadata: {
        userId: membership.userId,
        previousRoleKey: currentRoleKey,
        roleKey: input.roleKey,
      },
      ...auditFields(metadata),
    });

    return row;
  });

  return toMembership(updated);
}

export async function removeMember(
  tenant: TenantContext,
  actorUserId: string,
  membershipId: string,
  metadata: RequestMetadata,
): Promise<void> {
  const membership = await findMembershipById(prisma, tenant.organizationId, membershipId);
  if (!membership) {
    throw new AppError(404, 'NOT_FOUND', 'Membership not found.');
  }

  const roleKey = toRoleKey(membership.role.key);
  if (membership.userId === actorUserId) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot remove your own membership.');
  }

  if (roleKey === 'owner') {
    throw new AppError(403, 'FORBIDDEN', 'The owner membership cannot be removed.');
  }

  if (tenant.roleKey !== 'owner' && roleKey === 'admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only an owner can remove administrators.');
  }

  await prisma.$transaction(async (transaction) => {
    await deleteMembership(transaction, tenant.organizationId, membershipId);

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.MEMBER_REMOVED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'membership',
      targetId: membershipId,
      metadata: { userId: membership.userId, roleKey },
      ...auditFields(metadata),
    });
  });
}

export async function getBranches(tenant: TenantContext): Promise<Branch[]> {
  const branches = await listBranches(prisma, tenant.organizationId);
  return branches.map(toBranch);
}

export async function addBranch(
  tenant: TenantContext,
  actorUserId: string,
  input: CreateBranchRequest,
  metadata: RequestMetadata,
): Promise<Branch> {
  const existing = await findBranchByCode(prisma, tenant.organizationId, input.code);
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'A branch with this code already exists.');
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const branch = await createBranch(transaction, {
        organizationId: tenant.organizationId,
        name: input.name,
        code: input.code,
        address: input.address ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        opensAt: input.opensAt ?? null,
        closesAt: input.closesAt ?? null,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.BRANCH_CREATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'branch',
        targetId: branch.id,
        metadata: { code: branch.code },
        ...auditFields(metadata),
      });

      return toBranch(branch);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, 'CONFLICT', 'A branch with this code already exists.');
    }

    throw error;
  }
}

export async function updateBranch(
  tenant: TenantContext,
  actorUserId: string,
  branchId: string,
  input: UpdateBranchRequest,
  metadata: RequestMetadata,
): Promise<Branch> {
  return prisma.$transaction(async (transaction) => {
    if (input.isActive === false) {
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${`${tenant.organizationId}:branches:activation`}, 0)
        )::text AS "lock"
      `;
    }

    const branch = await findBranchById(transaction, tenant.organizationId, branchId);
    if (!branch) {
      throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
    }

    const nameChanged = input.name !== undefined && input.name !== branch.name;
    const addressChanged = input.address !== undefined && input.address !== branch.address;
    const phoneChanged = input.phone !== undefined && input.phone !== branch.phone;
    const emailChanged = input.email !== undefined && input.email !== branch.email;
    const opensAtChanged = input.opensAt !== undefined && input.opensAt !== branch.opensAt;
    const closesAtChanged = input.closesAt !== undefined && input.closesAt !== branch.closesAt;
    const hoursChanged = opensAtChanged || closesAtChanged;
    const profileChanged = addressChanged || phoneChanged || emailChanged || hoursChanged;
    const statusChanged = input.isActive !== undefined && input.isActive !== branch.isActive;

    const nextOpensAt = input.opensAt !== undefined ? input.opensAt : branch.opensAt;
    const nextClosesAt = input.closesAt !== undefined ? input.closesAt : branch.closesAt;
    if ((nextOpensAt === null) !== (nextClosesAt === null)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Provide both opening and closing times, or neither.',
      );
    }
    if (nextOpensAt !== null && nextClosesAt !== null && nextOpensAt === nextClosesAt) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Opening and closing times must be different.');
    }

    if (!nameChanged && !profileChanged && !statusChanged) {
      return toBranch(branch);
    }

    if (statusChanged && input.isActive === false) {
      const otherActiveBranches = await countActiveBranches(
        transaction,
        tenant.organizationId,
        branchId,
      );

      if (otherActiveBranches === 0) {
        throw new AppError(409, 'CONFLICT', 'At least one branch must remain active.');
      }
    }

    const changes: {
      name?: string;
      address?: string | null;
      phone?: string | null;
      email?: string | null;
      opensAt?: string | null;
      closesAt?: string | null;
      isActive?: boolean;
    } = {};
    if (nameChanged && input.name !== undefined) {
      changes.name = input.name;
    }
    if (addressChanged && input.address !== undefined) {
      changes.address = input.address;
    }
    if (phoneChanged && input.phone !== undefined) {
      changes.phone = input.phone;
    }
    if (emailChanged && input.email !== undefined) {
      changes.email = input.email;
    }
    if (opensAtChanged && input.opensAt !== undefined) {
      changes.opensAt = input.opensAt;
    }
    if (closesAtChanged && input.closesAt !== undefined) {
      changes.closesAt = input.closesAt;
    }
    if (statusChanged && input.isActive !== undefined) {
      changes.isActive = input.isActive;
    }

    const updated = await updateBranchRecord(transaction, tenant.organizationId, branchId, changes);

    if (nameChanged || profileChanged) {
      const changedFields = [
        ...(nameChanged ? ['name'] : []),
        ...(addressChanged ? ['address'] : []),
        ...(phoneChanged ? ['phone'] : []),
        ...(emailChanged ? ['email'] : []),
        ...(hoursChanged ? ['opensAt', 'closesAt'] : []),
      ];

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.BRANCH_UPDATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'branch',
        targetId: branchId,
        metadata: {
          changedFields,
          ...(nameChanged ? { previousName: branch.name, name: updated.name } : {}),
          ...(addressChanged ? { address: updated.address } : {}),
          ...(phoneChanged ? { phone: updated.phone } : {}),
          ...(emailChanged ? { email: updated.email } : {}),
          ...(hoursChanged ? { opensAt: updated.opensAt, closesAt: updated.closesAt } : {}),
        },
        ...auditFields(metadata),
      });
    }

    if (statusChanged) {
      await recordAudit(transaction, {
        action: updated.isActive
          ? AUDIT_ACTIONS.BRANCH_REACTIVATED
          : AUDIT_ACTIONS.BRANCH_DEACTIVATED,
        organizationId: tenant.organizationId,
        actorUserId,
        targetType: 'branch',
        targetId: branchId,
        metadata: { code: updated.code },
        ...auditFields(metadata),
      });
    }

    return toBranch(updated);
  });
}

export async function getRoles(tenant: TenantContext): Promise<Role[]> {
  const roles = await listRoles(prisma, tenant.organizationId);
  return roles.map(toRole);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
