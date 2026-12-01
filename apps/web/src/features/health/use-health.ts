import { useQuery } from '@tanstack/react-query';
import { fetchHealth } from './api';

export const healthQueryKey = ['health', 'ready'] as const;

export function useHealth() {
  return useQuery({
    queryKey: healthQueryKey,
    queryFn: ({ signal }) => fetchHealth(signal),
    retry: 1,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}
