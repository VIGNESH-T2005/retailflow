import {
  apiErrorResponseSchema,
  categoryEnvelopeSchema,
  categoriesEnvelopeSchema,
  productEnvelopeSchema,
  productsEnvelopeSchema,
} from '@retailflow/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import {
  createCategory,
  createOrganization,
  createProduct,
  registerUser,
  resetDatabase,
  type TestAgent,
} from './helpers.js';

async function addMember(
  ownerAgent: TestAgent,
  organizationId: string,
  email: string,
  roleKey: 'manager' | 'cashier',
): Promise<void> {
  await ownerAgent
    .post(`/api/v1/orgs/${organizationId}/members`)
    .send({ email, roleKey })
    .expect(201);
}

describe('product catalog', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('creates, lists, updates, and deletes categories', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );

    const created = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/categories`)
      .send({ name: ' Produce ', description: 'Fresh fruit and vegetables.' })
      .expect(201);

    const category = categoryEnvelopeSchema.parse(created.body).data;
    expect(category).toMatchObject({
      name: 'Produce',
      description: 'Fresh fruit and vegetables.',
      productCount: 0,
    });
    expect(created.headers.location).toBe(
      `/api/v1/orgs/${organization.id}/categories/${category.id}`,
    );

    const duplicate = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/categories`)
      .send({ name: 'produce' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicate.body).error.code).toBe('CONFLICT');

    const listed = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/categories?q=prod`)
      .expect(200);
    expect(categoriesEnvelopeSchema.parse(listed.body).data).toHaveLength(1);

    const updated = await owner.agent
      .patch(`/api/v1/orgs/${organization.id}/categories/${category.id}`)
      .send({ name: 'Fresh Produce', description: null })
      .expect(200);
    expect(categoryEnvelopeSchema.parse(updated.body).data).toMatchObject({
      name: 'Fresh Produce',
      description: null,
    });

    await owner.agent
      .delete(`/api/v1/orgs/${organization.id}/categories/${category.id}`)
      .expect(204);

    expect(
      await prisma.category.count({
        where: { organizationId: organization.id, id: category.id },
      }),
    ).toBe(0);
  });

  it('prevents deleting a category that still contains products', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
    });

    const response = await owner.agent
      .delete(`/api/v1/orgs/${organization.id}/categories/${category.id}`)
      .expect(409);

    expect(apiErrorResponseSchema.parse(response.body).error.message).toContain(
      'still contains products',
    );
    expect(await prisma.category.count({ where: { id: category.id } })).toBe(1);
  });

  it('creates products with normalized identifiers and decimal values', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');

    const created = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/products`)
      .send({
        name: 'Organic Bananas',
        sku: ' ban-001 ',
        barcode: ' 2000000000017 ',
        categoryId: category.id,
        costPrice: '0.45',
        sellingPrice: '0.79',
        taxCategory: 'ZERO',
        unit: 'KG',
        reorderPoint: '10',
      })
      .expect(201);

    const product = productEnvelopeSchema.parse(created.body).data;
    expect(product).toMatchObject({
      name: 'Organic Bananas',
      sku: 'BAN-001',
      barcode: '2000000000017',
      category: { id: category.id, name: 'Produce' },
      costPrice: '0.4500',
      sellingPrice: '0.7900',
      taxCategory: 'ZERO',
      unit: 'KG',
      status: 'ACTIVE',
      reorderPoint: '10.000',
    });
    expect(created.headers.location).toBe(`/api/v1/orgs/${organization.id}/products/${product.id}`);

    const fetched = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/products/${product.id}`)
      .expect(200);
    expect(productEnvelopeSchema.parse(fetched.body).data).toEqual(product);
  });

  it('rejects duplicate identifiers, invalid prices, and foreign categories', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const otherOwner = await registerUser('other@example.test', 'Other Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const otherOrganization = await createOrganization(
      otherOwner.agent,
      'Summit Outdoors',
      'summit-outdoors',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const foreignCategory = await createCategory(otherOwner.agent, otherOrganization.id, 'Camping');

    const baseProduct = {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      barcode: '2000000000017',
      categoryId: category.id,
      costPrice: '0.45',
      sellingPrice: '0.79',
    };

    await createProduct(owner.agent, organization.id, baseProduct);

    const duplicateSku = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/products`)
      .send({ ...baseProduct, barcode: '2000000000024' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicateSku.body).error.message).toContain('SKU');

    const duplicateBarcode = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/products`)
      .send({ ...baseProduct, sku: 'BAN-002' })
      .expect(409);
    expect(apiErrorResponseSchema.parse(duplicateBarcode.body).error.code).toBe('CONFLICT');

    const invalidPrice = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/products`)
      .send({ ...baseProduct, sku: 'BAN-003', barcode: '2000000000031', costPrice: '-1' })
      .expect(400);
    expect(apiErrorResponseSchema.parse(invalidPrice.body).error.code).toBe('VALIDATION_ERROR');

    const foreign = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/products`)
      .send({
        ...baseProduct,
        sku: 'BAN-004',
        barcode: '2000000000048',
        categoryId: foreignCategory.id,
      })
      .expect(404);
    expect(apiErrorResponseSchema.parse(foreign.body).error.message).toBe('Category not found.');
  });

  it('looks products up by barcode and hides archived products', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      barcode: '2000000000017',
      categoryId: category.id,
    });

    const lookup = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/products/barcode/2000000000017`)
      .expect(200);
    expect(productEnvelopeSchema.parse(lookup.body).data.id).toBe(product.id);

    await owner.agent
      .get(`/api/v1/orgs/${organization.id}/products/barcode/9999999999999`)
      .expect(404);
    await owner.agent.get(`/api/v1/orgs/${organization.id}/products/barcode/no`).expect(404);

    await owner.agent.delete(`/api/v1/orgs/${organization.id}/products/${product.id}`).expect(204);

    const archived = await prisma.product.findUniqueOrThrow({
      where: { id: product.id },
      select: { status: true },
    });
    expect(archived.status).toBe('ARCHIVED');

    await owner.agent
      .get(`/api/v1/orgs/${organization.id}/products/barcode/2000000000017`)
      .expect(404);
  });

  it('updates products, filters the list, and archives them', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const produce = await createCategory(owner.agent, organization.id, 'Produce');
    const bakery = await createCategory(owner.agent, organization.id, 'Bakery');
    const bananas = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: produce.id,
    });
    await createProduct(owner.agent, organization.id, {
      name: 'Sourdough Bread',
      sku: 'BRD-001',
      categoryId: bakery.id,
    });

    const updated = await owner.agent
      .patch(`/api/v1/orgs/${organization.id}/products/${bananas.id}`)
      .send({
        name: 'Fair Trade Bananas',
        categoryId: bakery.id,
        sellingPrice: '0.89',
        reorderPoint: '4.5',
      })
      .expect(200);

    expect(productEnvelopeSchema.parse(updated.body).data).toMatchObject({
      name: 'Fair Trade Bananas',
      category: { id: bakery.id, name: 'Bakery' },
      sellingPrice: '0.8900',
      reorderPoint: '4.500',
    });

    const filtered = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/products?categoryId=${bakery.id}&q=banana`)
      .expect(200);
    const list = productsEnvelopeSchema.parse(filtered.body);
    expect(list.data).toHaveLength(1);
    expect(list.data[0]?.id).toBe(bananas.id);
    expect(list.meta).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });

    const empty = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/products?q=missing`)
      .expect(200);
    expect(productsEnvelopeSchema.parse(empty.body).data).toEqual([]);
  });

  it('enforces product permissions for cashiers', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      barcode: '2000000000017',
      categoryId: category.id,
    });
    await addMember(owner.agent, organization.id, cashier.email, 'cashier');

    await cashier.agent.get(`/api/v1/orgs/${organization.id}/products`).expect(200);
    await cashier.agent.get(`/api/v1/orgs/${organization.id}/products/${product.id}`).expect(200);
    await cashier.agent
      .get(`/api/v1/orgs/${organization.id}/products/barcode/2000000000017`)
      .expect(200);
    await cashier.agent.get(`/api/v1/orgs/${organization.id}/categories`).expect(200);

    await cashier.agent
      .post(`/api/v1/orgs/${organization.id}/categories`)
      .send({ name: 'Cashier Category' })
      .expect(403);
    await cashier.agent
      .post(`/api/v1/orgs/${organization.id}/products`)
      .send({
        name: 'Cashier Product',
        sku: 'CASH-001',
        categoryId: category.id,
        costPrice: '1',
        sellingPrice: '2',
      })
      .expect(403);
    await cashier.agent
      .patch(`/api/v1/orgs/${organization.id}/products/${product.id}`)
      .send({ name: 'Changed by cashier' })
      .expect(403);
    await cashier.agent
      .delete(`/api/v1/orgs/${organization.id}/products/${product.id}`)
      .expect(403);
  });

  it('isolates categories and products between organizations', async () => {
    const ownerA = await registerUser('owner-a@example.test', 'Owner A');
    const ownerB = await registerUser('owner-b@example.test', 'Owner B');
    await createOrganization(ownerA.agent, 'Alpha Market', 'alpha-market');
    const organizationB = await createOrganization(ownerB.agent, 'Beta Market', 'beta-market');
    const categoryB = await createCategory(ownerB.agent, organizationB.id, 'Beta Category');
    const productB = await createProduct(ownerB.agent, organizationB.id, {
      name: 'Beta Product',
      sku: 'BETA-001',
      barcode: '4000000000011',
      categoryId: categoryB.id,
    });

    for (const path of [
      `/api/v1/orgs/${organizationB.id}/categories`,
      `/api/v1/orgs/${organizationB.id}/categories/${categoryB.id}`,
      `/api/v1/orgs/${organizationB.id}/products`,
      `/api/v1/orgs/${organizationB.id}/products/${productB.id}`,
      `/api/v1/orgs/${organizationB.id}/products/barcode/4000000000011`,
    ]) {
      const response = await ownerA.agent.get(path).expect(404);
      expect(apiErrorResponseSchema.parse(response.body).error.code).toBe('NOT_FOUND');
      expect(JSON.stringify(response.body)).not.toContain('Beta');
    }

    await ownerA.agent
      .patch(`/api/v1/orgs/${organizationB.id}/products/${productB.id}`)
      .send({ name: 'Hijacked' })
      .expect(404);
    await ownerA.agent
      .delete(`/api/v1/orgs/${organizationB.id}/categories/${categoryB.id}`)
      .expect(404);

    await ownerB.agent.get(`/api/v1/orgs/${organizationB.id}/products/${productB.id}`).expect(200);
  });

  it('accepts unicode category and product names', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Épicerie');
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Café moulu',
      sku: 'CAFE-001',
      categoryId: category.id,
    });

    expect(category.name).toBe('Épicerie');
    expect(product.name).toBe('Café moulu');
  });
});
