import { z } from 'zod';
import { AppError } from '../lib/app-error.js';
import { prisma } from '../lib/prisma.js';
import { isRoleKey } from '../modules/rbac/rbac.js';
import type { RequestHandler } from 'express';

const organizationIdSchema = z.uuid();

export const resolveTenant: RequestHandler = async (request, _response, next) => {
  try {
    if (!request.auth) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    const parsedOrganizationId = organizationIdSchema.safeParse(request.params.orgId);
    if (!parsedOrganizationId.success) {
      throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
    }

    const membership = await prisma.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: parsedOrganizationId.data,
          userId: request.auth.user.id,
        },
      },
      select: {
        id: true,
        roleId: true,
        status: true,
        role: {
          select: {
            key: true,
            permissions: {
              select: { permission: { select: { key: true } } },
            },
          },
        },
      },
    });

    if (!membership || membership.status !== 'ACTIVE' || !isRoleKey(membership.role.key)) {
      throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
    }

    request.tenant = {
      organizationId: parsedOrganizationId.data,
      membershipId: membership.id,
      roleId: membership.roleId,
      roleKey: membership.role.key,
      permissions: new Set(membership.role.permissions.map((grant) => grant.permission.key)),
    };

    next();
  } catch (error) {
    next(error);
  }
};
