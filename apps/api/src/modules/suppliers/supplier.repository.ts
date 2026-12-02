import type { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

export const supplierSelect = {
  id: true,
  name: true,
  contactName: true,
  phone: true,
  email: true,
  gstin: true,
  address: true,
  paymentTermsDays: true,
  notes: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SupplierSelect;

export interface SupplierListFilters {
  page: number;
  pageSize: number;
  q?: string | undefined;
  status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' | undefined;
}

export async function listSuppliers(
  database: DatabaseClient,
  organizationId: string,
  filters: SupplierListFilters,
) {
  const where: Prisma.SupplierWhereInput = {
    organizationId,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.q
      ? {
          OR: [
            { name: { contains: filters.q, mode: 'insensitive' } },
            { contactName: { contains: filters.q, mode: 'insensitive' } },
            { phone: { contains: filters.q, mode: 'insensitive' } },
            { email: { contains: filters.q, mode: 'insensitive' } },
            { gstin: { contains: filters.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    database.supplier.findMany({
      where,
      select: supplierSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.supplier.count({ where }),
  ]);

  return { items, total };
}

export function findSupplierById(
  database: DatabaseClient,
  organizationId: string,
  supplierId: string,
) {
  return database.supplier.findUnique({
    where: { organizationId_id: { organizationId, id: supplierId } },
    select: supplierSelect,
  });
}

export function findSupplierByNameKey(
  database: DatabaseClient,
  organizationId: string,
  nameKey: string,
) {
  return database.supplier.findUnique({
    where: { organizationId_nameKey: { organizationId, nameKey } },
    select: { id: true },
  });
}

export interface CreateSupplierData {
  organizationId: string;
  name: string;
  nameKey: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  paymentTermsDays: number;
  notes: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
}

export function createSupplier(database: DatabaseClient, input: CreateSupplierData) {
  return database.supplier.create({
    data: input,
    select: supplierSelect,
  });
}

export type UpdateSupplierData = Partial<Omit<CreateSupplierData, 'organizationId'>>;

export function updateSupplier(
  database: DatabaseClient,
  organizationId: string,
  supplierId: string,
  input: UpdateSupplierData,
) {
  return database.supplier.update({
    where: { organizationId_id: { organizationId, id: supplierId } },
    data: input,
    select: supplierSelect,
  });
}

export type SupplierRow = Awaited<ReturnType<typeof listSuppliers>>['items'][number];
