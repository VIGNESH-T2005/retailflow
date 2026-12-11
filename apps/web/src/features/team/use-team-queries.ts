import type { AddMemberRequest, UpdateMemberRoleRequest } from '@retailflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addMember, fetchMembers, fetchRoles, removeMember, updateMemberRole } from './api';

export function useTeamMembers(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['team', 'members', organizationId],
    queryFn: ({ signal }) => fetchMembers(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 30_000,
  });
}

export function useTeamRoles(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['team', 'roles', organizationId],
    queryFn: ({ signal }) => fetchRoles(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 5 * 60 * 1000,
  });
}

function useInvalidateTeam(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: ['team', 'members', organizationId] });
    void queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
  };
}

export function useAddMember(organizationId: string | undefined) {
  const invalidate = useInvalidateTeam(organizationId);

  return useMutation({
    mutationFn: (input: AddMemberRequest) => addMember(organizationId ?? '', input),
    onSuccess: invalidate,
  });
}

export function useUpdateMemberRole(organizationId: string | undefined) {
  const invalidate = useInvalidateTeam(organizationId);

  return useMutation({
    mutationFn: ({
      membershipId,
      input,
    }: {
      membershipId: string;
      input: UpdateMemberRoleRequest;
    }) => updateMemberRole(organizationId ?? '', membershipId, input),
    onSuccess: invalidate,
  });
}

export function useRemoveMember(organizationId: string | undefined) {
  const invalidate = useInvalidateTeam(organizationId);

  return useMutation({
    mutationFn: (membershipId: string) => removeMember(organizationId ?? '', membershipId),
    onSuccess: invalidate,
  });
}
