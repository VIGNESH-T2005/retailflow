import type { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

const auditLogSelect = {
  id: true,
  action: true,
  outcome: true,
  targetType: true,
  targetId: true,
  requestId: true,
  ipAddress: true,
  userAgent: true,
  metadata: true,
  createdAt: true,
  actor: {
    select: {
      id: true,
      displayName: true,
      email: true,
    },
  },
} satisfies Prisma.AuditLogSelect;

export type AuditLogRow = Prisma.AuditLogGetPayload<{ select: typeof auditLogSelect }>;

export interface AuditLogListFilters {
  page: number;
  pageSize: number;
  q?: string | undefined;
  action?: string | undefined;
  actorUserId?: string | undefined;
  targetType?: string | undefined;
  outcome?: 'SUCCESS' | 'FAILURE' | undefined;
}

export interface AuditLogDateRange {
  start?: Date | undefined;
  end?: Date | undefined;
}

export async function listAuditLogs(
  database: DatabaseClient,
  organizationId: string,
  filters: AuditLogListFilters,
  range: AuditLogDateRange,
): Promise<{ items: AuditLogRow[]; total: number }> {
  const clauses: Prisma.AuditLogWhereInput[] = [{ organizationId }];

  if (filters.q) {
    clauses.push({
      OR: [
        { action: { contains: filters.q, mode: 'insensitive' } },
        { targetType: { contains: filters.q, mode: 'insensitive' } },
        { targetId: { contains: filters.q, mode: 'insensitive' } },
        { actor: { is: { displayName: { contains: filters.q, mode: 'insensitive' } } } },
        { actor: { is: { email: { contains: filters.q, mode: 'insensitive' } } } },
      ],
    });
  }

  const where: Prisma.AuditLogWhereInput = {
    AND: clauses,
    ...(filters.action ? { action: filters.action } : {}),
    ...(filters.actorUserId ? { actorUserId: filters.actorUserId } : {}),
    ...(filters.targetType ? { targetType: filters.targetType } : {}),
    ...(filters.outcome ? { outcome: filters.outcome } : {}),
    ...(range.start || range.end
      ? {
          createdAt: {
            ...(range.start ? { gte: range.start } : {}),
            ...(range.end ? { lt: range.end } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    database.auditLog.findMany({
      where,
      select: auditLogSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.auditLog.count({ where }),
  ]);

  return { items, total };
}
