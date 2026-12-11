import type { AuditLogEntry, AuditLogListQuery, PaginationMeta } from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { businessDayRange } from '../../lib/business-time.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { TenantContext } from '../../types/auth.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import { toAuditLogEntry } from './audit-log.mapper.js';
import { listAuditLogs, type AuditLogDateRange } from './audit-log.repository.js';

export async function getAuditLogs(
  tenant: TenantContext,
  query: AuditLogListQuery,
): Promise<{ items: AuditLogEntry[]; meta: PaginationMeta }> {
  const organization = await findOrganizationById(prisma, tenant.organizationId);
  if (!organization) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  const range: AuditLogDateRange = {};

  if (query.from) {
    range.start = businessDayRange(query.from, organization.timezone).start;
  }

  if (query.to) {
    range.end = businessDayRange(query.to, organization.timezone).end;
  }

  const { items, total } = await listAuditLogs(prisma, tenant.organizationId, query, range);

  return {
    items: items.map(toAuditLogEntry),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}
