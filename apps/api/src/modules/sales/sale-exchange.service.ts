import {
  type CreateSaleExchangeRequest,
  type CreateSaleReturnRequest,
  type SaleExchange,
  calculatePayments,
  calculateReturnTotals,
  formatMoney,
  saleExchangeSchema,
} from '@retailflow/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import {
  allocateReturnNumber,
  createSaleReturn as insertSaleReturn,
  createSaleReturnItems,
  findCompletedReturnItemsForSale,
  findPendingReturnForSale,
  lockSaleRow,
} from './sale-return.repository.js';
import {
  accumulateCompleted,
  buildLinePlans,
  finalizeApprovedReturn,
  type FinalizeItem,
} from './sale-return.service.js';
import {
  allocateExchangeNumber,
  createSaleExchange as insertSaleExchange,
  findSaleExchangeById,
  findSaleExchangeByIdempotencyKey,
  listSaleExchangesForSale,
  type SaleExchangeRow,
  type SaleExchangeWithIdempotencyRow,
} from './sale-exchange.repository.js';
import { findSaleById } from './sale.repository.js';
import { persistSale, prepareSaleContext } from './sale.service.js';

export interface SaleExchangeResult {
  saleExchange: SaleExchange;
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

function toSaleExchange(row: SaleExchangeRow): SaleExchange {
  return saleExchangeSchema.parse({
    id: row.id,
    exchangeNumber: row.exchangeNumber,
    originalSaleId: row.originalSaleId,
    replacementSaleId: row.replacementSaleId,
    originalInvoiceNumber: row.originalSale.invoice?.invoiceNumber ?? null,
    replacementInvoiceNumber: row.replacementSale.invoice?.invoiceNumber ?? null,
    saleReturnId: row.saleReturnId,
    returnNumber: row.saleReturn.returnNumber,
    creditNoteNumber: row.saleReturn.creditNote?.creditNoteNumber ?? null,
    currency: row.currency,
    returnTotal: formatMoney(row.returnTotal),
    replacementTotal: formatMoney(row.replacementTotal),
    customerPaymentTotal: formatMoney(row.customerPaymentTotal),
    storeRefundTotal: formatMoney(row.storeRefundTotal),
    settlementType: row.settlementType,
    reason: row.reason,
    notes: row.notes,
    createdBy: row.createdBy,
    completedAt: row.completedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  });
}

function replayExchange(
  existing: SaleExchangeWithIdempotencyRow,
  requestHash: string,
): SaleExchangeResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different exchange request.',
    );
  }

  return { saleExchange: toSaleExchange(existing), replay: true };
}

function settleExchange(returnTotal: string, replacementTotal: string) {
  const difference = new Decimal(replacementTotal).minus(new Decimal(returnTotal));

  if (difference.greaterThan(0)) {
    return {
      settlementType: 'CUSTOMER_PAYS' as const,
      customerPaymentTotal: formatMoney(difference),
      storeRefundTotal: '0.0000',
    };
  }

  if (difference.lessThan(0)) {
    return {
      settlementType: 'STORE_REFUNDS' as const,
      customerPaymentTotal: '0.0000',
      storeRefundTotal: formatMoney(difference.negated()),
    };
  }

  return {
    settlementType: 'EVEN' as const,
    customerPaymentTotal: '0.0000',
    storeRefundTotal: '0.0000',
  };
}

export async function getSaleExchangesForSale(
  tenant: TenantContext,
  saleId: string,
): Promise<SaleExchange[]> {
  const sale = await findSaleById(prisma, tenant.organizationId, saleId);
  if (!sale) {
    throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
  }

  const exchanges = await listSaleExchangesForSale(prisma, tenant.organizationId, saleId);
  return exchanges.map(toSaleExchange);
}

export async function createSaleExchange(
  tenant: TenantContext,
  actorUserId: string,
  originalSaleId: string,
  idempotencyKey: string,
  input: CreateSaleExchangeRequest,
  metadata: RequestMetadata,
): Promise<SaleExchangeResult> {
  const requestHash = hashRequest({ originalSaleId, ...input });
  const existing = await findSaleExchangeByIdempotencyKey(
    prisma,
    tenant.organizationId,
    idempotencyKey,
  );
  if (existing) {
    return replayExchange(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:sale-exchange:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findSaleExchangeByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replayExchange(duplicate, requestHash);
        }

        const lockedSale = await lockSaleRow(transaction, tenant.organizationId, originalSaleId);
        if (!lockedSale) {
          throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
        }
        if (lockedSale.status !== 'COMPLETED') {
          throw new AppError(409, 'CONFLICT', 'Only completed sales can be exchanged.');
        }

        const pending = await findPendingReturnForSale(
          transaction,
          tenant.organizationId,
          originalSaleId,
        );
        if (pending) {
          throw new AppError(
            409,
            'CONFLICT',
            `Return ${pending.returnNumber} is still awaiting approval for this sale.`,
          );
        }

        const sale = await findSaleById(transaction, tenant.organizationId, originalSaleId);
        if (!sale) {
          throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
        }
        if (!sale.invoice || sale.invoice.status !== 'ISSUED') {
          throw new AppError(409, 'CONFLICT', 'The sale does not have an issued invoice.');
        }

        const returnInput: CreateSaleReturnRequest = {
          reason: input.reason,
          refundDestination: 'ORIGINAL',
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          items: input.returnItems,
        };
        const completedItems = await findCompletedReturnItemsForSale(
          transaction,
          tenant.organizationId,
          originalSaleId,
        );
        const plans = buildLinePlans(sale, returnInput, accumulateCompleted(completedItems));
        const totals = calculateReturnTotals(plans.map((plan) => plan.amounts));
        const returnSequence = await allocateReturnNumber(transaction, tenant.organizationId);
        const returnNumber = sequenceNumber('RET', returnSequence);
        const saleReturnId = randomUUID();

        await insertSaleReturn(transaction, {
          id: saleReturnId,
          organizationId: tenant.organizationId,
          saleId: originalSaleId,
          branchId: sale.branch.id,
          returnNumber,
          sequence: returnSequence,
          status: 'PENDING_APPROVAL',
          currency: sale.currency,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          reason: input.reason,
          refundDestination: 'ORIGINAL',
          notes: optionalText(input.notes),
          idempotencyKey,
          requestHash,
          requestedByUserId: actorUserId,
        });

        await createSaleReturnItems(
          transaction,
          plans.map((plan) => ({
            organizationId: tenant.organizationId,
            saleReturnId,
            saleItemId: plan.saleItem.id,
            productId: plan.saleItem.productId,
            name: plan.saleItem.name,
            sku: plan.saleItem.sku,
            barcode: plan.saleItem.barcode,
            unit: plan.saleItem.unit,
            quantity: plan.quantity,
            unitPrice: formatMoney(plan.saleItem.unitPrice),
            grossAmount: plan.amounts.grossAmount,
            discountAmount: plan.amounts.discountAmount,
            netAmount: plan.amounts.netAmount,
            taxCategory: plan.saleItem.taxCategory,
            taxRateBps: plan.saleItem.taxRateBps,
            taxAmount: plan.amounts.taxAmount,
            lineTotal: plan.amounts.lineTotal,
            disposition: plan.disposition,
          })),
        );

        const finalizeItems: FinalizeItem[] = plans.map((plan) => ({
          saleItemId: plan.saleItem.id,
          productId: plan.saleItem.productId,
          name: plan.saleItem.name,
          sku: plan.saleItem.sku,
          barcode: plan.saleItem.barcode,
          hsnCode: plan.saleItem.hsnCode,
          unit: plan.saleItem.unit,
          quantity: plan.quantity,
          unitPrice: formatMoney(plan.saleItem.unitPrice),
          grossAmount: plan.amounts.grossAmount,
          discountAmount: plan.amounts.discountAmount,
          netAmount: plan.amounts.netAmount,
          taxCategory: plan.saleItem.taxCategory,
          taxRateBps: plan.saleItem.taxRateBps,
          taxAmount: plan.amounts.taxAmount,
          lineTotal: plan.amounts.lineTotal,
          disposition: plan.disposition,
        }));

        const refundPlan = await finalizeApprovedReturn(transaction, tenant, actorUserId, sale, {
          saleReturnId,
          returnNumber,
          reason: input.reason,
          refundDestination: 'ORIGINAL',
          notes: optionalText(input.notes),
          currency: sale.currency,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          items: finalizeItems,
          decisionIdempotencyKey: idempotencyKey,
          decisionRequestHash: requestHash,
        });

        // The replacement sale runs after the return restocks, so an exchanged
        // item can be sold again in the same transaction.
        const prepared = await prepareSaleContext(transaction, tenant.organizationId, {
          branchId: sale.branch.id,
          ...(sale.customer ? { customerId: sale.customer.id } : {}),
          items: input.items,
        });
        const paymentCalculation = calculatePayments(prepared.calculated.total, input.payments);
        const { saleId: replacementSaleId, invoiceNumber: replacementInvoiceNumber } =
          await persistSale(
            transaction,
            tenant,
            actorUserId,
            prepared,
            {
              normalizedPayments: paymentCalculation.payments,
              amountPaid: paymentCalculation.amountPaid,
              changeDue: paymentCalculation.changeDue,
              notes: optionalText(input.notes),
              idempotencyKey,
              requestHash,
              auditMetadata: {
                exchangeOfSaleId: originalSaleId,
                saleReturnId,
                returnNumber,
              },
            },
            metadata,
          );

        const settlement = settleExchange(totals.total, prepared.calculated.total);
        const exchangeSequence = await allocateExchangeNumber(transaction, tenant.organizationId);
        const exchangeNumber = sequenceNumber('EXC', exchangeSequence);
        const saleExchangeId = randomUUID();
        const completedAt = new Date();

        await insertSaleExchange(transaction, {
          id: saleExchangeId,
          organizationId: tenant.organizationId,
          originalSaleId,
          replacementSaleId,
          saleReturnId,
          exchangeNumber,
          sequence: exchangeSequence,
          currency: sale.currency,
          returnTotal: totals.total,
          replacementTotal: prepared.calculated.total,
          customerPaymentTotal: settlement.customerPaymentTotal,
          storeRefundTotal: settlement.storeRefundTotal,
          settlementType: settlement.settlementType,
          reason: input.reason,
          notes: optionalText(input.notes),
          idempotencyKey,
          requestHash,
          createdByUserId: actorUserId,
          completedAt,
        });

        await recordAudit(transaction, {
          action: AUDIT_ACTIONS.SALE_EXCHANGED,
          organizationId: tenant.organizationId,
          actorUserId,
          targetType: 'sale_exchange',
          targetId: saleExchangeId,
          metadata: {
            exchangeNumber,
            originalSaleId,
            originalInvoiceNumber: sale.invoice.invoiceNumber,
            replacementSaleId,
            replacementInvoiceNumber,
            saleReturnId,
            returnNumber,
            returnTotal: totals.total,
            replacementTotal: prepared.calculated.total,
            customerPaymentTotal: settlement.customerPaymentTotal,
            storeRefundTotal: settlement.storeRefundTotal,
            settlementType: settlement.settlementType,
            returnedItemCount: finalizeItems.length,
            replacementItemCount: input.items.length,
            refundMethods: refundPlan.map((refund) => refund.method),
          },
          ...auditFields(metadata),
        });

        const created = await findSaleExchangeById(
          transaction,
          tenant.organizationId,
          saleExchangeId,
        );
        if (!created) {
          throw new Error('Created sale exchange could not be loaded.');
        }

        return { saleExchange: toSaleExchange(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findSaleExchangeByIdempotencyKey(
        prisma,
        tenant.organizationId,
        idempotencyKey,
      );
      if (replay) {
        return replayExchange(replay, requestHash);
      }
    }

    throw error;
  }
}
