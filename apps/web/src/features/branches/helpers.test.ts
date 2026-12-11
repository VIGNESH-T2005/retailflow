import type { Branch } from '@retailflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  branchStatusBadgeVariant,
  branchStatusLabel,
  emptyToNull,
  filterBranches,
  formatOperatingHours,
  normalizeBranchCode,
  validateBranchForm,
  validateBranchProfile,
} from './helpers';

function branch(name: string, code: string, isActive = true): Branch {
  return {
    id: `branch-${code.toLowerCase()}`,
    name,
    code,
    address: null,
    phone: null,
    email: null,
    opensAt: null,
    closesAt: null,
    isActive,
    createdAt: '2026-12-01T08:00:00.000Z',
  };
}

const main = branch('T. Nagar Flagship', 'MAIN');
const north = {
  ...branch('Adyar', 'NORTH'),
  address: '45 Sardar Patel Road, Adyar',
  phone: '+91 44 4000 2000',
  email: 'adyar@example.test',
  opensAt: '09:00',
  closesAt: '21:00',
};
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
    expect(filterBranches(branches, '4000 2000', 'all')).toEqual([north]);
    expect(filterBranches(branches, 'sardar', 'all')).toEqual([north]);
    expect(filterBranches(branches, 'adyar@example', 'all')).toEqual([north]);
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

  it('validates optional contact details and operating hours', () => {
    expect(
      validateBranchProfile({
        address: '',
        phone: '+91 44 4000 2000',
        email: 'adyar@example.test',
        opensAt: '09:00',
        closesAt: '21:00',
      }),
    ).toEqual({});
    expect(
      validateBranchProfile({
        address: '',
        phone: '',
        email: '',
        opensAt: '',
        closesAt: '',
      }),
    ).toEqual({});
    expect(
      validateBranchProfile({
        address: '',
        phone: 'call the store',
        email: 'not-an-email',
        opensAt: '9:00',
        closesAt: '21:00',
      }),
    ).toMatchObject({
      phone: 'Use 6 to 32 digits, spaces, and + ( ) - only.',
      email: 'Enter a valid email address.',
      opensAt: 'Use 24-hour time such as 09:00.',
    });
    expect(
      validateBranchProfile({
        address: '',
        phone: '',
        email: '',
        opensAt: '09:00',
        closesAt: '',
      }),
    ).toHaveProperty('closesAt');
    expect(
      validateBranchProfile({
        address: '',
        phone: '',
        email: '',
        opensAt: '09:00',
        closesAt: '09:00',
      }),
    ).toHaveProperty('closesAt');
  });

  it('formats operating hours and clears blank values', () => {
    expect(formatOperatingHours('09:00', '21:00')).toBe('09:00 – 21:00');
    expect(formatOperatingHours(null, '21:00')).toBeNull();
    expect(formatOperatingHours('09:00', null)).toBeNull();
    expect(emptyToNull('  Adyar  ')).toBe('Adyar');
    expect(emptyToNull('   ')).toBeNull();
  });
});
