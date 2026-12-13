import type { AuditOutcome } from '@retailflow/contracts';

export const auditActionLabels: Record<string, string> = {
  'auth.registered': 'User registered',
  'auth.login_succeeded': 'Signed in',
  'auth.login_failed': 'Sign-in failed',
  'auth.logged_out': 'Signed out',
  'organization.created': 'Organization created',
  'membership.added': 'Team member added',
  'membership.role_changed': 'Team member role changed',
  'membership.removed': 'Team member removed',
  'branch.created': 'Branch created',
  'branch.updated': 'Branch updated',
  'branch.deactivated': 'Branch deactivated',
  'branch.reactivated': 'Branch reactivated',
  'category.created': 'Category created',
  'category.updated': 'Category updated',
  'category.deleted': 'Category deleted',
  'product.created': 'Product created',
  'product.updated': 'Product updated',
  'product.archived': 'Product archived',
  'inventory.adjusted': 'Stock adjusted',
  'customer.created': 'Customer created',
  'customer.updated': 'Customer updated',
  'tax_settings.updated': 'GST settings updated',
  'sale.completed': 'Sale completed',
  'supplier.created': 'Supplier created',
  'supplier.updated': 'Supplier updated',
  'purchase_order.created': 'Purchase order created',
  'purchase_order.updated': 'Purchase order updated',
  'purchase_order.ordered': 'Purchase order placed',
  'purchase_order.cancelled': 'Purchase order cancelled',
  'purchase.received': 'Goods received',
  'supplier_invoice.created': 'Supplier invoice recorded',
  'supplier_payment.recorded': 'Supplier payment recorded',
  'supplier_payment.voided': 'Supplier payment voided',
  'purchase.returned': 'Purchase returned',
  'sale.return_requested': 'Return requested',
  'sale.return_completed': 'Return completed',
  'sale.return_rejected': 'Return rejected',
  'sale.voided': 'Sale voided',
  'sale.exchanged': 'Sale exchanged',
  'stock_transfer.created': 'Transfer created',
  'stock_transfer.dispatched': 'Transfer dispatched',
  'stock_transfer.received': 'Transfer received',
  'stock_transfer.cancelled': 'Transfer cancelled',
  'stock_count.created': 'Stock count created',
  'stock_count.counts_saved': 'Stock count saved',
  'stock_count.posted': 'Stock count posted',
  'stock_count.cancelled': 'Stock count cancelled',
  'report.day_closed': 'Day closed',
};

const categoryLabels: Record<string, string> = {
  auth: 'Authentication',
  organization: 'Organization',
  membership: 'Team',
  branch: 'Branches',
  category: 'Categories',
  product: 'Catalog',
  inventory: 'Inventory',
  customer: 'Customers',
  tax_settings: 'Settings',
  sale: 'Sales',
  supplier: 'Suppliers',
  purchase: 'Purchasing',
  purchase_order: 'Purchase orders',
  supplier_invoice: 'Supplier invoices',
  stock_transfer: 'Transfers',
  stock_count: 'Stock counts',
  report: 'Reports',
};

export interface AuditActionOption {
  value: string;
  label: string;
  category: string;
}

export const auditActionOptions: AuditActionOption[] = Object.entries(auditActionLabels).map(
  ([value, label]) => {
    const category = value.split('.')[0] ?? value;
    return { value, label, category: categoryLabels[category] ?? category };
  },
);

export function auditActionLabel(action: string): string {
  const known = auditActionLabels[action];

  if (known) {
    return known;
  }

  return action
    .split('.')
    .join(' ')
    .split('_')
    .join(' ')
    .replace(/^\w/, (character) => character.toUpperCase());
}

export function auditActionCategoryLabel(action: string): string {
  const category = action.split('.')[0] ?? action;
  return categoryLabels[category] ?? category;
}

export function auditOutcomeBadgeVariant(outcome: AuditOutcome): 'success' | 'destructive' {
  return outcome === 'SUCCESS' ? 'success' : 'destructive';
}

export function formatAuditMetadata(metadata: unknown): string {
  if (metadata === null || metadata === undefined) {
    return 'No structured metadata was recorded.';
  }

  if (typeof metadata === 'string') {
    return metadata;
  }

  try {
    return JSON.stringify(metadata, null, 2);
  } catch {
    return 'Unable to format this metadata value.';
  }
}
