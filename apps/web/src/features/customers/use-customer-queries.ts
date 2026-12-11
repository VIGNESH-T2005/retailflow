import type { CreateCustomerRequest, UpdateCustomerRequest } from '@retailflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createCustomer, fetchCustomerCredit, fetchCustomerDirectory, updateCustomer } from './api';

export function useCustomerDirectory(organizationId: string | undefined, query: string) {
  return useQuery({
    queryKey: ['customers', 'directory', organizationId, query],
    queryFn: ({ signal }) => fetchCustomerDirectory(organizationId ?? '', query, signal),
    enabled: Boolean(organizationId),
    staleTime: 15_000,
  });
}

export function useCustomerCredit(organizationId: string | undefined, customerId: string | null) {
  return useQuery({
    queryKey: ['customers', 'credit', organizationId, customerId],
    queryFn: ({ signal }) => fetchCustomerCredit(organizationId ?? '', customerId ?? '', signal),
    enabled: Boolean(organizationId && customerId),
    staleTime: 10_000,
  });
}

export function useCreateCustomer(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateCustomerRequest) => createCustomer(organizationId ?? '', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['pos', 'customers'] });
    },
  });
}

export function useUpdateCustomer(organizationId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: { customerId: string; input: UpdateCustomerRequest }) =>
      updateCustomer(organizationId ?? '', variables.customerId, variables.input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['pos', 'customers'] });
    },
  });
}
