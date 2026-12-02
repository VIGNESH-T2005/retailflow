import type {
  CreateSupplierRequest,
  Supplier,
  SupplierListQuery,
  UpdateSupplierRequest,
} from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { normalizeNameKey } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import {
  createSupplier,
  findSupplierById,
  findSupplierByNameKey,
  listSuppliers,
  updateSupplier,
  type SupplierRow,
} from './supplier.repository.js';

function toSupplier(row: SupplierRow): Supplier {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contactName,
    phone: row.phone,
    email: row.email,
    gstin: row.gstin,
    address: row.address,
    paymentTermsDays: row.paymentTermsDays,
    notes: row.notes,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function optionalText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function assertNameAvailable(
  organizationId: string,
  name: string,
  excludeSupplierId?: string,
): Promise<void> {
  const existing = await findSupplierByNameKey(prisma, organizationId, normalizeNameKey(name));
  if (existing && existing.id !== excludeSupplierId) {
    throw new AppError(409, 'CONFLICT', 'A supplier with this name already exists.', [
      { field: 'name', code: 'DUPLICATE_SUPPLIER', message: 'Supplier names must be unique.' },
    ]);
  }
}

export async function getSuppliers(
  tenant: TenantContext,
  query: SupplierListQuery,
): Promise<{ items: Supplier[]; meta: ReturnType<typeof toPaginationMeta> }> {
  const { items, total } = await listSuppliers(prisma, tenant.organizationId, query);
  return {
    items: items.map(toSupplier),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getSupplier(tenant: TenantContext, supplierId: string): Promise<Supplier> {
  const supplier = await findSupplierById(prisma, tenant.organizationId, supplierId);
  if (!supplier) {
    throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
  }

  return toSupplier(supplier);
}

export async function registerSupplier(
  tenant: TenantContext,
  actorUserId: string,
  input: CreateSupplierRequest,
  metadata: RequestMetadata,
): Promise<Supplier> {
  await assertNameAvailable(tenant.organizationId, input.name);

  const saved = await prisma.$transaction(async (transaction) => {
    const supplier = await createSupplier(transaction, {
      organizationId: tenant.organizationId,
      name: input.name,
      nameKey: normalizeNameKey(input.name),
      contactName: optionalText(input.contactName),
      phone: optionalText(input.phone),
      email: optionalText(input.email),
      gstin: optionalText(input.gstin),
      address: optionalText(input.address),
      paymentTermsDays: input.paymentTermsDays,
      notes: optionalText(input.notes),
      status: input.status,
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.SUPPLIER_CREATED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'supplier',
      targetId: supplier.id,
      metadata: {
        name: supplier.name,
        status: supplier.status,
        paymentTermsDays: supplier.paymentTermsDays,
      },
      ...auditFields(metadata),
    });

    return supplier;
  });

  return toSupplier(saved);
}

export async function modifySupplier(
  tenant: TenantContext,
  actorUserId: string,
  supplierId: string,
  input: UpdateSupplierRequest,
  metadata: RequestMetadata,
): Promise<Supplier> {
  const existing = await findSupplierById(prisma, tenant.organizationId, supplierId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
  }

  if (input.name && normalizeNameKey(input.name) !== normalizeNameKey(existing.name)) {
    await assertNameAvailable(tenant.organizationId, input.name, supplierId);
  }

  const updated = await prisma.$transaction(async (transaction) => {
    const supplier = await updateSupplier(transaction, tenant.organizationId, supplierId, {
      ...(input.name !== undefined
        ? { name: input.name, nameKey: normalizeNameKey(input.name) }
        : {}),
      ...(input.contactName !== undefined ? { contactName: optionalText(input.contactName) } : {}),
      ...(input.phone !== undefined ? { phone: optionalText(input.phone) } : {}),
      ...(input.email !== undefined ? { email: optionalText(input.email) } : {}),
      ...(input.gstin !== undefined ? { gstin: optionalText(input.gstin) } : {}),
      ...(input.address !== undefined ? { address: optionalText(input.address) } : {}),
      ...(input.paymentTermsDays !== undefined ? { paymentTermsDays: input.paymentTermsDays } : {}),
      ...(input.notes !== undefined ? { notes: optionalText(input.notes) } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.SUPPLIER_UPDATED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'supplier',
      targetId: supplierId,
      metadata: {
        changedFields: Object.keys(input),
        status: supplier.status,
      },
      ...auditFields(metadata),
    });

    return supplier;
  });

  return toSupplier(updated);
}
