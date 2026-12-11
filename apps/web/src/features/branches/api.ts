import type { Branch, CreateBranchRequest, UpdateBranchRequest } from '@retailflow/contracts';
import { branchEnvelopeSchema } from '@retailflow/contracts';
import { apiRequest } from '@/lib/api-client';

export async function createBranch(
  organizationId: string,
  input: CreateBranchRequest,
): Promise<Branch> {
  const envelope = await apiRequest(`/orgs/${organizationId}/branches`, {
    schema: branchEnvelopeSchema,
    method: 'POST',
    body: input,
  });

  return envelope.data;
}

export async function updateBranch(
  organizationId: string,
  branchId: string,
  input: UpdateBranchRequest,
): Promise<Branch> {
  const envelope = await apiRequest(`/orgs/${organizationId}/branches/${branchId}`, {
    schema: branchEnvelopeSchema,
    method: 'PATCH',
    body: input,
  });

  return envelope.data;
}
