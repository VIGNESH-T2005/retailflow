import type { CreateCustomerRequest, Customer, UpdateCustomerRequest } from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { getCreditBalance, getCreditBalances } from './customer-credit.service.js';
import {
  createCustomer,
  findCustomerById,
  listCustomers,
  updateCustomer,
  type CustomerRow,
} from './customer.repository.js';

function toCustomer(row: CustomerRow, creditBalance: string): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    gstin: row.gstin,
    address: row.address,
    creditBalance,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getCustomers(
  tenant: TenantContext,
  query: string | undefined,
  limit: number,
): Promise<Customer[]> {
  const customers = await listCustomers(prisma, tenant.organizationId, query, limit);
  const balances = await getCreditBalances(
    prisma,
    tenant.organizationId,
    customers.map((customer) => customer.id),
  );

  return customers.map((customer) => toCustomer(customer, balances.get(customer.id) ?? '0.0000'));
}

export async function getCustomer(tenant: TenantContext, customerId: string): Promise<Customer> {
  const customer = await findCustomerById(prisma, tenant.organizationId, customerId);
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found.');
  }

  const creditBalance = await getCreditBalance(prisma, tenant.organizationId, customerId);
  return toCustomer(customer, creditBalance);
}

export async function addCustomer(
  tenant: TenantContext,
  actorUserId: string,
  input: CreateCustomerRequest,
  metadata: RequestMetadata,
): Promise<Customer> {
  return prisma.$transaction(async (transaction) => {
    const customer = await createCustomer(transaction, {
      organizationId: tenant.organizationId,
      name: input.name,
      phone: input.phone ?? null,
      email: input.email ?? null,
      gstin: input.gstin ?? null,
      address: input.address ?? null,
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.CUSTOMER_CREATED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'customer',
      targetId: customer.id,
      metadata: { name: customer.name },
      ...auditFields(metadata),
    });

    return toCustomer(customer, '0.0000');
  });
}

export async function editCustomer(
  tenant: TenantContext,
  actorUserId: string,
  customerId: string,
  input: UpdateCustomerRequest,
  metadata: RequestMetadata,
): Promise<Customer> {
  const existing = await findCustomerById(prisma, tenant.organizationId, customerId);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found.');
  }

  return prisma.$transaction(async (transaction) => {
    const customer = await updateCustomer(transaction, tenant.organizationId, customerId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
    });

    await recordAudit(transaction, {
      action: AUDIT_ACTIONS.CUSTOMER_UPDATED,
      organizationId: tenant.organizationId,
      actorUserId,
      targetType: 'customer',
      targetId: customer.id,
      metadata: { name: customer.name, fields: Object.keys(input) },
      ...auditFields(metadata),
    });

    const creditBalance = await getCreditBalance(transaction, tenant.organizationId, customerId);
    return toCustomer(customer, creditBalance);
  });
}
