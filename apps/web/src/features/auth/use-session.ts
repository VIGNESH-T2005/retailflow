import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginRequest } from '@retailflow/contracts';
import { ApiRequestError } from '@/lib/api-client';
import { fetchSession, loginRequest, logoutRequest, sessionQueryKey } from './api';

export function useSession() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: ({ signal }) => fetchSession(signal),
    staleTime: 5 * 60 * 1000,
    retry: (failureCount, error) => {
      if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500) {
        return false;
      }

      return failureCount < 1;
    },
  });
}

export function useLoginMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: LoginRequest) => loginRequest(input),
    onSuccess: (session) => {
      queryClient.setQueryData(sessionQueryKey, session);
    },
  });
}

export function useLogoutMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: logoutRequest,
    onSuccess: () => {
      queryClient.setQueryData(sessionQueryKey, null);
      queryClient.removeQueries({ queryKey: ['pos'] });
      queryClient.removeQueries({ queryKey: ['sales'] });
      queryClient.removeQueries({ queryKey: ['suppliers'] });
      queryClient.removeQueries({ queryKey: ['purchases'] });
    },
  });
}
