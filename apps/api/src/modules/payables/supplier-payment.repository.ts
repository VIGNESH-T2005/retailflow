import { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

export const supplierPaymentAllocationSelect = {
  id: true,
  supplierInvoiceId: true,
  amount: true,
  supplierInvoice: {
    select: {
      supplierInvoiceNumber: true,
      total: true,
      dueDate: true,
    },
  },
} satisfies Prisma.SupplierPaymentAllocationSelect;

export const supplierPaymentSelect = {
  id: true,
  paymentNumber: true,
  paymentDate: true,
  method: true,
  reference: true,
  notes: true,
  currency: true,
  amount: true,
  createdAt: true,
  supplier: { select: { id: true, name: true, status: true } },
  createdBy: { select: { id: true, displayName: true } },
  allocations: {
    select: supplierPaymentAllocationSelect,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
  voidRecord: {
    select: {
      reason: true,
      voidedAt: true,
      voidedBy: { select: { id: true, displayName: true } },
    },
  },
} satisfies Prisma.SupplierPaymentSelect;

export interface SupplierPaymentListFilters {
  page: number;
  pageSize: number;
  supplierId?: string | undefined;
  supplierInvoiceId?: string | undefined;
  status?: 'RECORDED' | 'VOIDED' | undefined;
}

export async function listSupplierPayments(
  database: DatabaseClient,
  organizationId: string,
  filters: SupplierPaymentListFilters,
) {
  const where: Prisma.SupplierPaymentWhereInput = {
    organizationId,
    ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
    ...(filters.supplierInvoiceId
      ? { allocations: { some: { supplierInvoiceId: filters.supplierInvoiceId } } }
      : {}),
    ...(filters.status === 'RECORDED'
      ? { voidRecord: { is: null } }
      : filters.status === 'VOIDED'
        ? { voidRecord: { isNot: null } }
        : {}),
  };

  const [items, total] = await Promise.all([
    database.supplierPayment.findMany({
      where,
      select: supplierPaymentSelect,
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      skip: paginationOffset(filters.page, filters.pageSize),
      take: filters.pageSize,
    }),
    database.supplierPayment.count({ where }),
  ]);

  return { items, total };
}

export function findSupplierPaymentById(
  database: DatabaseClient,
  organizationId: string,
  supplierPaymentId: string,
) {
  return database.supplierPayment.findUnique({
    where: { organizationId_id: { organizationId, id: supplierPaymentId } },
    select: supplierPaymentSelect,
  });
}

export function findSupplierPaymentByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.supplierPayment.findUnique({
    where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
    select: { ...supplierPaymentSelect, requestHash: true },
  });
}

export function findSupplierPaymentVoidByIdempotencyKey(
  database: DatabaseClient,
  organizationId: string,
  idempotencyKey: string,
) {
  return database.supplierPaymentVoid.findUnique({
    where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
    select: { supplierPaymentId: true, requestHash: true },
  });
}

export function findSupplierPaymentVoidByPaymentId(
  database: DatabaseClient,
  organizationId: string,
  supplierPaymentId: string,
) {
  return database.supplierPaymentVoid.findUnique({
    where: { organizationId_supplierPaymentId: { organizationId, supplierPaymentId } },
    select: { id: true, reason: true },
  });
}

export interface LockedSupplierPaymentRow {
  id: string;
  supplierId: string;
  paymentNumber: string;
  amount: string;
}

export async function lockSupplierPaymentRow(
  database: DatabaseClient,
  organizationId: string,
  supplierPaymentId: string,
): Promise<LockedSupplierPaymentRow | null> {
  const rows = await database.$queryRaw<LockedSupplierPaymentRow[]>`
    SELECT
      "id",
      "supplier_id" AS "supplierId",
      "payment_number" AS "paymentNumber",
      "amount"::text AS "amount"
    FROM "supplier_payments"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "id" = ${supplierPaymentId}::uuid
    FOR UPDATE
  `;

  return rows[0] ?? null;
}

export interface LockedSupplierInvoiceRow {
  id: string;
  supplierInvoiceNumber: string;
  total: string;
  currency: string;
}

/**
 * Locks invoices in a stable id order. Payments that touch the same invoice
 * serialize, so two cashiers cannot allocate more than the outstanding balance.
 */
export async function lockSupplierInvoicesForPayment(
  database: DatabaseClient,
  organizationId: string,
  supplierId: string,
  supplierInvoiceIds: string[],
): Promise<LockedSupplierInvoiceRow[]> {
  return database.$queryRaw<LockedSupplierInvoiceRow[]>`
    SELECT
      "id",
      "supplier_invoice_number" AS "supplierInvoiceNumber",
      "total"::text AS "total",
      "currency"
    FROM "supplier_invoices"
    WHERE "organization_id" = ${organizationId}::uuid
      AND "supplier_id" = ${supplierId}::uuid
      AND "id" IN (${Prisma.join(supplierInvoiceIds)})
    ORDER BY "id"
    FOR UPDATE
  `;
}

export async function findPaidAmountsForInvoices(
  database: DatabaseClient,
  organizationId: string,
  supplierInvoiceIds: string[],
): Promise<Map<string, string>> {
  if (supplierInvoiceIds.length === 0) {
    return new Map();
  }

  const rows = await database.$queryRaw<Array<{ supplierInvoiceId: string; amountPaid: string }>>`
    SELECT
      a."supplier_invoice_id" AS "supplierInvoiceId",
      SUM(a."amount")::text AS "amountPaid"
    FROM "supplier_payment_allocations" a
    JOIN "supplier_payments" p
      ON p."organization_id" = a."organization_id"
     AND p."id" = a."supplier_payment_id"
    WHERE a."organization_id" = ${organizationId}::uuid
      AND a."supplier_invoice_id" IN (${Prisma.join(supplierInvoiceIds)})
      AND NOT EXISTS (
        SELECT 1
        FROM "supplier_payment_voids" v
        WHERE v."organization_id" = a."organization_id"
          AND v."supplier_payment_id" = a."supplier_payment_id"
      )
    GROUP BY a."supplier_invoice_id"
  `;

  return new Map(rows.map((row) => [row.supplierInvoiceId, row.amountPaid]));
}

export async function allocateSupplierPaymentNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<number> {
  const rows = await database.$queryRaw<Array<{ last: number }>>`
    INSERT INTO "purchase_sequences" (
      "organization_id",
      "last_payment_number",
      "updated_at"
    )
    VALUES (${organizationId}::uuid, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("organization_id") DO UPDATE
       SET "last_payment_number" = "purchase_sequences"."last_payment_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
    RETURNING "last_payment_number" AS "last"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Supplier payment number allocation did not return a value.');
  }

  return row.last;
}

export interface CreateSupplierPaymentData {
  id: string;
  organizationId: string;
  supplierId: string;
  paymentNumber: string;
  sequence: number;
  paymentDate: Date;
  method: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD';
  reference: string | null;
  notes: string | null;
  currency: string;
  amount: string;
  idempotencyKey: string;
  requestHash: string;
  createdByUserId: string;
}

export function createSupplierPayment(database: DatabaseClient, input: CreateSupplierPaymentData) {
  return database.supplierPayment.create({
    data: input,
    select: { id: true, paymentNumber: true },
  });
}

export interface CreateSupplierPaymentAllocationData {
  organizationId: string;
  supplierPaymentId: string;
  supplierInvoiceId: string;
  supplierId: string;
  amount: string;
}

export function createSupplierPaymentAllocations(
  database: DatabaseClient,
  allocations: CreateSupplierPaymentAllocationData[],
): Promise<{ count: number }> {
  return database.supplierPaymentAllocation.createMany({ data: allocations });
}

export interface CreateSupplierPaymentVoidData {
  id: string;
  organizationId: string;
  supplierPaymentId: string;
  reason: string;
  idempotencyKey: string;
  requestHash: string;
  voidedByUserId: string;
  voidedAt: Date;
}

export function createSupplierPaymentVoid(
  database: DatabaseClient,
  input: CreateSupplierPaymentVoidData,
) {
  return database.supplierPaymentVoid.create({
    data: input,
    select: { id: true },
  });
}

export type SupplierPaymentRow = NonNullable<Awaited<ReturnType<typeof findSupplierPaymentById>>>;
export type SupplierPaymentWithIdempotencyRow = NonNullable<
  Awaited<ReturnType<typeof findSupplierPaymentByIdempotencyKey>>
>;
