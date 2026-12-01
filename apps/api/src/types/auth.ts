import type { RoleKey, UserStatus } from '@retailflow/contracts';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  status: UserStatus;
  createdAt: Date;
}

export interface AuthContext {
  user: AuthUser;
  sessionId: string;
}

export interface TenantContext {
  organizationId: string;
  membershipId: string;
  roleId: string;
  roleKey: RoleKey;
  permissions: ReadonlySet<string>;
}
