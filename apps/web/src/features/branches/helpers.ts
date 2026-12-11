import type { Branch } from '@retailflow/contracts';

export type BranchStatusFilter = 'all' | 'active' | 'inactive';

export function normalizeBranchCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);
}

export function filterBranches(
  branches: Branch[],
  query: string,
  status: BranchStatusFilter,
): Branch[] {
  const normalized = query.trim().toLowerCase();

  return branches.filter((branch) => {
    if (status === 'active' && !branch.isActive) {
      return false;
    }

    if (status === 'inactive' && branch.isActive) {
      return false;
    }

    if (!normalized) {
      return true;
    }

    return (
      branch.name.toLowerCase().includes(normalized) ||
      branch.code.toLowerCase().includes(normalized)
    );
  });
}

export function branchStatusLabel(isActive: boolean): string {
  return isActive ? 'Active' : 'Inactive';
}

export function branchStatusBadgeVariant(isActive: boolean): 'success' | 'muted' {
  return isActive ? 'success' : 'muted';
}

export interface BranchFormErrors {
  name?: string | undefined;
  code?: string | undefined;
}

export function validateBranchForm(input: { name: string; code: string }): BranchFormErrors {
  const errors: BranchFormErrors = {};

  if (input.name.trim().length < 2) {
    errors.name = 'Enter a branch name with at least 2 characters.';
  }

  if (!/^[A-Z0-9]{2,16}$/.test(input.code)) {
    errors.code = 'Use 2 to 16 uppercase letters or numbers.';
  }

  return errors;
}
