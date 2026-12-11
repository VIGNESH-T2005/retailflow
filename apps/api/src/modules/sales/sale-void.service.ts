import {
  type CreateSaleVoidRequest,
  type SaleVoid,
  formatMoney,
  formatQuantity,
  saleVoidSchema,
} from '@retailflow/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { recordCreditMutations } from '../customers/customer-credit.service.js';
import { createStockMovement } from '../inventory/inventory.repository.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import { findBlockingReturnForSale, lockSaleRow } from './sale-return.repository.js';
import { planRefunds } from './sale-return.service.js';
import {
  allocateVoidNumber,
  createSaleVoid,
  createVoidRefunds,
  findSaleVoidById,
  findSaleVoidByIdempotencyKey,
  findSaleVoidBySaleId,
  type SaleVoidRow,
  type SaleVoidWithIdempotencyRow,
} from './sale-void.repository.js';
import { findSaleById, updateInvoiceStatus, updateSaleStatus } from './sale.repository.js';

export interface SaleVoidResult {
  saleVoid: SaleVoid;
  replay: boolean;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonicalize(entry)]),
    );
  }

  return value;
}

function hashRequest(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');
}

function sequenceNumber(prefix: string, sequence: number): string {
  return `${prefix}-${String(sequence).padStart(6, '0')}`;
}

function optionalText(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function businessDate(date: Date, timeZone: string): string {
  let parts: Intl.DateTimeFormatPart[];

  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
  }

  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

function toSaleVoid(row: SaleVoidRow): SaleVoid {
  return saleVoidSchema.parse({
    id: row.id,
    voidNumber: row.voidNumber,
    saleId: row.saleId,
    invoiceNumber: row.sale.invoice?.invoiceNumber ?? null,
    branch: row.branch,
    customer: row.sale.customer
      ? {
          id: row.sale.customer.id,
          name: row.sale.customer.name,
          phone: row.sale.customer.phone,
          gstin: row.sale.customer.gstin,
        }
      : null,
    currency: row.currency,
    subtotal: formatMoney(row.subtotal),
    discountTotal: formatMoney(row.discountTotal),
    taxTotal: formatMoney(row.taxTotal),
    total: formatMoney(row.total),
    reason: row.reason,
    notes: row.notes,
    refunds: row.refunds.map((refund) => ({
      id: refund.id,
      method: refund.method,
      amount: formatMoney(refund.amount),
      reference: refund.reference,
      createdAt: refund.createdAt.toISOString(),
    })),
    voidedBy: row.voidedBy,
    completedAt: row.completedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  });
}

function replayVoid(existing: SaleVoidWithIdempotencyRow, requestHash: string): SaleVoidResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different void request.',
    );
  }

  return { saleVoid: toSaleVoid(existing), replay: true };
}

export async function getSaleVoid(tenant: TenantContext, saleId: string): Promise<SaleVoid> {
  const saleVoid = await findSaleVoidBySaleId(prisma, tenant.organizationId, saleId);
  if (!saleVoid) {
    throw new AppError(404, 'NOT_FOUND', 'Void not found.');
  }

  return toSaleVoid(saleVoid);
}

export async function voidSale(
  tenant: TenantContext,
  actorUserId: string,
  saleId: string,
  idempotencyKey: string,
  input: CreateSaleVoidRequest,
  metadata: RequestMetadata,
): Promise<SaleVoidResult> {
  const requestHash = hashRequest({ saleId, ...input });
  const existing = await findSaleVoidByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );
  if (existing) {
    return replayVoid(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:sale-void:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findSaleVoidByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayVoid(duplicate, requestHash);
        }

        const lockedSale = await lockSaleRow(transaction, tenant.organizationId, saleId);
        if (!lockedSale) {
          throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
        }
        if (lockedSale.status !== 'COMPLETED') {
          throw new AppError(409, 'CONFLICT', 'Only a completed sale can be voided.');
        }

        const alreadyVoided = await findSaleVoidBySaleId(
          transaction,
          tenant.organizationId,
          saleId,
        );
        if (alreadyVoided) {
          throw new AppError(409, 'CONFLICT', 'This sale has already been voided.');
        }

        const blockingReturn = await findBlockingReturnForSale(
          transaction,
          tenant.organizationId,
          saleId,
        );
        if (blockingReturn) {
          const state =
            blockingReturn.status === 'PENDING_APPROVAL'
              ? 'is awaiting approval'
              : 'has already been processed';
          throw new AppError(
            409,
            'CONFLICT',
            `Return ${blockingReturn.returnNumber} ${state} for this sale. Resolve it before voiding.`,
          );
        }

        const organization = await findOrganizationById(transaction, tenant.organizationId);
        if (!organization) {
          throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
        }

        const sale = await findSaleById(transaction, tenant.organizationId, saleId);
        if (!sale) {
          throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
        }
        if (!sale.invoice) {
          throw new AppError(409, 'CONFLICT', 'This sale does not have an issued invoice.');
        }

        if (
          businessDate(sale.completedAt, organization.timezone) !==
          businessDate(new Date(), organization.timezone)
        ) {
          throw new AppError(
            409,
            'CONFLICT',
            'Only sales completed today can be voided. Use a return instead.',
          );
        }

        const refundPlan = await planRefunds(
          transaction,
          tenant.organizationId,
          saleId,
          formatMoney(sale.total),
        );
        const sequence = await allocateVoidNumber(transaction, tenant.organizationId);
        const voidNumber = sequenceNumber('VOID', sequence);
        const saleVoidId = randomUUID();
        const completedAt = new Date();

        await createSaleVoid(transaction, {
          id: saleVoidId,
          organizationId: tenant.organizationId,
          saleId,
          branchId: sale.branch.id,
          voidNumber,
          sequence,
          currency: sale.currency,
          subtotal: formatMoney(sale.subtotal),
          discountTotal: formatMoney(sale.discountTotal),
          taxTotal: formatMoney(sale.taxTotal),
          total: formatMoney(sale.total),
          reason: input.reason,
          notes: optionalText(input.notes),
          idempotencyKey,
          requestHash,
          voidedByUserId: actorUserId,
          completedAt,
        });

        if (refundPlan.length > 0) {
          const refundRows = refundPlan.map((refund) => ({
            id: randomUUID(),
            organizationId: tenant.organizationId,
            saleVoidId,
            saleId,
            originalPaymentId: refund.originalPaymentId,
            method: refund.method,
            amount: refund.amount,
            reference: refund.reference,
            createdByUserId: actorUserId,
          }));
          await createVoidRefunds(transaction, refundRows);

          const storeCreditRefunds = refundRows.filter(
            (refund) => refund.method === 'STORE_CREDIT',
          );
          if (storeCreditRefunds.length > 0) {
            if (!sale.customer) {
              throw new AppError(
                409,
                'CONFLICT',
                'Store credit can only be restored for a sale with a customer.',
              );
            }

            await recordCreditMutations(transaction, {
              organizationId: tenant.organizationId,
              customerId: sale.customer.id,
              branchId: sale.branch.id,
              createdByUserId: actorUserId,
              mutations: storeCreditRefunds.map((refund) => ({
                type: 'RESTORE',
                amount: refund.amount,
                saleId,
                paymentId: refund.originalPaymentId,
                refundId: refund.id,
                note: `Sale void ${voidNumber}`,
              })),
            });
          }
        }

        for (const item of sale.items) {
          await createStockMovement(transaction, {
            organizationId: tenant.organizationId,
            branchId: sale.branch.id,
            productId: item.productId,
            type: 'RETURN',
            reason: 'CUSTOMER_RETURN',
            quantityDelta: formatQuantity(item.quantity.toString()),
            note: `Sale void ${voidNumber}`,
            createdByUserId: actorUserId,
            saleVoidId,
          });
        }

        await updateSaleStatus(transaction, tenant.organizationId, saleId, 'VOIDED');
        await updateInvoiceStatus(transaction, tenant.organizationId, saleId, 'VOIDED');

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.SALE_VOIDED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'sale_void',
          targetId: saleVoidId,
          metadata: {
            voidNumber,
            saleId,
            invoiceNumber: sale.invoice.invoiceNumber,
            reason: input.reason,
            total: formatMoney(sale.total),
            itemCount: sale.items.length,
            refundMethods: refundPlan.map((refund) => refund.method),
          },
          ...auditFields(metadata),
        });

        const created = await findSaleVoidById(transaction, tenant.organizationId, saleVoidId);
        if (!created) {
          throw new Error('Created sale void could not be loaded.');
        }

        return { saleVoid: toSaleVoid(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findSaleVoidByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayVoid(replay, requestHash);
      }
    }

    throw error;
  }
}
