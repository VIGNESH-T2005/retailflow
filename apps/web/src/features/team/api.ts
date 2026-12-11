import type {
  AddMemberRequest,
  Membership,
  Role,
  UpdateMemberRoleRequest,
} from '@retailflow/contracts';
import {
  membershipEnvelopeSchema,
  membersEnvelopeSchema,
  rolesEnvelopeSchema,
} from '@retailflow/contracts';
import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

const noContentSchema = z.null();

export async function fetchMembers(
  organizationId: string,
  signal?: AbortSignal,
): Promise<Membership[]> {
  const envelope = await apiRequest(`/orgs/${organizationId}/members`, {
    schema: membersEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function fetchRoles(organizationId: string, signal?: AbortSignal): Promise<Role[]> {
  const envelope = await apiRequest(`/orgs/${organizationId}/roles`, {
    schema: rolesEnvelopeSchema,
    ...(signal ? { signal } : {}),
  });

  return envelope.data;
}

export async function addMember(
  organizationId: string,
  input: AddMemberRequest,
): Promise<Membership> {
  const envelope = await apiRequest(`/orgs/${organizationId}/members`, {
    schema: membershipEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function updateMemberRole(
  organizationId: string,
  membershipId: string,
  input: UpdateMemberRoleRequest,
): Promise<Membership> {
  const envelope = await apiRequest(`/orgs/${organizationId}/members/${membershipId}`, {
    schema: membershipEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}

export async function removeMember(organizationId: string, membershipId: string): Promise<void> {
  await apiRequest(`/orgs/${organizationId}/members/${membershipId}`, {
    schema: noContentSchema,
    method: 'DELETE',
  });
}
