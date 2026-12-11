import { auditLogSchema, type AuditLogEntry } from '@retailflow/contracts';
import type { AuditLogRow } from './audit-log.repository.js';

export function toAuditLogEntry(row: AuditLogRow): AuditLogEntry {
  return auditLogSchema.parse({
    id: row.id,
    action: row.action,
    outcome: row.outcome,
    actor: row.actor
      ? {
          id: row.actor.id,
          displayName: row.actor.displayName,
          email: row.actor.email,
        }
      : null,
    targetType: row.targetType,
    targetId: row.targetId,
    requestId: row.requestId,
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
    metadata: row.metadata ?? null,
    createdAt: row.createdAt.toISOString(),
  });
}
