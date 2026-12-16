import {
  branchesEnvelopeSchema,
  categoryEnvelopeSchema,
  productEnvelopeSchema,
  type Branch,
  type Category,
  type Product,
} from '@retailflow/contracts';
import type { Express } from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

export const TEST_PASSWORD = 'RetailFlow!Test2026';

export const testApp: Express = createApp();

export function createAgent() {
  return request.agent(testApp);
}

export type TestAgent = ReturnType<typeof createAgent>;

export async function resetDatabase(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured for tests.');
  }

  const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '');
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to reset non-test database "${databaseName}". Set TEST_DATABASE_URL to a *_test database.`,
    );
  }

  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "expense_voids", "expenses", "expense_sequences", "expense_categories", "gst_returns", "day_closes", "stock_count_items", "stock_counts", "stock_count_sequences", "stock_transfer_items", "stock_transfers", "stock_transfer_sequences", "customer_credit_entries", "refunds", "credit_notes", "sale_return_items", "sale_returns", "purchase_return_items", "purchase_returns", "supplier_payment_voids", "supplier_payment_allocations", "supplier_payments", "supplier_invoice_items", "supplier_invoices", "purchase_receipt_items", "purchase_receipts", "purchase_order_items", "purchase_orders", "purchase_sequences", "suppliers", "invoices", "payments", "sale_items", "sales", "customers", "tax_settings", "stock_movements", "inventory_levels", "products", "categories", "audit_logs", "sessions", "memberships", "role_permissions", "roles", "branches", "organizations", "users" RESTART IDENTITY CASCADE',
  );
}

export interface RegisteredUser {
  id: string;
  email: string;
  displayName: string;
  agent: TestAgent;
  password: string;
}

export async function registerUser(
  email: string,
  displayName: string,
  password: string = TEST_PASSWORD,
): Promise<RegisteredUser> {
  const agent = createAgent();
  const response = await agent
    .post('/api/v1/auth/register')
    .send({ email, displayName, password })
    .expect(201);

  const body = response.body as {
    data: { user: { id: string; email: string; displayName: string } };
  };

  return {
    id: body.data.user.id,
    email: body.data.user.email,
    displayName: body.data.user.displayName,
    agent,
    password,
  };
}

export async function loginUser(email: string, password: string): Promise<TestAgent> {
  const agent = createAgent();
  await agent.post('/api/v1/auth/login').send({ email, password }).expect(200);
  return agent;
}

export async function createOrganization(
  agent: TestAgent,
  name: string,
  slug: string,
): Promise<{ id: string }> {
  const response = await agent.post('/api/v1/orgs').send({ name, slug }).expect(201);

  const body = response.body as { data: { id: string } };
  return { id: body.data.id };
}

export function sessionCookie(response: {
  headers: Record<string, string | string[] | undefined>;
}): string {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header : [header];
  const session = cookies.find((cookie) => cookie?.startsWith('retailflow_session='));

  if (!session) {
    throw new Error('Session cookie was not set.');
  }

  return session.split(';')[0] ?? '';
}

export interface ProductFixture {
  name: string;
  sku: string;
  categoryId: string;
  barcode?: string;
  hsnCode?: string | null;
  costPrice?: string;
  sellingPrice?: string;
  taxCategory?: 'STANDARD' | 'REDUCED' | 'ZERO' | 'EXEMPT';
  unit?: 'EACH' | 'KG' | 'G' | 'L' | 'ML' | 'PACK' | 'BOX';
  status?: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  reorderPoint?: string;
}

export async function createCategory(
  agent: TestAgent,
  organizationId: string,
  name: string,
  description?: string,
): Promise<Category> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/categories`)
    .send({ name, ...(description ? { description } : {}) })
    .expect(201);

  return categoryEnvelopeSchema.parse(response.body).data;
}

export async function createProduct(
  agent: TestAgent,
  organizationId: string,
  input: ProductFixture,
): Promise<Product> {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/products`)
    .send({
      costPrice: '1.0000',
      sellingPrice: '2.0000',
      ...input,
    })
    .expect(201);

  return productEnvelopeSchema.parse(response.body).data;
}

export async function getBranch(
  agent: TestAgent,
  organizationId: string,
  code = 'MAIN',
): Promise<Branch> {
  const response = await agent.get(`/api/v1/orgs/${organizationId}/branches`).expect(200);
  const branches = branchesEnvelopeSchema.parse(response.body).data;
  const branch = branches.find((entry) => entry.code === code);

  if (!branch) {
    throw new Error(`Branch "${code}" was not found.`);
  }

  return branch;
}
