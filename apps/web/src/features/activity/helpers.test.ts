import { describe, expect, it } from 'vitest';
import {
  auditActionCategoryLabel,
  auditActionLabel,
  auditActionLabels,
  auditActionOptions,
  auditOutcomeBadgeVariant,
  formatAuditMetadata,
} from './helpers';

describe('activity helpers', () => {
  it('labels known audit actions and humanizes unknown ones', () => {
    expect(auditActionLabel('membership.added')).toBe('Team member added');
    expect(auditActionLabel('branch.updated')).toBe('Branch updated');
    expect(auditActionLabel('branch.deactivated')).toBe('Branch deactivated');
    expect(auditActionLabel('stock_count.posted')).toBe('Stock count posted');
    expect(auditActionLabel('custom.event_name')).toBe('Custom event name');
  });

  it('categorizes actions and exposes grouped options', () => {
    expect(auditActionCategoryLabel('stock_count.posted')).toBe('Stock counts');
    expect(auditActionCategoryLabel('branch.reactivated')).toBe('Branches');
    expect(auditActionCategoryLabel('unknown.action')).toBe('unknown');
    expect(auditActionOptions).toContainEqual({
      value: 'membership.added',
      label: 'Team member added',
      category: 'Team',
    });
    expect(auditActionOptions).toHaveLength(Object.keys(auditActionLabels).length);
  });

  it('maps outcomes to badge variants', () => {
    expect(auditOutcomeBadgeVariant('SUCCESS')).toBe('success');
    expect(auditOutcomeBadgeVariant('FAILURE')).toBe('destructive');
  });

  it('formats metadata for the detail dialog', () => {
    expect(formatAuditMetadata(null)).toBe('No structured metadata was recorded.');
    expect(formatAuditMetadata({ roleKey: 'manager' })).toBe('{\n  "roleKey": "manager"\n}');
    expect(formatAuditMetadata('plain text')).toBe('plain text');
  });
});
