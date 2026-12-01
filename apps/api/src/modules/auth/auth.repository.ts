import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

export interface UserWithPassword {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  status: 'ACTIVE' | 'DISABLED';
  createdAt: Date;
}

export function findUserByEmail(
  database: DatabaseClient,
  email: string,
): Promise<UserWithPassword | null> {
  return database.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      displayName: true,
      passwordHash: true,
      status: true,
      createdAt: true,
    },
  });
}

export function createUser(
  database: DatabaseClient,
  input: { email: string; displayName: string; passwordHash: string },
) {
  return database.user.create({
    data: input,
    select: {
      id: true,
      email: true,
      displayName: true,
      status: true,
      createdAt: true,
    },
  });
}

export function createSession(
  database: DatabaseClient,
  input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
  },
) {
  return database.session.create({
    data: input,
    select: { id: true, expiresAt: true },
  });
}

export function findSessionByTokenHash(database: DatabaseClient, tokenHash: string) {
  return database.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      tokenHash: true,
      expiresAt: true,
      lastUsedAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          status: true,
          createdAt: true,
        },
      },
    },
  });
}

export function touchSession(database: DatabaseClient, sessionId: string): Promise<void> {
  return database.session
    .update({
      where: { id: sessionId },
      data: { lastUsedAt: new Date() },
      select: { id: true },
    })
    .then(() => undefined);
}

export function revokeSession(database: DatabaseClient, sessionId: string): Promise<void> {
  return database.session
    .update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
      select: { id: true },
    })
    .then(() => undefined);
}

export function updatePasswordHash(
  database: DatabaseClient,
  userId: string,
  passwordHash: string,
): Promise<void> {
  return database.user
    .update({
      where: { id: userId },
      data: { passwordHash },
      select: { id: true },
    })
    .then(() => undefined);
}

export function findMembershipsForUser(database: DatabaseClient, userId: string) {
  return database.membership.findMany({
    where: { userId, status: 'ACTIVE' },
    select: {
      id: true,
      organizationId: true,
      role: {
        select: {
          key: true,
          permissions: {
            select: { permission: { select: { key: true } } },
          },
        },
      },
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          timezone: true,
          currency: true,
        },
      },
    },
    orderBy: { organization: { name: 'asc' } },
  });
}
