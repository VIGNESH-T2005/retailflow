import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchExpenseCategories, fetchExpenses, type ExpenseFilters } from './api';

export function useExpenses(organizationId: string | undefined, filters: ExpenseFilters) {
  return useQuery({
    queryKey: ['expenses', 'list', organizationId, filters],
    queryFn: ({ signal }) => fetchExpenses(organizationId ?? '', filters, signal),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export function useExpenseCategories(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['expenses', 'categories', organizationId],
    queryFn: ({ signal }) => fetchExpenseCategories(organizationId ?? '', signal),
    enabled: Boolean(organizationId),
    staleTime: 30_000,
  });
}
