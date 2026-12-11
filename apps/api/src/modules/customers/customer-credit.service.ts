import {
  type CustomerCredit,
  type CustomerCreditEntry,
  customerCreditSchema,
} from '@retailflow/contracts';
import { Decimal } from 'decimal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/app-error.js';
import { formatMoney, toDecimal } from '../../lib/decimal.js';
import { prisma } from '../../lib/prisma.js';
import type { TenantContext } from '../../types/auth.js';
import { findOrganizationById } from '../organizations/organization.repository.js';
import { findCustomerById } from './customer.repository.js';
import {
  createCreditEntries,
  listCreditEntries,
  lockCustomerRow,
  sumCreditEntries,
  type CreateCreditEntryData,
  type CreditEntryRow,
} from './customer-credit.repository.js';

type DatabaseClient = Prisma.TransactionClient;
type CreditSumRow = Awaited<ReturnType<typeof sumCreditEntries>>[number];

function summedAmount(row: CreditSumRow): Decimal {
  return row._sum.amount ? toDecimal(row._sum.amount) : new Decimal(0);
}

function balanceFromSums(rows: CreditSumRow[]): string {
  const balance = rows.reduce((total, row) => {
    const amount = summedAmount(row);
    return row.type === 'REDEEM' ? total.minus(amount) : total.plus(amount);
  }, new Decimal(0));

  return formatMoney(Decimal.max(0, balance));
}

export async function getCreditBalance(
  database: DatabaseClient,
  organizationId: string,
  customerId: string,
): Promise<string> {
  const rows = await sumCreditEntries(database, organizationId, [customerId]);
  return balanceFromSums(rows);
}

export async function getCreditBalances(
  database: DatabaseClient,
  organizationId: string,
  customerIds: string[],
): Promise<Map<string, string>> {
  if (customerIds.length === 0) {
    return new Map();
  }

  const rows = await sumCreditEntries(database, organizationId, customerIds);
  const byCustomer = new Map<string, CreditSumRow[]>();
  for (const row of rows) {
    const current = byCustomer.get(row.customerId) ?? [];
    current.push(row);
    byCustomer.set(row.customerId, current);
  }

  return new Map(
    customerIds.map((customerId) => [
      customerId,
      balanceFromSums(byCustomer.get(customerId) ?? []),
    ]),
  );
}

export interface CreditMutation {
  type: 'ISSUE' | 'REDEEM' | 'RESTORE';
  amount: string;
  saleId?: string | null;
  paymentId?: string | null;
  saleReturnId?: string | null;
  refundId?: string | null;
  note?: string | null;
  field?: string;
}

/**
 * Appends store-credit ledger entries with a customer row lock so concurrent
 * redemptions cannot spend the same balance twice. Balance is always derived
 * from the append-only ledger, never stored on the customer.
 */
export async function recordCreditMutations(
  database: DatabaseClient,
  input: {
    organizationId: string;
    customerId: string;
    branchId: string;
    createdByUserId: string;
    mutations: CreditMutation[];
  },
): Promise<void> {
  if (input.mutations.length === 0) {
    return;
  }

  const customer = await lockCustomerRow(database, input.organizationId, input.customerId);
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found.');
  }

  let balance = toDecimal(await getCreditBalance(database, input.organizationId, input.customerId));
  const entries: CreateCreditEntryData[] = [];

  for (const mutation of input.mutations) {
    const amount = toDecimal(mutation.amount);
    const next = mutation.type === 'REDEEM' ? balance.minus(amount) : balance.plus(amount);

    if (next.isNegative()) {
      throw new AppError(
        409,
        'CONFLICT',
        'The customer does not have enough store credit for this payment.',
        [
          {
            field: mutation.field ?? 'payments',
            code: 'INSUFFICIENT_STORE_CREDIT',
            message: `Available store credit is ${formatMoney(balance)}.`,
          },
        ],
      );
    }

    balance = next;
    entries.push({
      organizationId: input.organizationId,
      customerId: input.customerId,
      branchId: input.branchId,
      type: mutation.type,
      amount: formatMoney(amount),
      balanceAfter: formatMoney(balance),
      saleId: mutation.saleId ?? null,
      paymentId: mutation.paymentId ?? null,
      saleReturnId: mutation.saleReturnId ?? null,
      refundId: mutation.refundId ?? null,
      note: mutation.note ?? null,
      createdByUserId: input.createdByUserId,
    });
  }

  await createCreditEntries(database, entries);
}

function toCreditEntry(row: CreditEntryRow): CustomerCreditEntry {
  return {
    id: row.id,
    type: row.type,
    amount: formatMoney(row.amount),
    balanceAfter: formatMoney(row.balanceAfter),
    branch: row.branch,
    saleId: row.saleId,
    saleReturnId: row.saleReturnId,
    paymentId: row.paymentId,
    note: row.note,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getCustomerCredit(
  tenant: TenantContext,
  customerId: string,
): Promise<CustomerCredit> {
  const customer = await findCustomerById(prisma, tenant.organizationId, customerId);
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found.');
  }

  const [entries, organization, balance] = await Promise.all([
    listCreditEntries(prisma, tenant.organizationId, customerId),
    findOrganizationById(prisma, tenant.organizationId),
    getCreditBalance(prisma, tenant.organizationId, customerId),
  ]);

  if (!organization) {
    throw new AppError(404, 'NOT_FOUND', 'Organization not found.');
  }

  return customerCreditSchema.parse({
    customerId: customer.id,
    customerName: customer.name,
    currency: organization.currency,
    balance,
    entries: entries.map(toCreditEntry),
  });
}
