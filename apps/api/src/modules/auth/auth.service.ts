import type {
  LoginRequest,
  OrganizationSummary,
  RegisterRequest,
  RoleKey,
  UserStatus,
} from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import { Prisma } from '../../generated/prisma/client.js';
import { isRoleKey } from '../rbac/rbac.js';
import {
  createSession,
  createUser,
  findMembershipsForUser,
  findSessionByTokenHash,
  findUserByEmail,
  updatePasswordHash,
} from './auth.repository.js';
import {
  hashPassword,
  passwordNeedsRehash,
  verifyDummyPassword,
  verifyPassword,
} from './password.js';
import { createSessionToken, hashSessionToken, sessionExpiry } from './session.js';

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  status: UserStatus;
  createdAt: Date;
}

export interface AuthResult {
  user: SessionUser;
  organizations: OrganizationSummary[];
  token: string;
  expiresAt: Date;
}

type MembershipRow = Awaited<ReturnType<typeof findMembershipsForUser>>[number];

function toRoleKey(value: string): RoleKey {
  if (!isRoleKey(value)) {
    throw new Error(`Organization role "${value}" is not a supported role key.`);
  }

  return value;
}

function toOrganizationSummaries(rows: MembershipRow[]): OrganizationSummary[] {
  return rows.map((row) => ({
    id: row.organization.id,
    name: row.organization.name,
    slug: row.organization.slug,
    timezone: row.organization.timezone,
    currency: row.organization.currency,
    roleKey: toRoleKey(row.role.key),
    permissions: row.role.permissions.map((grant) => grant.permission.key).sort(),
  }));
}

function toSessionUser(user: {
  id: string;
  email: string;
  displayName: string;
  status: UserStatus;
  createdAt: Date;
}): SessionUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    status: user.status,
    createdAt: user.createdAt,
  };
}

export async function register(
  input: RegisterRequest,
  metadata: RequestMetadata,
): Promise<AuthResult> {
  const existing = await findUserByEmail(prisma, input.email);
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
  }

  const passwordHash = await hashPassword(input.password);
  const sessionToken = createSessionToken();
  const expiresAt = sessionExpiry();

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const user = await createUser(transaction, {
        email: input.email,
        displayName: input.displayName,
        passwordHash,
      });

      await createSession(transaction, {
        userId: user.id,
        tokenHash: sessionToken.tokenHash,
        expiresAt,
        ipAddress: metadata.ipAddress ?? null,
        userAgent: metadata.userAgent ?? null,
      });

      await recordAudit(transaction, {
        action: AUDIT_ACTIONS.USER_REGISTERED,
        actorUserId: user.id,
        targetType: 'user',
        targetId: user.id,
        requestId: metadata.requestId,
        ...(metadata.ipAddress ? { ipAddress: metadata.ipAddress } : {}),
        ...(metadata.userAgent ? { userAgent: metadata.userAgent } : {}),
      });

      return user;
    });

    return {
      user: toSessionUser(result),
      organizations: [],
      token: sessionToken.token,
      expiresAt,
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
    }

    throw error;
  }
}

async function recordLoginFailure(
  userId: string | undefined,
  metadata: RequestMetadata,
): Promise<void> {
  await recordAudit(prisma, {
    action: AUDIT_ACTIONS.LOGIN_FAILED,
    outcome: 'FAILURE',
    ...(userId ? { actorUserId: userId } : {}),
    requestId: metadata.requestId,
    ...(metadata.ipAddress ? { ipAddress: metadata.ipAddress } : {}),
    ...(metadata.userAgent ? { userAgent: metadata.userAgent } : {}),
  });
}

export async function login(input: LoginRequest, metadata: RequestMetadata): Promise<AuthResult> {
  const user = await findUserByEmail(prisma, input.email);

  if (!user) {
    await verifyDummyPassword(input.password);
    await recordLoginFailure(undefined, metadata);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const passwordValid = await verifyPassword(user.passwordHash, input.password);
  if (!passwordValid || user.status !== 'ACTIVE') {
    await recordLoginFailure(user.id, metadata);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const replacementHash = passwordNeedsRehash(user.passwordHash)
    ? await hashPassword(input.password)
    : undefined;
  const sessionToken = createSessionToken();
  const expiresAt = sessionExpiry();

  const organizations = await prisma.$transaction(async (transaction) => {
    if (replacementHash) {
      await updatePasswordHash(transaction, user.id, replacementHash);
    }

    await createSession(transaction, {
      userId: user.id,
      tokenHash: sessionToken.tokenHash,
      expiresAt,
      ipAddress: metadata.ipAddress ?? null,
      userAgent: metadata.userAgent ?? null,
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.LOGIN_SUCCEEDED,
      actorUserId: user.id,
      targetType: 'session',
      requestId: metadata.requestId,
      ...(metadata.ipAddress ? { ipAddress: metadata.ipAddress } : {}),
      ...(metadata.userAgent ? { userAgent: metadata.userAgent } : {}),
    });

    const memberships = await findMembershipsForUser(transaction, user.id);
    return toOrganizationSummaries(memberships);
  });

  return {
    user: toSessionUser(user),
    organizations,
    token: sessionToken.token,
    expiresAt,
  };
}

export async function logout(token: string | undefined, metadata: RequestMetadata): Promise<void> {
  if (!token) {
    return;
  }

  const session = await findSessionByTokenHash(prisma, hashSessionToken(token));
  if (!session || session.revokedAt !== null) {
    return;
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
      select: { id: true },
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.LOGOUT,
      actorUserId: session.userId,
      targetType: 'session',
      targetId: session.id,
      requestId: metadata.requestId,
      ...(metadata.ipAddress ? { ipAddress: metadata.ipAddress } : {}),
      ...(metadata.userAgent ? { userAgent: metadata.userAgent } : {}),
    });
  });
}

export async function getCurrentSession(
  userId: string,
  user: SessionUser,
): Promise<{ user: SessionUser; organizations: OrganizationSummary[] }> {
  const memberships = await findMembershipsForUser(prisma, userId);
  return { user, organizations: toOrganizationSummaries(memberships) };
}
