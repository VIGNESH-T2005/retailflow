import type { Membership, RoleKey } from '@retailflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  assignableRoles,
  canManageMember,
  filterMembers,
  membershipInitials,
  roleBadgeVariant,
  roleLabels,
  roleWithArticle,
} from './helpers';

function membership(
  displayName: string,
  email: string,
  roleKey: RoleKey,
  userId = `user-${displayName.toLowerCase().replace(/\s+/g, '-')}`,
): Membership {
  return {
    id: `membership-${userId}`,
    user: {
      id: userId,
      email,
      displayName,
      status: 'ACTIVE',
    },
    roleKey,
    status: 'ACTIVE',
    createdAt: '2026-12-11T08:00:00.000Z',
  };
}

const owner = membership('Olivia Owner', 'owner@example.test', 'owner', 'user-owner');
const admin = membership('Aarav Admin', 'admin@example.test', 'admin', 'user-admin');
const manager = membership('Mia Manager', 'manager@example.test', 'manager', 'user-manager');
const cashier = membership('Charlie Cashier', 'cashier@example.test', 'cashier', 'user-cashier');

describe('team helpers', () => {
  it('labels roles and chooses badge variants', () => {
    expect(roleLabels).toEqual({
      owner: 'Owner',
      admin: 'Administrator',
      manager: 'Manager',
      cashier: 'Cashier',
    });
    expect(roleBadgeVariant('owner')).toBe('default');
    expect(roleBadgeVariant('admin')).toBe('secondary');
    expect(roleBadgeVariant('manager')).toBe('outline');
    expect(roleBadgeVariant('cashier')).toBe('muted');
  });

  it('uses the correct article for role notices', () => {
    expect(roleWithArticle('owner')).toBe('an Owner');
    expect(roleWithArticle('admin')).toBe('an Administrator');
    expect(roleWithArticle('manager')).toBe('a Manager');
    expect(roleWithArticle('cashier')).toBe('a Cashier');
  });

  it('limits assignable roles to the actor role', () => {
    expect(assignableRoles('owner')).toEqual(['admin', 'manager', 'cashier']);
    expect(assignableRoles('admin')).toEqual(['manager', 'cashier']);
    expect(assignableRoles('manager')).toEqual([]);
    expect(assignableRoles('cashier')).toEqual([]);
  });

  it('protects owners, the actor, and administrators from unauthorized changes', () => {
    expect(canManageMember({ actorUserId: 'user-owner', actorRole: 'owner', member: owner })).toBe(
      false,
    );
    expect(canManageMember({ actorUserId: 'user-owner', actorRole: 'owner', member: admin })).toBe(
      true,
    );
    expect(canManageMember({ actorUserId: 'user-admin', actorRole: 'admin', member: admin })).toBe(
      false,
    );
    expect(
      canManageMember({ actorUserId: 'user-admin', actorRole: 'admin', member: manager }),
    ).toBe(true);
    expect(
      canManageMember({ actorUserId: 'user-admin', actorRole: 'admin', member: cashier }),
    ).toBe(true);
    expect(
      canManageMember({ actorUserId: 'user-manager', actorRole: 'manager', member: cashier }),
    ).toBe(true);
  });

  it('filters members by search text and role', () => {
    const members = [owner, admin, manager, cashier];

    expect(filterMembers(members, 'mia', 'all')).toEqual([manager]);
    expect(filterMembers(members, 'EXAMPLE.TEST', 'all')).toHaveLength(4);
    expect(filterMembers(members, '', 'admin')).toEqual([admin]);
    expect(filterMembers(members, 'nobody', 'all')).toEqual([]);
  });

  it('builds two-letter initials and tolerates short names', () => {
    expect(membershipInitials('Olivia Owner')).toBe('OO');
    expect(membershipInitials('Vignesh')).toBe('V');
    expect(membershipInitials('  ')).toBe('');
  });
});
