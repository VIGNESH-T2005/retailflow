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
      branch.code.toLowerCase().includes(normalized) ||
      (branch.address?.toLowerCase().includes(normalized) ?? false) ||
      (branch.phone?.toLowerCase().includes(normalized) ?? false) ||
      (branch.email?.toLowerCase().includes(normalized) ?? false)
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
  phone?: string | undefined;
  email?: string | undefined;
  opensAt?: string | undefined;
  closesAt?: string | undefined;
}

export interface BranchProfileFormValues {
  address: string;
  phone: string;
  email: string;
  opensAt: string;
  closesAt: string;
}

export function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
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

export function validateBranchProfile(input: BranchProfileFormValues): BranchFormErrors {
  const errors: BranchFormErrors = {};
  const phone = input.phone.trim();
  const email = input.email.trim();
  const opensAt = input.opensAt.trim();
  const closesAt = input.closesAt.trim();
  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

  if (
    phone.length > 0 &&
    (phone.length < 6 || phone.length > 32 || !/^[0-9+()\-\s]+$/.test(phone))
  ) {
    errors.phone = 'Use 6 to 32 digits, spaces, and + ( ) - only.';
  }

  if (email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (opensAt.length > 0 && !timePattern.test(opensAt)) {
    errors.opensAt = 'Use 24-hour time such as 09:00.';
  }

  if (closesAt.length > 0 && !timePattern.test(closesAt)) {
    errors.closesAt = 'Use 24-hour time such as 21:00.';
  }

  if (opensAt.length > 0 !== closesAt.length > 0) {
    errors.closesAt = 'Provide both opening and closing times, or neither.';
  } else if (opensAt.length > 0 && opensAt === closesAt) {
    errors.closesAt = 'Opening and closing times must be different.';
  }

  return errors;
}

export function formatOperatingHours(
  opensAt: string | null,
  closesAt: string | null,
): string | null {
  if (!opensAt || !closesAt) {
    return null;
  }

  return `${opensAt} – ${closesAt}`;
}
