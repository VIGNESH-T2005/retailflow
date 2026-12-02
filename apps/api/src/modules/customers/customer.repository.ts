import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

export const customerSelect = {
  id: true,
  name: true,
  phone: true,
  email: true,
  gstin: true,
  address: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CustomerSelect;

export function listCustomers(
  database: DatabaseClient,
  organizationId: string,
  query: string | undefined,
  limit: number,
) {
  return database.customer.findMany({
    where: {
      organizationId,
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: 'insensitive' } },
              { phone: { contains: query, mode: 'insensitive' } },
              { email: { contains: query, mode: 'insensitive' } },
              { gstin: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    select: customerSelect,
    orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
    take: limit,
  });
}

export function findCustomerById(
  database: DatabaseClient,
  organizationId: string,
  customerId: string,
) {
  return database.customer.findUnique({
    where: { organizationId_id: { organizationId, id: customerId } },
    select: customerSelect,
  });
}

export function createCustomer(
  database: DatabaseClient,
  input: {
    organizationId: string;
    name: string;
    phone: string | null;
    email: string | null;
    gstin: string | null;
    address: string | null;
  },
) {
  return database.customer.create({
    data: input,
    select: customerSelect,
  });
}

export interface CustomerUpdateData {
  name?: string;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
}

export function updateCustomer(
  database: DatabaseClient,
  organizationId: string,
  customerId: string,
  input: CustomerUpdateData,
) {
  return database.customer.update({
    where: { organizationId_id: { organizationId, id: customerId } },
    data: input,
    select: customerSelect,
  });
}

export type CustomerRow = Awaited<ReturnType<typeof listCustomers>>[number];
