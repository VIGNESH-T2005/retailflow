import { z } from 'zod';
import { paginationMetaSchema } from './pagination.js';

const MAX_PAGE_SIZE = 100;

export const auditOutcomeSchema = z.enum(['SUCCESS', 'FAILURE']);

export const auditLogActorSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  email: z.email(),
});

export const auditLogSchema = z.object({
  id: z.uuid(),
  action: z.string().min(1),
  outcome: auditOutcomeSchema,
  actor: auditLogActorSchema.nullable(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  requestId: z.string().nullable(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  metadata: z.unknown(),
  createdAt: z.iso.datetime(),
});

export const auditLogListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(25),
    q: z.string().trim().max(100).optional(),
    action: z.string().trim().max(64).optional(),
    actorUserId: z.uuid().optional(),
    targetType: z.string().trim().max(64).optional(),
    outcome: auditOutcomeSchema.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'The start date must not be after the end date.',
    path: ['from'],
  });

export const auditLogsEnvelopeSchema = z.object({
  data: z.array(auditLogSchema),
  meta: paginationMetaSchema,
});

export type AuditOutcome = z.infer<typeof auditOutcomeSchema>;
export type AuditLogActor = z.infer<typeof auditLogActorSchema>;
export type AuditLogEntry = z.infer<typeof auditLogSchema>;
export type AuditLogListQuery = z.infer<typeof auditLogListQuerySchema>;
