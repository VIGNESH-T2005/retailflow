import {
  formatMoney,
  type Payable,
  type PayableListQuery,
  type PayablesSummary,
} from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { todayBusinessDate } from '../../lib/business-time.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { TenantContext } from '../../types/auth.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import { listPayables, summarizePayables } from './payable.repository.js';
import { toPayable } from './payables.mapper.js';

export interface PayableListResult {
  items: Payable[];
  meta: ReturnType<typeof toPaginationMeta>;
  summary: PayablesSummary;
}

export async function getPayables(
  tenant: TenantContext,
  query: PayableListQuery,
): Promise<PayableListResult> {
  const organization = await findOrganizationById(prisma, tenant.organizationId);
  if (!organization) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  const today = todayBusinessDate(organization.timezone);
  const filters = {
    page: query.page,
    pageSize: query.pageSize,
    currency: organization.currency,
    supplierId: query.supplierId,
    status: query.status,
    q: query.q,
    today,
  };

  const [{ items, total }, summary] = await Promise.all([
    listPayables(prisma, tenant.organizationId, filters),
    summarizePayables(prisma, tenant.organizationId, filters),
  ]);

  return {
    items: items.map((row) => toPayable(row, today)),
    meta: toPaginationMeta(query.page, query.pageSize, total),
    summary: {
      currency: organization.currency,
      outstanding: formatMoney(summary.outstanding),
      overdue: formatMoney(summary.overdue),
      paid: formatMoney(summary.paid),
      invoiceCount: summary.invoiceCount,
      overdueCount: summary.overdueCount,
    },
  };
}
