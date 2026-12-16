import type { Prisma } from '../generated/prisma/client.js';

export const AUDIT_ACTIONS = {
  USER_REGISTERED: 'auth.registered',
  LOGIN_SUCCEEDED: 'auth.login_succeeded',
  LOGIN_FAILED: 'auth.login_failed',
  LOGOUT: 'auth.logged_out',
  ORGANIZATION_CREATED: 'organization.created',
  MEMBER_ADDED: 'membership.added',
  MEMBER_ROLE_CHANGED: 'membership.role_changed',
  MEMBER_REMOVED: 'membership.removed',
  BRANCH_CREATED: 'branch.created',
  BRANCH_UPDATED: 'branch.updated',
  BRANCH_DEACTIVATED: 'branch.deactivated',
  BRANCH_REACTIVATED: 'branch.reactivated',
  CATEGORY_CREATED: 'category.created',
  CATEGORY_UPDATED: 'category.updated',
  CATEGORY_DELETED: 'category.deleted',
  PRODUCT_CREATED: 'product.created',
  PRODUCT_UPDATED: 'product.updated',
  PRODUCT_ARCHIVED: 'product.archived',
  STOCK_ADJUSTED: 'inventory.adjusted',
  CUSTOMER_CREATED: 'customer.created',
  CUSTOMER_UPDATED: 'customer.updated',
  TAX_SETTINGS_UPDATED: 'tax_settings.updated',
  SALE_COMPLETED: 'sale.completed',
  SUPPLIER_CREATED: 'supplier.created',
  SUPPLIER_UPDATED: 'supplier.updated',
  PURCHASE_ORDER_CREATED: 'purchase_order.created',
  PURCHASE_ORDER_UPDATED: 'purchase_order.updated',
  PURCHASE_ORDER_ORDERED: 'purchase_order.ordered',
  PURCHASE_ORDER_CANCELLED: 'purchase_order.cancelled',
  PURCHASE_RECEIVED: 'purchase.received',
  SUPPLIER_INVOICE_CREATED: 'supplier_invoice.created',
  PURCHASE_RETURNED: 'purchase.returned',
  SUPPLIER_PAYMENT_RECORDED: 'supplier_payment.recorded',
  SUPPLIER_PAYMENT_VOIDED: 'supplier_payment.voided',
  EXPENSE_CATEGORY_CREATED: 'expense_category.created',
  EXPENSE_CATEGORY_UPDATED: 'expense_category.updated',
  EXPENSE_RECORDED: 'expense.recorded',
  EXPENSE_VOIDED: 'expense.voided',
  SALE_RETURN_REQUESTED: 'sale.return_requested',
  SALE_RETURN_COMPLETED: 'sale.return_completed',
  SALE_RETURN_REJECTED: 'sale.return_rejected',
  SALE_VOIDED: 'sale.voided',
  SALE_EXCHANGED: 'sale.exchanged',
  STOCK_TRANSFER_CREATED: 'stock_transfer.created',
  STOCK_TRANSFER_DISPATCHED: 'stock_transfer.dispatched',
  STOCK_TRANSFER_RECEIVED: 'stock_transfer.received',
  STOCK_TRANSFER_CANCELLED: 'stock_transfer.cancelled',
  STOCK_COUNT_CREATED: 'stock_count.created',
  STOCK_COUNT_COUNTS_SAVED: 'stock_count.counts_saved',
  STOCK_COUNT_POSTED: 'stock_count.posted',
  STOCK_COUNT_CANCELLED: 'stock_count.cancelled',
  REPORT_DAY_CLOSED: 'report.day_closed',
  GST_RETURN_FILED: 'gst.return_filed',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export type AuditDatabase = Pick<Prisma.TransactionClient, 'auditLog'>;

export interface AuditEntry {
  action: AuditAction;
  organizationId?: string;
  actorUserId?: string;
  targetType?: string;
  targetId?: string;
  outcome?: 'SUCCESS' | 'FAILURE';
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Prisma.InputJsonObject;
}

export async function recordAudit(database: AuditDatabase, entry: AuditEntry): Promise<void> {
  await database.auditLog.create({
    data: {
      action: entry.action,
      outcome: entry.outcome ?? 'SUCCESS',
      ...(entry.organizationId ? { organizationId: entry.organizationId } : {}),
      ...(entry.actorUserId ? { actorUserId: entry.actorUserId } : {}),
      ...(entry.targetType ? { targetType: entry.targetType } : {}),
      ...(entry.targetId ? { targetId: entry.targetId } : {}),
      ...(entry.requestId ? { requestId: entry.requestId } : {}),
      ...(entry.ipAddress ? { ipAddress: entry.ipAddress } : {}),
      ...(entry.userAgent ? { userAgent: entry.userAgent } : {}),
      ...(entry.metadata ? { metadata: entry.metadata } : {}),
    },
  });
}
