import {
  type RecordSupplierPaymentRequest,
  type SupplierPayment,
  type SupplierPaymentListQuery,
  type VoidSupplierPaymentRequest,
} from '@retailflow/contracts';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { todayBusinessDate } from '../../lib/business-time.js';
import { formatMoney, toDecimal } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import { findPurchaseSupplier } from '../purchasing/purchase-order.repository.js';
import {
  hashPurchaseRequest,
  isUniqueConstraintError,
  optionalText,
  parseDateOnly,
} from '../purchasing/purchase.helpers.js';
import { toSupplierPayment } from './payables.mapper.js';
import {
  allocateSupplierPaymentNumber,
  createSupplierPayment,
  createSupplierPaymentAllocations,
  createSupplierPaymentVoid,
  findPaidAmountsForInvoices,
  findSupplierPaymentById,
  findSupplierPaymentByIdempotencyKey,
  findSupplierPaymentVoidByIdempotencyKey,
  findSupplierPaymentVoidByPaymentId,
  listSupplierPayments,
  lockSupplierInvoicesForPayment,
  lockSupplierPaymentRow,
  type SupplierPaymentWithIdempotencyRow,
} from './supplier-payment.repository.js';

export interface SupplierPaymentListResult {
  items: SupplierPayment[];
  meta: ReturnType<typeof toPaginationMeta>;
}

export interface SupplierPaymentResult {
  payment: SupplierPayment;
  replay: boolean;
}

function replayPayment(
  existing: SupplierPaymentWithIdempotencyRow,
  requestHash: string,
): SupplierPaymentResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different supplier payment.',
    );
  }

  return { payment: toSupplierPayment(existing), replay: true };
}

export async function getSupplierPayments(
  tenant: TenantContext,
  query: SupplierPaymentListQuery,
): Promise<SupplierPaymentListResult> {
  const { items, total } = await listSupplierPayments(prisma, tenant.organizationId, query);
  return {
    items: items.map(toSupplierPayment),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getSupplierPayment(
  tenant: TenantContext,
  supplierPaymentId: string,
): Promise<SupplierPayment> {
  const payment = await findSupplierPaymentById(prisma, tenant.organizationId, supplierPaymentId);
  if (!payment) {
    throw new AppError(404, 'NOT_FOUND', 'Supplier payment not found.');
  }

  return toSupplierPayment(payment);
}

/**
 * Records one supplier payment and its invoice allocations in a single
 * transaction. Invoice rows are locked in id order, so concurrent payments
 * cannot allocate beyond the outstanding balance.
 */
export async function recordSupplierPayment(
  tenant: TenantContext,
  actorUserId: string,
  idempotencyKey: string,
  input: RecordSupplierPaymentRequest,
  metadata: RequestMetadata,
): Promise<SupplierPaymentResult> {
  const requestHash = hashPurchaseRequest(input);
  const existing = await findSupplierPaymentByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );

  if (existing) {
    return replayPayment(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:supplier-payment:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findSupplierPaymentByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayPayment(duplicate, requestHash);
        }

        const supplier = await findPurchaseSupplier(
          transaction,
          tenant.organizationId,
          input.supplierId,
        );
        if (!supplier) {
          throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
        }

        const organization = await findOrganizationById(transaction, tenant.organizationId);
        if (!organization) {
          throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
        }

        const today = todayBusinessDate(organization.timezone);
        if (input.paymentDate > today) {
          throw new AppError(422, 'VALIDATION_ERROR', 'The payment date cannot be in the future.', [
            {
              field: 'paymentDate',
              code: 'FUTURE_PAYMENT_DATE',
              message: 'Choose today or an earlier date.',
            },
          ]);
        }

        const invoiceIds = [
          ...new Set(input.allocations.map((allocation) => allocation.supplierInvoiceId)),
        ].sort();
        const invoices = await lockSupplierInvoicesForPayment(
          transaction,
          tenant.organizationId,
          input.supplierId,
          invoiceIds,
        );

        if (invoices.length !== invoiceIds.length) {
          throw new AppError(
            404,
            'NOT_FOUND',
            'One or more supplier invoices were not found for this supplier.',
          );
        }

        const currencies = new Set(invoices.map((invoice) => invoice.currency));
        if (currencies.size !== 1) {
          throw new AppError(
            409,
            'CONFLICT',
            'A supplier payment cannot mix invoices in different currencies.',
          );
        }
        const currency = invoices[0]?.currency;
        if (!currency) {
          throw new Error('Locked supplier invoices did not return a currency.');
        }

        const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
        const paidAmounts = await findPaidAmountsForInvoices(
          transaction,
          tenant.organizationId,
          invoiceIds,
        );

        const allocations = input.allocations.map((allocation, index) => {
          const invoice = invoiceById.get(allocation.supplierInvoiceId);
          if (!invoice) {
            throw new AppError(404, 'NOT_FOUND', 'Supplier invoice not found.');
          }

          const paid = toDecimal(paidAmounts.get(invoice.id) ?? '0');
          const balance = toDecimal(invoice.total).minus(paid);
          const amount = toDecimal(allocation.amount);
          if (amount.greaterThan(balance)) {
            throw new AppError(
              409,
              'CONFLICT',
              'A supplier payment exceeds the outstanding balance on one or more invoices.',
              [
                {
                  field: `allocations[${index}].amount`,
                  code: 'EXCEEDS_INVOICE_BALANCE',
                  message: `Only ${formatMoney(balance)} remains unpaid on invoice ${invoice.supplierInvoiceNumber}.`,
                },
              ],
            );
          }

          return { invoice, amount };
        });

        const totalAmount = allocations.reduce(
          (sum, allocation) => sum.plus(allocation.amount),
          toDecimal(0),
        );
        const sequence = await allocateSupplierPaymentNumber(transaction, tenant.organizationId);
        const paymentNumber = `PAY-${String(sequence).padStart(6, '0')}`;
        const supplierPaymentId = randomUUID();

        await createSupplierPayment(transaction, {
          id: supplierPaymentId,
          organizationId: tenant.organizationId,
          supplierId: input.supplierId,
          paymentNumber,
          sequence,
          paymentDate: parseDateOnly(input.paymentDate),
          method: input.method,
          reference: optionalText(input.reference),
          notes: optionalText(input.notes),
          currency,
          amount: formatMoney(totalAmount),
          idempotencyKey,
          requestHash,
          createdByUserId: actorUserId,
        });

        await createSupplierPaymentAllocations(
          transaction,
          allocations.map((allocation) => ({
            organizationId: tenant.organizationId,
            supplierPaymentId,
            supplierInvoiceId: allocation.invoice.id,
            supplierId: input.supplierId,
            amount: formatMoney(allocation.amount),
          })),
        );

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.SUPPLIER_PAYMENT_RECORDED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'supplier_payment',
          targetId: supplierPaymentId,
          metadata: {
            paymentNumber,
            supplierId: input.supplierId,
            amount: formatMoney(totalAmount),
            paymentDate: input.paymentDate,
            invoiceCount: allocations.length,
          },
          ...auditFields(metadata),
        });

        const created = await findSupplierPaymentById(
          transaction,
          tenant.organizationId,
          supplierPaymentId,
        );
        if (!created) {
          throw new Error('Created supplier payment could not be loaded.');
        }

        return { payment: toSupplierPayment(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const duplicate = await findSupplierPaymentByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (duplicate) {
        return replayPayment(duplicate, requestHash);
      }

      throw new AppError(
        409,
        'CONFLICT',
        'The supplier payment could not be recorded. Refresh and try again.',
      );
    }

    throw error;
  }
}

export async function voidSupplierPayment(
  tenant: TenantContext,
  actorUserId: string,
  supplierPaymentId: string,
  idempotencyKey: string,
  input: VoidSupplierPaymentRequest,
  metadata: RequestMetadata,
): Promise<SupplierPaymentResult> {
  const requestHash = hashPurchaseRequest(input);
  const existingVoid = await findSupplierPaymentVoidByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );

  if (existingVoid) {
    return replayVoid(tenant, existingVoid, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:supplier-payment-void:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findSupplierPaymentVoidByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayVoid(tenant, duplicate, requestHash, transaction);
        }

        const locked = await lockSupplierPaymentRow(
          transaction,
          tenant.organizationId,
          supplierPaymentId,
        );
        if (!locked) {
          throw new AppError(404, 'NOT_FOUND', 'Supplier payment not found.');
        }

        const existingForPayment = await findSupplierPaymentVoidByPaymentId(
          transaction,
          tenant.organizationId,
          supplierPaymentId,
        );
        if (existingForPayment) {
          throw new AppError(409, 'CONFLICT', 'This supplier payment has already been voided.');
        }

        await createSupplierPaymentVoid(transaction, {
          id: randomUUID(),
          organizationId: tenant.organizationId,
          supplierPaymentId,
          reason: input.reason,
          idempotencyKey,
          requestHash,
          voidedByUserId: actorUserId,
          voidedAt: new Date(),
        });

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.SUPPLIER_PAYMENT_VOIDED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'supplier_payment',
          targetId: supplierPaymentId,
          metadata: {
            paymentNumber: locked.paymentNumber,
            supplierId: locked.supplierId,
            amount: locked.amount,
            reason: input.reason,
          },
          ...auditFields(metadata),
        });

        const created = await findSupplierPaymentById(
          transaction,
          tenant.organizationId,
          supplierPaymentId,
        );
        if (!created) {
          throw new Error('Voided supplier payment could not be loaded.');
        }

        return { payment: toSupplierPayment(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const duplicate = await findSupplierPaymentVoidByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (duplicate) {
        return replayVoid(tenant, duplicate, requestHash);
      }

      throw new AppError(409, 'CONFLICT', 'The supplier payment has already been voided.');
    }

    throw error;
  }
}

async function replayVoid(
  tenant: TenantContext,
  existing: { supplierPaymentId: string; requestHash: string },
  requestHash: string,
  database: Prisma.TransactionClient = prisma,
): Promise<SupplierPaymentResult> {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different supplier payment void.',
    );
  }

  const payment = await findSupplierPaymentById(
    database,
    tenant.organizationId,
    existing.supplierPaymentId,
  );
  if (!payment) {
    throw new AppError(404, 'NOT_FOUND', 'Supplier payment not found.');
  }

  return { payment: toSupplierPayment(payment), replay: true };
}
