import type { RoleKey } from '@retailflow/contracts';
import { AppError } from '../../lib/app-error.js';
import type { TenantContext } from '../../types/auth.js';

export const PERMISSION_CATALOG = [
  { key: 'organization:read', description: 'View organization details' },
  { key: 'organization:manage', description: 'Manage organization settings' },
  { key: 'member:read', description: 'View organization members' },
  { key: 'member:manage', description: 'Add, update, and remove organization members' },
  { key: 'branch:read', description: 'View branches' },
  { key: 'branch:manage', description: 'Manage branches' },
  { key: 'role:read', description: 'View roles and permissions' },
  { key: 'audit:read', description: 'View the audit log' },
  { key: 'report:read', description: 'View reports' },
  { key: 'gst:read', description: 'View GST return summaries and filing history' },
  { key: 'gst:file', description: 'File monthly GST returns' },
  { key: 'product:read', description: 'View products' },
  { key: 'product:manage', description: 'Manage products' },
  { key: 'customer:read', description: 'View and search customers' },
  { key: 'customer:manage', description: 'Create and update customers' },
  { key: 'supplier:read', description: 'View suppliers' },
  { key: 'supplier:manage', description: 'Create and update suppliers' },
  {
    key: 'purchase:read',
    description: 'View purchase orders, receipts, invoices, returns, and payables',
  },
  { key: 'purchase:manage', description: 'Create, order, receive, and invoice purchases' },
  { key: 'purchase:return', description: 'Return received stock to suppliers' },
  { key: 'supplier:pay', description: 'Record and void supplier payments' },
  { key: 'expense:read', description: 'View operating expenses and categories' },
  { key: 'expense:manage', description: 'Record and void expenses and manage categories' },
  { key: 'inventory:adjust', description: 'Adjust stock levels' },
  { key: 'sale:create', description: 'Create sales' },
  { key: 'sale:refund', description: 'Refund sales' },
  { key: 'sale:void', description: 'Void sales' },
  { key: 'discount:override', description: 'Override discount limits' },
] as const;

export type PermissionKey = (typeof PERMISSION_CATALOG)[number]['key'];

export const ALL_PERMISSIONS: readonly PermissionKey[] = PERMISSION_CATALOG.map(
  (permission) => permission.key,
);

export const SYSTEM_ROLE_KEYS = ['owner', 'admin', 'manager', 'cashier'] as const;

interface SystemRoleDefinition {
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
}

export const SYSTEM_ROLE_DEFINITIONS: Record<RoleKey, SystemRoleDefinition> = {
  owner: {
    name: 'Owner',
    description: 'Full control of the organization, including settings and membership.',
    permissions: ALL_PERMISSIONS,
  },
  admin: {
    name: 'Administrator',
    description: 'Manages people, branches, catalog, and day-to-day operations.',
    permissions: [
      'organization:read',
      'member:read',
      'member:manage',
      'branch:read',
      'branch:manage',
      'role:read',
      'audit:read',
      'report:read',
      'gst:read',
      'gst:file',
      'product:read',
      'product:manage',
      'customer:read',
      'customer:manage',
      'supplier:read',
      'supplier:manage',
      'purchase:read',
      'purchase:manage',
      'purchase:return',
      'supplier:pay',
      'expense:read',
      'expense:manage',
      'inventory:adjust',
      'sale:create',
      'sale:refund',
      'sale:void',
      'discount:override',
    ],
  },
  manager: {
    name: 'Manager',
    description: 'Runs store operations and can view the team without managing it.',
    permissions: [
      'organization:read',
      'member:read',
      'branch:read',
      'report:read',
      'gst:read',
      'gst:file',
      'product:read',
      'product:manage',
      'customer:read',
      'customer:manage',
      'supplier:read',
      'supplier:manage',
      'purchase:read',
      'purchase:manage',
      'purchase:return',
      'supplier:pay',
      'expense:read',
      'expense:manage',
      'inventory:adjust',
      'sale:create',
      'sale:refund',
      'sale:void',
      'discount:override',
    ],
  },
  cashier: {
    name: 'Cashier',
    description: 'Creates sales and views the catalog and branches.',
    permissions: [
      'organization:read',
      'branch:read',
      'product:read',
      'customer:read',
      'customer:manage',
      'sale:create',
    ],
  },
};

export function isRoleKey(value: string): value is RoleKey {
  return Object.hasOwn(SYSTEM_ROLE_DEFINITIONS, value);
}

export function hasPermission(
  permissions: ReadonlySet<string>,
  permission: PermissionKey,
): boolean {
  return permissions.has(permission);
}

export function assertTenantPermission(tenant: TenantContext, permission: PermissionKey): void {
  if (!hasPermission(tenant.permissions, permission)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
  }
}
