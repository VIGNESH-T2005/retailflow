import type { TaxSetting, UpdateTaxSettingRequest } from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import {
  createTaxSetting,
  findTaxSetting,
  updateTaxSetting,
  type TaxSettingRow,
} from './tax-setting.repository.js';

function toTaxSetting(row: NonNullable<TaxSettingRow>): TaxSetting {
  return {
    legalName: row.legalName,
    gstin: row.gstin,
    address: row.address,
    standardRateBps: row.standardRateBps,
    reducedRateBps: row.reducedRateBps,
    pricesIncludeTax: row.pricesIncludeTax,
    gstScheme: row.gstScheme,
    invoicePrefix: row.invoicePrefix,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getTaxSetting(tenant: TenantContext): Promise<TaxSetting> {
  return prisma.$transaction(async (transaction) => {
    const existing = await findTaxSetting(transaction, tenant.organizationId);
    if (existing) {
      return toTaxSetting(existing);
    }

    const organization = await findOrganizationById(transaction, tenant.organizationId);
    if (!organization) {
      throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
    }

    return toTaxSetting(
      await createTaxSetting(transaction, tenant.organizationId, organization.name),
    );
  });
}

export async function editTaxSetting(
  tenant: TenantContext,
  actorUserId: string,
  input: UpdateTaxSettingRequest,
  metadata: RequestMetadata,
): Promise<TaxSetting> {
  return prisma.$transaction(async (transaction) => {
    const organization = await findOrganizationById(transaction, tenant.organizationId);
    if (!organization) {
      throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
    }

    await transaction.taxSetting.upsert({
      where: { organizationId: tenant.organizationId },
      update: {},
      create: {
        organizationId: tenant.organizationId,
        legalName: organization.name,
        updatedAt: new Date(),
      },
      select: { organizationId: true },
    });

    const setting = await updateTaxSetting(transaction, tenant.organizationId, {
      ...(input.legalName !== undefined ? { legalName: input.legalName } : {}),
      ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.standardRateBps !== undefined ? { standardRateBps: input.standardRateBps } : {}),
      ...(input.reducedRateBps !== undefined ? { reducedRateBps: input.reducedRateBps } : {}),
      ...(input.pricesIncludeTax !== undefined ? { pricesIncludeTax: input.pricesIncludeTax } : {}),
      ...(input.gstScheme !== undefined ? { gstScheme: input.gstScheme } : {}),
      ...(input.invoicePrefix !== undefined ? { invoicePrefix: input.invoicePrefix } : {}),
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.TAX_SETTINGS_UPDATED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'tax_setting',
      targetId: setting.updatedAt.toISOString(),
      metadata: {
        fields: Object.keys(input),
        standardRateBps: setting.standardRateBps,
        reducedRateBps: setting.reducedRateBps,
        pricesIncludeTax: setting.pricesIncludeTax,
      },
      ...auditFields(metadata),
    });

    return toTaxSetting(setting);
  });
}
