import type { Prisma } from '../../generated/prisma/client.js';
import { addBusinessDays } from '../../lib/business-time.js';

type DatabaseClient = Prisma.TransactionClient;

const reportSaleSelect = {
  id: true,
  status: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  items: {
    select: {
      quantity: true,
      netAmount: true,
      taxRateBps: true,
      taxAmount: true,
    },
  },
  payments: {
    select: { method: true, amount: true },
  },
  invoice: {
    select: { snapshot: true },
  },
} satisfies Prisma.SaleSelect;

const reportReturnSelect = {
  id: true,
  total: true,
  taxTotal: true,
  items: {
    select: {
      netAmount: true,
      taxRateBps: true,
      taxAmount: true,
    },
  },
  refunds: {
    select: { method: true, amount: true },
  },
  creditNote: {
    select: { snapshot: true },
  },
} satisfies Prisma.SaleReturnSelect;

const reportVoidSelect = {
  id: true,
  total: true,
  taxTotal: true,
  refunds: {
    select: { method: true, amount: true },
  },
  sale: {
    select: {
      items: {
        select: {
          netAmount: true,
          taxRateBps: true,
          taxAmount: true,
        },
      },
      invoice: {
        select: { snapshot: true },
      },
    },
  },
} satisfies Prisma.SaleVoidSelect;

const reportExchangeSelect = {
  id: true,
  returnTotal: true,
  replacementTotal: true,
  customerPaymentTotal: true,
  storeRefundTotal: true,
} satisfies Prisma.SaleExchangeSelect;

const reportExpenseSelect = {
  amount: true,
  method: true,
} satisfies Prisma.ExpenseSelect;

export function findReportBranch(
  database: DatabaseClient,
  organizationId: string,
  branchId: string,
) {
  return database.branch.findFirst({
    where: { organizationId, id: branchId },
    select: { id: true, name: true, code: true },
  });
}

export function findReportSales(
  database: DatabaseClient,
  organizationId: string,
  range: { start: Date; end: Date },
  branchId?: string,
) {
  return database.sale.findMany({
    where: {
      organizationId,
      completedAt: { gte: range.start, lt: range.end },
      ...(branchId ? { branchId } : {}),
    },
    select: reportSaleSelect,
    orderBy: [{ completedAt: 'asc' }, { id: 'asc' }],
  });
}

export function findReportReturns(
  database: DatabaseClient,
  organizationId: string,
  range: { start: Date; end: Date },
  branchId?: string,
) {
  return database.saleReturn.findMany({
    where: {
      organizationId,
      status: 'COMPLETED',
      completedAt: { gte: range.start, lt: range.end },
      ...(branchId ? { branchId } : {}),
    },
    select: reportReturnSelect,
    orderBy: [{ completedAt: 'asc' }, { id: 'asc' }],
  });
}

export function findReportVoids(
  database: DatabaseClient,
  organizationId: string,
  range: { start: Date; end: Date },
  branchId?: string,
) {
  return database.saleVoid.findMany({
    where: {
      organizationId,
      completedAt: { gte: range.start, lt: range.end },
      ...(branchId ? { branchId } : {}),
    },
    select: reportVoidSelect,
    orderBy: [{ completedAt: 'asc' }, { id: 'asc' }],
  });
}

export function findReportExchanges(
  database: DatabaseClient,
  organizationId: string,
  range: { start: Date; end: Date },
  branchId?: string,
) {
  return database.saleExchange.findMany({
    where: {
      organizationId,
      completedAt: { gte: range.start, lt: range.end },
      ...(branchId ? { originalSale: { branchId } } : {}),
    },
    select: reportExchangeSelect,
    orderBy: [{ completedAt: 'asc' }, { id: 'asc' }],
  });
}

export function findReportExpenses(
  database: DatabaseClient,
  organizationId: string,
  dateKey: string,
  branchId?: string,
) {
  const start = new Date(`${dateKey}T00:00:00.000Z`);
  const end = new Date(`${addBusinessDays(dateKey, 1)}T00:00:00.000Z`);

  return database.expense.findMany({
    where: {
      organizationId,
      businessDate: { gte: start, lt: end },
      voidRecord: { is: null },
      ...(branchId ? { branchId } : {}),
    },
    select: reportExpenseSelect,
    orderBy: [{ businessDate: 'asc' }, { id: 'asc' }],
  });
}

export function countPendingReturns(
  database: DatabaseClient,
  organizationId: string,
  branchId?: string,
) {
  return database.saleReturn.count({
    where: {
      organizationId,
      status: 'PENDING_APPROVAL',
      ...(branchId ? { branchId } : {}),
    },
  });
}

const salesExportSelect = {
  id: true,
  status: true,
  completedAt: true,
  branch: { select: { name: true, code: true } },
  createdBy: { select: { displayName: true } },
  customer: { select: { name: true } },
  invoice: { select: { invoiceNumber: true } },
  items: {
    select: {
      name: true,
      sku: true,
      quantity: true,
      unit: true,
      grossAmount: true,
      discountAmount: true,
      netAmount: true,
      taxRateBps: true,
      taxAmount: true,
      lineTotal: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.SaleSelect;

export function findSalesExportRows(
  database: DatabaseClient,
  organizationId: string,
  range: { start: Date; end: Date },
  branchId?: string,
) {
  return database.sale.findMany({
    where: {
      organizationId,
      completedAt: { gte: range.start, lt: range.end },
      ...(branchId ? { branchId } : {}),
    },
    select: salesExportSelect,
    orderBy: [{ completedAt: 'asc' }, { id: 'asc' }],
  });
}

export type ReportSaleRow = Awaited<ReturnType<typeof findReportSales>>[number];
export type ReportReturnRow = Awaited<ReturnType<typeof findReportReturns>>[number];
export type ReportVoidRow = Awaited<ReturnType<typeof findReportVoids>>[number];
export type ReportExchangeRow = Awaited<ReturnType<typeof findReportExchanges>>[number];
