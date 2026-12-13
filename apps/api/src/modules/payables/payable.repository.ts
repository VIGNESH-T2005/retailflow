import { Prisma } from '../../generated/prisma/client.js';
import { paginationOffset } from '../../lib/pagination.js';

type DatabaseClient = Prisma.TransactionClient;

export interface PayableListFilters {
  page: number;
  pageSize: number;
  currency: string;
  supplierId?: string | undefined;
  status?: 'OUTSTANDING' | 'OVERDUE' | 'PAID' | undefined;
  q?: string | undefined;
  today: string;
}

export interface PayableRow {
  supplierInvoiceId: string;
  supplierInvoiceNumber: string;
  purchaseOrderId: string;
  supplierId: string;
  supplierName: string;
  supplierStatus: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  currency: string;
  invoiceDate: string;
  dueDate: string | null;
  total: string;
  amountPaid: string;
  balanceDue: string;
  createdAt: Date;
}

export interface PayablesSummaryRow {
  outstanding: string;
  overdue: string;
  paid: string;
  invoiceCount: number;
  overdueCount: number;
}

function payableRowsCte(organizationId: string, filters: PayableListFilters): Prisma.Sql {
  const supplierFilter = filters.supplierId
    ? Prisma.sql`AND i."supplier_id" = ${filters.supplierId}::uuid`
    : Prisma.empty;
  const searchFilter = filters.q
    ? Prisma.sql`AND (
          i."supplier_invoice_number" ILIKE ${`%${filters.q}%`}
          OR s."name" ILIKE ${`%${filters.q}%`}
        )`
    : Prisma.empty;

  return Prisma.sql`
    WITH paid AS (
      SELECT
        a."supplier_invoice_id" AS "invoice_id",
        SUM(a."amount") AS "amount_paid"
      FROM "supplier_payment_allocations" a
      JOIN "supplier_payments" p
        ON p."organization_id" = a."organization_id"
       AND p."id" = a."supplier_payment_id"
      WHERE a."organization_id" = ${organizationId}::uuid
        AND NOT EXISTS (
          SELECT 1
          FROM "supplier_payment_voids" v
          WHERE v."organization_id" = a."organization_id"
            AND v."supplier_payment_id" = a."supplier_payment_id"
        )
      GROUP BY a."supplier_invoice_id"
    ),
    rows AS (
      SELECT
        i."id" AS "supplierInvoiceId",
        i."supplier_invoice_number" AS "supplierInvoiceNumber",
        i."purchase_order_id" AS "purchaseOrderId",
        i."supplier_id" AS "supplierId",
        s."name" AS "supplierName",
        s."status"::text AS "supplierStatus",
        i."currency" AS "currency",
        to_char(i."invoice_date", 'YYYY-MM-DD') AS "invoiceDate",
        CASE
          WHEN i."due_date" IS NULL THEN NULL
          ELSE to_char(i."due_date", 'YYYY-MM-DD')
        END AS "dueDate",
        i."total"::text AS "total",
        COALESCE(paid."amount_paid", 0)::text AS "amountPaid",
        GREATEST(i."total" - COALESCE(paid."amount_paid", 0), 0)::text AS "balanceDue",
        i."created_at" AS "createdAt"
      FROM "supplier_invoices" i
      JOIN "suppliers" s
        ON s."organization_id" = i."organization_id"
       AND s."id" = i."supplier_id"
      LEFT JOIN paid ON paid."invoice_id" = i."id"
      WHERE i."organization_id" = ${organizationId}::uuid
        AND i."currency" = ${filters.currency}
        ${supplierFilter}
        ${searchFilter}
    )
  `;
}

function payableStatusFilter(filters: PayableListFilters): Prisma.Sql {
  if (filters.status === 'OUTSTANDING') {
    return Prisma.sql`WHERE r."balanceDue"::numeric > 0`;
  }
  if (filters.status === 'OVERDUE') {
    return Prisma.sql`
      WHERE r."balanceDue"::numeric > 0
        AND r."dueDate" IS NOT NULL
        AND r."dueDate" < ${filters.today}
    `;
  }
  if (filters.status === 'PAID') {
    return Prisma.sql`WHERE r."balanceDue"::numeric <= 0`;
  }

  return Prisma.empty;
}

export async function listPayables(
  database: DatabaseClient,
  organizationId: string,
  filters: PayableListFilters,
): Promise<{ items: PayableRow[]; total: number }> {
  const cte = payableRowsCte(organizationId, filters);
  const statusFilter = payableStatusFilter(filters);

  const [items, totals] = await Promise.all([
    database.$queryRaw<PayableRow[]>`
      ${cte}
      SELECT r.*
      FROM rows r
      ${statusFilter}
      ORDER BY
        CASE
          WHEN r."balanceDue"::numeric > 0
           AND r."dueDate" IS NOT NULL
           AND r."dueDate" < ${filters.today}
          THEN 0 ELSE 1
        END,
        r."dueDate" ASC NULLS LAST,
        r."createdAt" ASC,
        r."supplierInvoiceId" ASC
      LIMIT ${filters.pageSize}
      OFFSET ${paginationOffset(filters.page, filters.pageSize)}
    `,
    database.$queryRaw<Array<{ total: number }>>`
      ${cte}
      SELECT COUNT(*)::int AS "total"
      FROM rows r
      ${statusFilter}
    `,
  ]);

  return { items, total: totals[0]?.total ?? 0 };
}

export async function summarizePayables(
  database: DatabaseClient,
  organizationId: string,
  filters: PayableListFilters,
): Promise<PayablesSummaryRow> {
  const rows = await database.$queryRaw<PayablesSummaryRow[]>`
    ${payableRowsCte(organizationId, filters)}
    SELECT
      COALESCE(SUM(GREATEST(r."balanceDue"::numeric, 0)), 0)::text AS "outstanding",
      COALESCE(
        SUM(
          CASE
            WHEN r."dueDate" IS NOT NULL
             AND r."dueDate" < ${filters.today}
             AND r."balanceDue"::numeric > 0
            THEN r."balanceDue"::numeric
            ELSE 0
          END
        ),
        0
      )::text AS "overdue",
      COALESCE(
        SUM(LEAST(r."amountPaid"::numeric, r."total"::numeric)),
        0
      )::text AS "paid",
      COUNT(*) FILTER (WHERE r."balanceDue"::numeric > 0)::int AS "invoiceCount",
      COUNT(*) FILTER (
        WHERE r."dueDate" IS NOT NULL
          AND r."dueDate" < ${filters.today}
          AND r."balanceDue"::numeric > 0
      )::int AS "overdueCount"
    FROM rows r
    ${payableStatusFilter(filters)}
  `;

  return (
    rows[0] ?? {
      outstanding: '0',
      overdue: '0',
      paid: '0',
      invoiceCount: 0,
      overdueCount: 0,
    }
  );
}
