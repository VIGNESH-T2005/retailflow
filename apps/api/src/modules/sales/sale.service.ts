import {
  type CalculatedLine,
  type CalculatedSale,
  type CheckoutRequest,
  type Invoice,
  type InvoiceSnapshot,
  type NormalizedPayment,
  type Sale,
  type SaleItem,
  PosCalculationError,
  calculatePayments,
  calculateSale,
  formatMoney,
  formatQuantity,
  invoiceSnapshotSchema,
  saleSchema,
} from '@retailflow/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../lib/app-error.js';
import { AUDIT_ACTIONS, recordAudit } from '../../lib/audit.js';
import { auditFields } from '../../lib/audit-fields.js';
import { formatQuantity as formatDecimalQuantity, toDecimal } from '../../lib/decimal.js';
import { toPaginationMeta } from '../../lib/pagination.js';
import { prisma } from '../../lib/prisma.js';
import type { RequestMetadata } from '../../lib/request-metadata.js';
import type { TenantContext } from '../../types/auth.js';
import { recordCreditMutations } from '../customers/customer-credit.service.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import { lockInventoryLevel } from '../inventory/inventory.repository.js';
import {
  createInvoice,
  createPayments,
  createSale,
  createSaleItems,
  createSaleStockMovements,
  findCheckoutProducts,
  findSaleBranch,
  findSaleById,
  findSaleByIdempotencyKey,
  findSaleCustomer,
  listSales,
  type CheckoutProductRow,
  type SaleDetailRow,
  type SaleWithIdempotencyRow,
} from './sale.repository.js';
import {
  allocateInvoiceNumber,
  findTaxSetting,
  type TaxSettingRow,
} from './tax-setting.repository.js';
import { upsertTaxSetting } from './tax-setting.repository.js';

export interface SaleListResult {
  items: Sale[];
  meta: ReturnType<typeof toPaginationMeta>;
}

export interface CheckoutResult {
  sale: Sale;
  replay: boolean;
}

function toInvoice(row: NonNullable<SaleDetailRow['invoice']>): Invoice {
  return {
    id: row.id,
    saleId: row.saleId,
    invoiceNumber: row.invoiceNumber,
    sequence: row.sequence,
    status: row.status,
    currency: row.currency,
    issuedAt: row.issuedAt.toISOString(),
    snapshot: invoiceSnapshotSchema.parse(row.snapshot),
  };
}

function toSale(row: SaleDetailRow | SaleWithIdempotencyRow): Sale {
  return saleSchema.parse({
    id: row.id,
    status: row.status,
    branch: {
      id: row.branch.id,
      name: row.branch.name,
      code: row.branch.code,
    },
    customer: row.customer
      ? {
          id: row.customer.id,
          name: row.customer.name,
          phone: row.customer.phone,
          gstin: row.customer.gstin,
        }
      : null,
    currency: row.currency,
    subtotal: formatMoney(row.subtotal),
    discountTotal: formatMoney(row.discountTotal),
    taxTotal: formatMoney(row.taxTotal),
    total: formatMoney(row.total),
    amountPaid: formatMoney(row.amountPaid),
    changeDue: formatMoney(row.changeDue),
    pricesIncludeTax: row.pricesIncludeTax,
    notes: row.notes,
    items: row.items.map((item): SaleItem => ({
      id: item.id,
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      barcode: item.barcode,
      hsnCode: item.hsnCode,
      unit: item.unit,
      quantity: formatQuantity(item.quantity),
      unitPrice: formatMoney(item.unitPrice),
      grossAmount: formatMoney(item.grossAmount),
      discountAmount: formatMoney(item.discountAmount),
      netAmount: formatMoney(item.netAmount),
      taxCategory: item.taxCategory,
      taxRateBps: item.taxRateBps,
      taxAmount: formatMoney(item.taxAmount),
      lineTotal: formatMoney(item.lineTotal),
    })),
    payments: row.payments.map((payment) => ({
      id: payment.id,
      method: payment.method,
      status: payment.status,
      amount: formatMoney(payment.amount),
      tenderedAmount: payment.tenderedAmount === null ? null : formatMoney(payment.tenderedAmount),
      changeAmount: payment.changeAmount === null ? null : formatMoney(payment.changeAmount),
      reference: payment.reference,
      createdAt: payment.createdAt.toISOString(),
    })),
    invoice: row.invoice ? toInvoice(row.invoice) : null,
    createdBy: {
      id: row.createdBy.id,
      displayName: row.createdBy.displayName,
    },
    completedAt: row.completedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  });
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

function hashCheckoutRequest(input: CheckoutRequest): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(input)))
    .digest('hex');
}

function replaySale(existing: SaleWithIdempotencyRow, requestHash: string): CheckoutResult {
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      'CONFLICT',
      'This Idempotency-Key was already used with a different checkout request.',
    );
  }

  return { sale: toSale(existing), replay: true };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function buildInvoiceSnapshot(input: {
  invoiceNumber: string;
  issuedAt: Date;
  currency: string;
  timezone: string;
  taxSetting: NonNullable<TaxSettingRow>;
  customer: {
    name: string;
    phone: string | null;
    email: string | null;
    gstin: string | null;
    address: string | null;
  } | null;
  items: Array<{ product: CheckoutProductRow; line: CalculatedLine }>;
  calculated: CalculatedSale;
  payments: NormalizedPayment[];
  amountPaid: string;
  changeDue: string;
  notes: string | null;
}): InvoiceSnapshot {
  return invoiceSnapshotSchema.parse({
    invoiceNumber: input.invoiceNumber,
    issuedAt: input.issuedAt.toISOString(),
    currency: input.currency,
    timezone: input.timezone,
    gstScheme: input.taxSetting.gstScheme,
    seller: {
      legalName: input.taxSetting.legalName,
      gstin: input.taxSetting.gstin,
      address: input.taxSetting.address,
    },
    customer: input.customer
      ? {
          name: input.customer.name,
          phone: input.customer.phone,
          email: input.customer.email,
          gstin: input.customer.gstin,
          address: input.customer.address,
        }
      : null,
    items: input.items.map(({ product, line }) => ({
      name: product.name,
      sku: product.sku,
      barcode: product.barcode,
      hsnCode: product.hsnCode,
      unit: product.unit,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      grossAmount: line.grossAmount,
      discountAmount: line.discountAmount,
      netAmount: line.netAmount,
      taxCategory: line.taxCategory,
      taxRateBps: line.taxRateBps,
      taxAmount: line.taxAmount,
      lineTotal: line.lineTotal,
    })),
    subtotal: input.calculated.subtotal,
    discountTotal: input.calculated.discountTotal,
    taxTotal: input.calculated.taxTotal,
    total: input.calculated.total,
    amountPaid: input.amountPaid,
    changeDue: input.changeDue,
    pricesIncludeTax: input.taxSetting.pricesIncludeTax,
    payments: input.payments.map((payment) => ({
      method: payment.method,
      amount: payment.amount,
      tenderedAmount: payment.tenderedAmount,
      changeAmount: payment.changeAmount,
      reference: payment.reference,
    })),
    notes: input.notes,
  });
}

export async function getSales(
  tenant: TenantContext,
  query: {
    page: number;
    pageSize: number;
    branchId?: string | undefined;
    customerId?: string | undefined;
  },
): Promise<SaleListResult> {
  const { items, total } = await listSales(prisma, tenant.organizationId, query);
  return {
    items: items.map((item) => toSale(item)),
    meta: toPaginationMeta(query.page, query.pageSize, total),
  };
}

export async function getSale(tenant: TenantContext, saleId: string): Promise<Sale> {
  const sale = await findSaleById(prisma, tenant.organizationId, saleId);
  if (!sale) {
    throw new AppError(404, 'NOT_FOUND', 'Sale not found.');
  }

  return toSale(sale);
}

export async function getInvoice(tenant: TenantContext, saleId: string): Promise<Invoice> {
  const sale = await findSaleById(prisma, tenant.organizationId, saleId);
  if (!sale || !sale.invoice) {
    throw new AppError(404, 'NOT_FOUND', 'Invoice not found.');
  }

  return toInvoice(sale.invoice);
}

export interface PreparedSaleContext {
  organization: NonNullable<Awaited<ReturnType<typeof findOrganizationById>>>;
  branch: NonNullable<Awaited<ReturnType<typeof findSaleBranch>>>;
  customer: Awaited<ReturnType<typeof findSaleCustomer>>;
  items: CheckoutRequest['items'];
  productsById: Map<string, CheckoutProductRow>;
  calculated: CalculatedSale;
  taxSetting: NonNullable<TaxSettingRow>;
}

export async function prepareSaleContext(
  transaction: Parameters<typeof findOrganizationById>[0],
  organizationId: string,
  input: Pick<CheckoutRequest, 'branchId' | 'customerId' | 'items'>,
  options: { lockedQuantities?: Map<string, string> } = {},
): Promise<PreparedSaleContext> {
  const organization = await findOrganizationById(transaction, organizationId);
  if (!organization) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  const branch = await findSaleBranch(transaction, organizationId, input.branchId);
  if (!branch) {
    throw new AppError(404, 'NOT_FOUND', 'Branch not found.');
  }
  if (!branch.isActive) {
    throw new AppError(409, 'CONFLICT', 'This branch is inactive.');
  }

  const customer = input.customerId
    ? await findSaleCustomer(transaction, organizationId, input.customerId)
    : null;
  if (input.customerId && !customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found.');
  }

  const products = await findCheckoutProducts(
    transaction,
    organizationId,
    input.items.map((item) => item.productId),
  );
  const productsById = new Map(products.map((product) => [product.id, product]));
  for (const item of input.items) {
    if (!productsById.has(item.productId)) {
      throw new AppError(404, 'NOT_FOUND', 'One or more products were not found.');
    }
  }

  const lockedQuantities = options.lockedQuantities ?? new Map<string, string>();
  if (!options.lockedQuantities) {
    const orderedProductIds = [...productsById.keys()].sort();
    for (const productId of orderedProductIds) {
      const locked = await lockInventoryLevel(transaction, organizationId, branch.id, productId);
      lockedQuantities.set(productId, locked.quantity);
    }
  }

  let taxSetting = await findTaxSetting(transaction, organizationId);
  if (!taxSetting) {
    taxSetting = await upsertTaxSetting(transaction, organizationId, organization.name);
  }

  for (const [index, item] of input.items.entries()) {
    const available = toDecimal(lockedQuantities.get(item.productId) ?? '0');
    const requested = toDecimal(item.quantity);
    if (requested.greaterThan(available)) {
      throw new AppError(409, 'CONFLICT', 'Insufficient stock for one or more items.', [
        {
          field: `items[${index}].quantity`,
          code: 'INSUFFICIENT_STOCK',
          message: `Only ${formatDecimalQuantity(available)} is available for this product at this branch.`,
        },
      ]);
    }
  }

  const calculated = calculateSale(
    {
      standardRateBps: taxSetting.standardRateBps,
      reducedRateBps: taxSetting.reducedRateBps,
      pricesIncludeTax: taxSetting.pricesIncludeTax,
    },
    input.items.map((item) => {
      const product = productsById.get(item.productId);
      if (!product) {
        throw new Error('Validated checkout product disappeared.');
      }

      return {
        unitPrice: formatMoney(product.sellingPrice),
        quantity: item.quantity,
        discount: item.discount,
        taxCategory: product.taxCategory,
      };
    }),
  );

  return {
    organization,
    branch,
    customer,
    items: input.items,
    productsById,
    calculated,
    taxSetting,
  };
}

export interface PersistSaleInput {
  normalizedPayments: NormalizedPayment[];
  amountPaid: string;
  changeDue: string;
  notes: string | null;
  idempotencyKey: string;
  requestHash: string;
  auditMetadata?: Record<string, string | number | boolean | string[] | null>;
}

export async function persistSale(
  transaction: Parameters<typeof findOrganizationById>[0],
  tenant: TenantContext,
  actorUserId: string,
  prepared: PreparedSaleContext,
  input: PersistSaleInput,
  metadata: RequestMetadata,
): Promise<{ saleId: string; invoiceNumber: string }> {
  const allocation = await allocateInvoiceNumber(transaction, tenant.organizationId);
  const invoiceSequence = allocation[0]?.last_invoice_number;
  const invoicePrefix = allocation[0]?.invoice_prefix;

  if (!invoiceSequence || !invoicePrefix) {
    throw new Error('Invoice number allocation did not return a sequence.');
  }

  const completedAt = new Date();
  const invoiceNumber = `${invoicePrefix}-${String(invoiceSequence).padStart(6, '0')}`;
  const saleId = randomUUID();

  await createSale(transaction, {
    id: saleId,
    organizationId: tenant.organizationId,
    branchId: prepared.branch.id,
    customerId: prepared.customer?.id ?? null,
    currency: prepared.organization.currency,
    subtotal: prepared.calculated.subtotal,
    discountTotal: prepared.calculated.discountTotal,
    taxTotal: prepared.calculated.taxTotal,
    total: prepared.calculated.total,
    amountPaid: input.amountPaid,
    changeDue: input.changeDue,
    pricesIncludeTax: prepared.taxSetting.pricesIncludeTax,
    notes: input.notes,
    idempotencyKey: input.idempotencyKey,
    requestHash: input.requestHash,
    createdByUserId: actorUserId,
    completedAt,
  });

  await createSaleItems(
    transaction,
    prepared.items.map((item, index) => {
      const product = prepared.productsById.get(item.productId);
      const line = prepared.calculated.lines[index];
      if (!product || !line) {
        throw new Error('Calculated checkout line was missing.');
      }

      return {
        organizationId: tenant.organizationId,
        saleId,
        productId: product.id,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        hsnCode: product.hsnCode,
        unit: product.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        grossAmount: line.grossAmount,
        discountAmount: line.discountAmount,
        netAmount: line.netAmount,
        taxCategory: line.taxCategory,
        taxRateBps: line.taxRateBps,
        taxAmount: line.taxAmount,
        lineTotal: line.lineTotal,
        costPrice: formatMoney(product.costPrice),
      };
    }),
  );

  const paymentsToCreate = input.normalizedPayments.map((payment, index) => ({
    id: randomUUID(),
    organizationId: tenant.organizationId,
    saleId,
    method: payment.method,
    sequence: index + 1,
    amount: payment.amount,
    tenderedAmount: payment.tenderedAmount,
    changeAmount: payment.changeAmount,
    reference: payment.reference,
    createdByUserId: actorUserId,
  }));

  await createPayments(transaction, paymentsToCreate);

  const storeCreditPayments = paymentsToCreate
    .map((payment, index) => ({ payment, index }))
    .filter(({ payment }) => payment.method === 'STORE_CREDIT');

  if (storeCreditPayments.length > 0) {
    if (!prepared.customer) {
      throw new AppError(409, 'CONFLICT', 'Select a customer before paying with store credit.');
    }

    await recordCreditMutations(transaction, {
      organizationId: tenant.organizationId,
      customerId: prepared.customer.id,
      branchId: prepared.branch.id,
      createdByUserId: actorUserId,
      mutations: storeCreditPayments.map(({ payment, index }) => ({
        type: 'REDEEM',
        amount: payment.amount,
        saleId,
        paymentId: payment.id,
        note: `POS sale ${invoiceNumber}`,
        field: `payments[${index}].amount`,
      })),
    });
  }

  await createSaleStockMovements(
    transaction,
    prepared.items.map((item, index) => {
      const line = prepared.calculated.lines[index];
      if (!line) {
        throw new Error('Calculated checkout line was missing.');
      }

      return {
        organizationId: tenant.organizationId,
        branchId: prepared.branch.id,
        productId: item.productId,
        saleId,
        quantityDelta: formatQuantity(`-${line.quantity}`),
        note: `POS sale ${invoiceNumber}`,
        createdByUserId: actorUserId,
      };
    }),
  );

  const snapshot = buildInvoiceSnapshot({
    invoiceNumber,
    issuedAt: completedAt,
    currency: prepared.organization.currency,
    timezone: prepared.organization.timezone,
    taxSetting: prepared.taxSetting,
    customer: prepared.customer,
    items: prepared.items.map((item, index) => {
      const product = prepared.productsById.get(item.productId);
      const line = prepared.calculated.lines[index];
      if (!product || !line) {
        throw new Error('Invoice snapshot items did not match calculated lines.');
      }

      return { product, line };
    }),
    calculated: prepared.calculated,
    payments: input.normalizedPayments,
    amountPaid: input.amountPaid,
    changeDue: input.changeDue,
    notes: input.notes,
  });

  await createInvoice(transaction, {
    organizationId: tenant.organizationId,
    saleId,
    invoiceNumber,
    sequence: invoiceSequence,
    status: 'ISSUED',
    currency: prepared.organization.currency,
    snapshot,
    issuedAt: completedAt,
  });

  await recordAudit(transaction, {
    action: AUDIT_ACTIONS.SALE_COMPLETED,
    organizationId: tenant.organizationId,
    actorUserId,
    targetType: 'sale',
    targetId: saleId,
    metadata: {
      invoiceNumber,
      branchId: prepared.branch.id,
      total: prepared.calculated.total,
      paymentMethods: input.normalizedPayments.map((payment) => payment.method),
      ...input.auditMetadata,
    },
    ...auditFields(metadata),
  });

  return { saleId, invoiceNumber };
}

export async function checkoutSale(
  tenant: TenantContext,
  actorUserId: string,
  idempotencyKey: string,
  input: CheckoutRequest,
  metadata: RequestMetadata,
): Promise<CheckoutResult> {
  const requestHash = hashCheckoutRequest(input);
  const existing = await findSaleByIdempotencyKey(prisma, tenant.organizationId, idempotencyKey);

  if (existing) {
    return replaySale(existing, requestHash);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        // Serialize retries of one Idempotency-Key before touching stock. Without
        // this lock, a losing concurrent request could fail stock validation
        // before it ever notices the unique idempotency constraint.
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${`${tenant.organizationId}:${idempotencyKey}`}, 0)
          )::text AS "lock"
        `;

        const duplicate = await findSaleByIdempotencyKey(
          transaction,
          tenant.organizationId,
          idempotencyKey,
        );
        if (duplicate) {
          return replaySale(duplicate, requestHash);
        }

        const prepared = await prepareSaleContext(transaction, tenant.organizationId, input);
        const paymentCalculation = calculatePayments(prepared.calculated.total, input.payments);
        const { saleId } = await persistSale(
          transaction,
          tenant,
          actorUserId,
          prepared,
          {
            normalizedPayments: paymentCalculation.payments,
            amountPaid: paymentCalculation.amountPaid,
            changeDue: paymentCalculation.changeDue,
            notes: input.notes ?? null,
            idempotencyKey,
            requestHash,
          },
          metadata,
        );

        const created = await findSaleById(transaction, tenant.organizationId, saleId);
        if (!created) {
          throw new Error('Completed sale could not be loaded.');
        }

        return { sale: toSale(created), replay: false };
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (error instanceof PosCalculationError) {
      throw error;
    }

    if (isUniqueConstraintError(error)) {
      const replay = await findSaleByIdempotencyKey(prisma, tenant.organizationId, idempotencyKey);
      if (replay) {
        return replaySale(replay, requestHash);
      }
    }

    throw error;
  }
}
