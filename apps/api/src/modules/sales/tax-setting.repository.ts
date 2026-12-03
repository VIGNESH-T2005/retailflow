import type { Prisma } from '../../generated/prisma/client.js';

type DatabaseClient = Prisma.TransactionClient;

export const taxSettingSelect = {
  legalName: true,
  gstin: true,
  address: true,
  standardRateBps: true,
  reducedRateBps: true,
  pricesIncludeTax: true,
  gstScheme: true,
  invoicePrefix: true,
  updatedAt: true,
} satisfies Prisma.TaxSettingSelect;

export function findTaxSetting(database: DatabaseClient, organizationId: string) {
  return database.taxSetting.findUnique({
    where: { organizationId },
    select: taxSettingSelect,
  });
}

export function createTaxSetting(
  database: DatabaseClient,
  organizationId: string,
  legalName: string,
) {
  return database.taxSetting.create({
    data: {
      organizationId,
      legalName,
      updatedAt: new Date(),
    },
    select: taxSettingSelect,
  });
}

export function upsertTaxSetting(
  database: DatabaseClient,
  organizationId: string,
  legalName: string,
) {
  return database.taxSetting.upsert({
    where: { organizationId },
    update: {},
    create: {
      organizationId,
      legalName,
      updatedAt: new Date(),
    },
    select: taxSettingSelect,
  });
}

export interface TaxSettingUpdateData {
  legalName?: string | null;
  gstin?: string | null;
  address?: string | null;
  standardRateBps?: number;
  reducedRateBps?: number;
  pricesIncludeTax?: boolean;
  gstScheme?: 'INTRA_STATE' | 'INTER_STATE';
  invoicePrefix?: string;
}

export function updateTaxSetting(
  database: DatabaseClient,
  organizationId: string,
  input: TaxSettingUpdateData,
) {
  return database.taxSetting.update({
    where: { organizationId },
    data: input,
    select: taxSettingSelect,
  });
}

export interface InvoiceNumberAllocation {
  last_invoice_number: number;
  invoice_prefix: string;
}

/**
 * Allocates the next invoice sequence atomically. The row lock also serializes
 * concurrent checkouts for one organization, so invoice numbers are gapless
 * and never allocated with MAX() + 1.
 */
export function allocateInvoiceNumber(
  database: DatabaseClient,
  organizationId: string,
): Promise<InvoiceNumberAllocation[]> {
  return database.$queryRaw<InvoiceNumberAllocation[]>`
    UPDATE "tax_settings"
       SET "last_invoice_number" = "last_invoice_number" + 1,
           "updated_at" = CURRENT_TIMESTAMP
     WHERE "organization_id" = ${organizationId}::uuid
    RETURNING "last_invoice_number", "invoice_prefix"
  `;
}

export type TaxSettingRow = Awaited<ReturnType<typeof findTaxSetting>>;
