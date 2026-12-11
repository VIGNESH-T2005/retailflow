import type { CreateBranchRequest, UpdateBranchRequest } from '@retailflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createBranch, updateBranch } from './api';

function useInvalidateBranches(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: ['pos', 'branches', organizationId] });
    void queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
  };
}

export function useCreateBranch(organizationId: string | undefined) {
  const invalidate = useInvalidateBranches(organizationId);

  return useMutation({
    mutationFn: (input: CreateBranchRequest) => createBranch(organizationId ?? '', input),
    onSuccess: invalidate,
  });
}

export function useUpdateBranch(organizationId: string | undefined) {
  const invalidate = useInvalidateBranches(organizationId);

  return useMutation({
    mutationFn: ({ branchId, input }: { branchId: string; input: UpdateBranchRequest }) =>
      updateBranch(organizationId ?? '', branchId, input),
    onSuccess: invalidate,
  });
}
