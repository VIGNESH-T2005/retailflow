import type { AssignableRoleKey, Membership, RoleKey } from '@retailflow/contracts';

export const roleOrder: readonly RoleKey[] = ['owner', 'admin', 'manager', 'cashier'];

export const roleLabels: Record<RoleKey, string> = {
  owner: 'Owner',
  admin: 'Administrator',
  manager: 'Manager',
  cashier: 'Cashier',
};

export const roleDescriptions: Record<RoleKey, string> = {
  owner: 'Full control of the organization, including settings and membership.',
  admin: 'Manages people, branches, catalog, and day-to-day operations.',
  manager: 'Runs store operations and can view the team without managing it.',
  cashier: 'Creates sales and views the catalog and branches.',
};

export type RoleBadgeVariant = 'default' | 'secondary' | 'outline' | 'muted';

export function roleBadgeVariant(role: RoleKey): RoleBadgeVariant {
  switch (role) {
    case 'owner':
      return 'default';
    case 'admin':
      return 'secondary';
    case 'manager':
      return 'outline';
    case 'cashier':
      return 'muted';
  }
}

export function roleWithArticle(roleKey: RoleKey): string {
  const article = roleKey === 'admin' || roleKey === 'owner' ? 'an' : 'a';
  return `${article} ${roleLabels[roleKey]}`;
}

export function assignableRoles(actorRole: RoleKey): AssignableRoleKey[] {
  if (actorRole === 'owner') {
    return ['admin', 'manager', 'cashier'];
  }

  if (actorRole === 'admin') {
    return ['manager', 'cashier'];
  }

  return [];
}

export function canManageMember(input: {
  actorUserId: string;
  actorRole: RoleKey;
  member: Membership;
}): boolean {
  if (input.member.user.id === input.actorUserId) {
    return false;
  }

  if (input.member.roleKey === 'owner') {
    return false;
  }

  if (input.member.roleKey === 'admin' && input.actorRole !== 'owner') {
    return false;
  }

  return true;
}

export function filterMembers(
  members: Membership[],
  query: string,
  role: RoleKey | 'all',
): Membership[] {
  const normalized = query.trim().toLowerCase();

  return members.filter((member) => {
    if (role !== 'all' && member.roleKey !== role) {
      return false;
    }

    if (!normalized) {
      return true;
    }

    return (
      member.user.displayName.toLowerCase().includes(normalized) ||
      member.user.email.toLowerCase().includes(normalized)
    );
  });
}

export function membershipInitials(displayName: string): string {
  return displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
