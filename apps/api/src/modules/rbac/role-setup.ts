import type { RoleKey } from '@retailflow/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PERMISSION_CATALOG, SYSTEM_ROLE_DEFINITIONS, SYSTEM_ROLE_KEYS } from '../rbac/rbac.js';

type DatabaseClient = Prisma.TransactionClient;

export async function ensurePermissionCatalog(database: DatabaseClient): Promise<void> {
  await database.permission.createMany({
    data: PERMISSION_CATALOG.map((permission) => ({
      key: permission.key,
      description: permission.description,
    })),
    skipDuplicates: true,
  });
}

export async function ensureSystemRoles(
  database: DatabaseClient,
  organizationId: string,
): Promise<Map<RoleKey, { id: string; key: RoleKey }>> {
  await ensurePermissionCatalog(database);

  const permissions = await database.permission.findMany({
    select: { id: true, key: true },
  });
  const permissionIds = new Map(permissions.map((permission) => [permission.key, permission.id]));

  const roles = new Map<RoleKey, { id: string; key: RoleKey }>();

  for (const roleKey of SYSTEM_ROLE_KEYS) {
    const definition = SYSTEM_ROLE_DEFINITIONS[roleKey];
    const role = await database.role.upsert({
      where: { organizationId_key: { organizationId, key: roleKey } },
      update: {
        name: definition.name,
        description: definition.description,
        isSystem: true,
      },
      create: {
        organizationId,
        key: roleKey,
        name: definition.name,
        description: definition.description,
        isSystem: true,
      },
      select: { id: true, key: true },
    });

    const grants = definition.permissions.map((permissionKey) => {
      const permissionId = permissionIds.get(permissionKey);
      if (!permissionId) {
        throw new Error(`Missing permission catalog entry "${permissionKey}".`);
      }

      return { roleId: role.id, permissionId };
    });

    await database.rolePermission.deleteMany({ where: { roleId: role.id } });
    await database.rolePermission.createMany({ data: grants });

    roles.set(roleKey, { id: role.id, key: roleKey });
  }

  return roles;
}
