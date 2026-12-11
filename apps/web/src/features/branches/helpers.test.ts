import type { Branch } from '@retailflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  branchStatusBadgeVariant,
  branchStatusLabel,
  filterBranches,
  normalizeBranchCode,
  validateBranchForm,
} from './helpers';

function branch(name: string, code: string, isActive = true): Branch {
  return {
    id: `branch-${code.toLowerCase()}`,
    name,
    code,
    isActive,
    createdAt: '2026-12-01T08:00:00.000Z',
  };
}

const main = branch('T. Nagar Flagship', 'MAIN');
const north = branch('Adyar', 'NORTH');
const closed = branch('Mylapore', 'SOUTH', false);
const branches = [main, north, closed];

describe('branch helpers', () => {
  it('normalizes codes to uppercase letters and numbers', () => {
    expect(normalizeBranchCode(' north ')).toBe('NORTH');
    expect(normalizeBranchCode('t-nagar')).toBe('TNAGAR');
    expect(normalizeBranchCode('abc123456789012345')).toBe('ABC1234567890123');
  });

  it('filters branches by search text and status', () => {
    expect(filterBranches(branches, 'ady', 'all')).toEqual([north]);
    expect(filterBranches(branches, 'MAIN', 'all')).toEqual([main]);
    expect(filterBranches(branches, '', 'active')).toEqual([main, north]);
    expect(filterBranches(branches, '', 'inactive')).toEqual([closed]);
    expect(filterBranches(branches, 'nobody', 'all')).toEqual([]);
  });

  it('labels branch status and chooses badge variants', () => {
    expect(branchStatusLabel(true)).toBe('Active');
    expect(branchStatusLabel(false)).toBe('Inactive');
    expect(branchStatusBadgeVariant(true)).toBe('success');
    expect(branchStatusBadgeVariant(false)).toBe('muted');
  });

  it('validates branch names and codes', () => {
    expect(validateBranchForm({ name: 'Adyar', code: 'NORTH' })).toEqual({});
    expect(validateBranchForm({ name: ' ', code: 'NORTH' })).toHaveProperty('name');
    expect(validateBranchForm({ name: 'Adyar', code: 'north' })).toHaveProperty('code');
    expect(validateBranchForm({ name: 'Adyar', code: 'N' })).toHaveProperty('code');
    expect(validateBranchForm({ name: 'Adyar', code: 'NORTH-2' })).toHaveProperty('code');
  });
});
