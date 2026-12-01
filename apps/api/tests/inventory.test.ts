import {
  apiErrorResponseSchema,
  inventoryLevelsEnvelopeSchema,
  stockAdjustmentEnvelopeSchema,
  stockMovementsEnvelopeSchema,
} from '@retailflow/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import {
  createCategory,
  createOrganization,
  createProduct,
  getBranch,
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

async function adjustStock(
  agent: TestAgent,
  organizationId: string,
  input: {
    branchId: string;
    productId: string;
    quantityDelta: string;
    reason?:
      'STOCK_COUNT' | 'DAMAGE' | 'LOSS' | 'RECEIPT' | 'CUSTOMER_RETURN' | 'CORRECTION' | 'OTHER';
    note?: string;
  },
) {
  const response = await agent
    .post(`/api/v1/orgs/${organizationId}/inventory/adjustments`)
    .send({ reason: 'CORRECTION', ...input })
    .expect(201);

  return stockAdjustmentEnvelopeSchema.parse(response.body).data;
}

async function ledgerTotal(organizationId: string, branchId: string, productId: string) {
  const aggregate = await prisma.stockMovement.aggregate({
    where: { organizationId, branchId, productId },
    _sum: { quantityDelta: true },
  });

  return aggregate._sum.quantityDelta?.toFixed(3) ?? '0.000';
}

describe('inventory', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('provisions branch inventory when products and branches are created', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const main = await getBranch(owner.agent, organization.id, 'MAIN');

    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
      unit: 'KG',
      reorderPoint: '5.500',
    });

    let levels = await prisma.inventoryLevel.findMany({
      where: { organizationId: organization.id, productId: product.id },
      select: { branchId: true, quantity: true },
    });
    expect(levels).toHaveLength(1);
    expect(levels[0]).toMatchObject({ branchId: main.id });
    expect(levels[0]?.quantity.toFixed(3)).toBe('0.000');

    const north = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/branches`)
      .send({ name: 'Riverside North', code: 'NORTH' })
      .expect(201);
    const northId = (north.body as { data: { id: string } }).data.id;

    levels = await prisma.inventoryLevel.findMany({
      where: { organizationId: organization.id, productId: product.id },
      select: { branchId: true, quantity: true },
      orderBy: { branchId: 'asc' },
    });
    expect(levels).toHaveLength(2);
    expect(levels.map((level) => level.branchId).sort()).toEqual([main.id, northId].sort());

    const listed = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/inventory?productId=${product.id}`)
      .expect(200);
    const inventory = inventoryLevelsEnvelopeSchema.parse(listed.body);
    expect(inventory.data).toHaveLength(2);
    expect(inventory.data.every((level) => level.quantity === '0.000')).toBe(true);
    expect(inventory.data.every((level) => level.isLowStock)).toBe(true);
  });

  it('applies stock adjustments transactionally and records the ledger', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const main = await getBranch(owner.agent, organization.id, 'MAIN');
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
      unit: 'KG',
      reorderPoint: '5.500',
    });

    const result = await adjustStock(owner.agent, organization.id, {
      branchId: main.id,
      productId: product.id,
      quantityDelta: '40.125',
      reason: 'RECEIPT',
      note: 'Opening delivery',
    });

    expect(result.movement).toMatchObject({
      type: 'ADJUSTMENT',
      reason: 'RECEIPT',
      quantityDelta: '40.125',
      quantityAfter: '40.125',
      note: 'Opening delivery',
      branch: { id: main.id, code: 'MAIN' },
      product: { id: product.id, sku: 'BAN-001' },
      createdBy: { id: owner.id, displayName: 'Olivia Owner' },
    });
    expect(result.level).toMatchObject({
      quantity: '40.125',
      reorderPoint: '5.500',
      isLowStock: false,
    });

    const level = await prisma.inventoryLevel.findUniqueOrThrow({
      where: {
        organizationId_branchId_productId: {
          organizationId: organization.id,
          branchId: main.id,
          productId: product.id,
        },
      },
      select: { quantity: true },
    });
    expect(level.quantity.toFixed(3)).toBe('40.125');
    expect(await ledgerTotal(organization.id, main.id, product.id)).toBe('40.125');

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: organization.id, action: 'inventory.adjusted' },
      select: { targetId: true, metadata: true },
    });
    expect(audit.targetId).toBe(result.movement.id);
    expect(audit.metadata).toMatchObject({
      branchId: main.id,
      productId: product.id,
      quantityDelta: '40.125',
      quantityAfter: '40.125',
    });

    const movements = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/inventory/movements?productId=${product.id}`)
      .expect(200);
    const history = stockMovementsEnvelopeSchema.parse(movements.body);
    expect(history.data).toHaveLength(1);
    expect(history.data[0]).toEqual(result.movement);
  });

  it('rejects adjustments that would make stock negative without writing a ledger row', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const main = await getBranch(owner.agent, organization.id, 'MAIN');
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
    });

    await adjustStock(owner.agent, organization.id, {
      branchId: main.id,
      productId: product.id,
      quantityDelta: '5',
    });
    const auditCountBefore = await prisma.auditLog.count({
      where: { organizationId: organization.id, action: 'inventory.adjusted' },
    });

    const response = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/inventory/adjustments`)
      .send({
        branchId: main.id,
        productId: product.id,
        quantityDelta: '-8',
        reason: 'DAMAGE',
      })
      .expect(409);

    const error = apiErrorResponseSchema.parse(response.body).error;
    expect(error.code).toBe('CONFLICT');
    expect(error.details?.[0]).toMatchObject({
      field: 'quantityDelta',
      code: 'INSUFFICIENT_STOCK',
    });

    expect(await prisma.stockMovement.count({ where: { organizationId: organization.id } })).toBe(
      1,
    );
    expect(await ledgerTotal(organization.id, main.id, product.id)).toBe('5.000');
    expect(
      await prisma.auditLog.count({
        where: { organizationId: organization.id, action: 'inventory.adjusted' },
      }),
    ).toBe(auditCountBefore);

    const zeroed = await adjustStock(owner.agent, organization.id, {
      branchId: main.id,
      productId: product.id,
      quantityDelta: '-5',
    });
    expect(zeroed.level.quantity).toBe('0.000');
    expect(zeroed.movement.quantityAfter).toBe('0.000');
  });

  it('serializes concurrent adjustments for the same inventory row', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const main = await getBranch(owner.agent, organization.id, 'MAIN');
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
    });

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        owner.agent.post(`/api/v1/orgs/${organization.id}/inventory/adjustments`).send({
          branchId: main.id,
          productId: product.id,
          quantityDelta: '1',
          reason: 'CORRECTION',
        }),
      ),
    );

    expect(responses.every((response) => response.status === 201)).toBe(true);

    const level = await prisma.inventoryLevel.findUniqueOrThrow({
      where: {
        organizationId_branchId_productId: {
          organizationId: organization.id,
          branchId: main.id,
          productId: product.id,
        },
      },
      select: { quantity: true },
    });
    expect(level.quantity.toFixed(3)).toBe('10.000');
    expect(await ledgerTotal(organization.id, main.id, product.id)).toBe('10.000');

    const movements = await prisma.stockMovement.findMany({
      where: { organizationId: organization.id, branchId: main.id, productId: product.id },
      select: { quantityAfter: true },
    });
    expect(
      movements
        .map((movement) => movement.quantityAfter.toFixed(3))
        .sort((left, right) => Number(left) - Number(right)),
    ).toEqual(Array.from({ length: 10 }, (_, index) => `${index + 1}.000`));
  });

  it('reports low-stock levels per branch and respects filters', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const main = await getBranch(owner.agent, organization.id, 'MAIN');
    const northResponse = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/branches`)
      .send({ name: 'Riverside North', code: 'NORTH' })
      .expect(201);
    const northId = (northResponse.body as { data: { id: string } }).data.id;
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
      reorderPoint: '10',
    });

    await adjustStock(owner.agent, organization.id, {
      branchId: main.id,
      productId: product.id,
      quantityDelta: '15',
    });
    await adjustStock(owner.agent, organization.id, {
      branchId: northId,
      productId: product.id,
      quantityDelta: '2',
    });

    const lowStock = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/inventory/low-stock`)
      .expect(200);
    const alerts = inventoryLevelsEnvelopeSchema.parse(lowStock.body);
    expect(alerts.data).toHaveLength(1);
    expect(alerts.data[0]).toMatchObject({
      branch: { id: northId, code: 'NORTH' },
      product: { id: product.id, sku: 'BAN-001' },
      quantity: '2.000',
      reorderPoint: '10.000',
      isLowStock: true,
    });

    const filtered = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/inventory/low-stock?branchId=${main.id}`)
      .expect(200);
    expect(inventoryLevelsEnvelopeSchema.parse(filtered.body).data).toEqual([]);

    await owner.agent.delete(`/api/v1/orgs/${organization.id}/products/${product.id}`).expect(204);
    const afterArchive = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/inventory/low-stock`)
      .expect(200);
    expect(inventoryLevelsEnvelopeSchema.parse(afterArchive.body).data).toEqual([]);
  });

  it('filters movement history by branch, product, type, and date', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const main = await getBranch(owner.agent, organization.id, 'MAIN');
    const northResponse = await owner.agent
      .post(`/api/v1/orgs/${organization.id}/branches`)
      .send({ name: 'Riverside North', code: 'NORTH' })
      .expect(201);
    const northId = (northResponse.body as { data: { id: string } }).data.id;
    const bananas = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
    });
    const bread = await createProduct(owner.agent, organization.id, {
      name: 'Sourdough Bread',
      sku: 'BRD-001',
      categoryId: category.id,
    });

    await adjustStock(owner.agent, organization.id, {
      branchId: main.id,
      productId: bananas.id,
      quantityDelta: '5',
    });
    await adjustStock(owner.agent, organization.id, {
      branchId: northId,
      productId: bananas.id,
      quantityDelta: '3',
      reason: 'DAMAGE',
    });
    await adjustStock(owner.agent, organization.id, {
      branchId: main.id,
      productId: bread.id,
      quantityDelta: '7',
    });

    const mainOnly = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/inventory/movements?branchId=${main.id}`)
      .expect(200);
    expect(stockMovementsEnvelopeSchema.parse(mainOnly.body).data).toHaveLength(2);

    const bananasOnly = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/inventory/movements?productId=${bananas.id}`)
      .expect(200);
    expect(stockMovementsEnvelopeSchema.parse(bananasOnly.body).data).toHaveLength(2);

    const damage = await owner.agent
      .get(
        `/api/v1/orgs/${organization.id}/inventory/movements?productId=${bananas.id}&reason=DAMAGE`,
      )
      .expect(200);
    const damageHistory = stockMovementsEnvelopeSchema.parse(damage.body);
    expect(damageHistory.data).toHaveLength(1);
    expect(damageHistory.data[0]).toMatchObject({ reason: 'DAMAGE', quantityDelta: '3.000' });

    const future = await owner.agent
      .get(
        `/api/v1/orgs/${organization.id}/inventory/movements?from=${encodeURIComponent(
          new Date(Date.now() + 86_400_000).toISOString(),
        )}`,
      )
      .expect(200);
    expect(stockMovementsEnvelopeSchema.parse(future.body).data).toEqual([]);

    const paged = await owner.agent
      .get(`/api/v1/orgs/${organization.id}/inventory/movements?page=1&pageSize=2`)
      .expect(200);
    const page = stockMovementsEnvelopeSchema.parse(paged.body);
    expect(page.data).toHaveLength(2);
    expect(page.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
  });

  it('enforces inventory permissions and cross-organization isolation', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const manager = await registerUser('manager@example.test', 'Morgan Manager');
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    const outsider = await registerUser('outsider@example.test', 'Outsider User');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const main = await getBranch(owner.agent, organization.id, 'MAIN');
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
    });

    await addMember(owner.agent, organization.id, manager.email, 'manager');
    await addMember(owner.agent, organization.id, cashier.email, 'cashier');

    await manager.agent.get(`/api/v1/orgs/${organization.id}/inventory`).expect(200);
    await manager.agent.get(`/api/v1/orgs/${organization.id}/inventory/low-stock`).expect(200);
    await manager.agent.get(`/api/v1/orgs/${organization.id}/inventory/movements`).expect(200);
    await adjustStock(manager.agent, organization.id, {
      branchId: main.id,
      productId: product.id,
      quantityDelta: '1',
    });

    await cashier.agent.get(`/api/v1/orgs/${organization.id}/inventory`).expect(200);
    await cashier.agent.get(`/api/v1/orgs/${organization.id}/inventory/movements`).expect(200);
    await cashier.agent
      .post(`/api/v1/orgs/${organization.id}/inventory/adjustments`)
      .send({
        branchId: main.id,
        productId: product.id,
        quantityDelta: '1',
        reason: 'CORRECTION',
      })
      .expect(403);

    await outsider.agent.get(`/api/v1/orgs/${organization.id}/inventory`).expect(404);

    const otherOwner = await registerUser('other@example.test', 'Other Owner');
    const otherOrganization = await createOrganization(
      otherOwner.agent,
      'Summit Outdoors',
      'summit-outdoors',
    );
    const otherCategory = await createCategory(otherOwner.agent, otherOrganization.id, 'Camping');
    const otherMain = await getBranch(otherOwner.agent, otherOrganization.id, 'MAIN');
    const otherProduct = await createProduct(otherOwner.agent, otherOrganization.id, {
      name: 'Trail Backpack',
      sku: 'PACK-040',
      categoryId: otherCategory.id,
    });

    await owner.agent.get(`/api/v1/orgs/${otherOrganization.id}/inventory`).expect(404);
    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/inventory/adjustments`)
      .send({
        branchId: otherMain.id,
        productId: otherProduct.id,
        quantityDelta: '1',
        reason: 'CORRECTION',
      })
      .expect(404);
    await owner.agent
      .post(`/api/v1/orgs/${organization.id}/inventory/adjustments`)
      .send({
        branchId: main.id,
        productId: otherProduct.id,
        quantityDelta: '1',
        reason: 'CORRECTION',
      })
      .expect(404);
  });

  it('keeps inventory levels equal to the stock ledger and protects history', async () => {
    const owner = await registerUser('owner@example.test', 'Olivia Owner');
    const organization = await createOrganization(
      owner.agent,
      'Riverside Market',
      'riverside-market',
    );
    const category = await createCategory(owner.agent, organization.id, 'Produce');
    const main = await getBranch(owner.agent, organization.id, 'MAIN');
    const product = await createProduct(owner.agent, organization.id, {
      name: 'Organic Bananas',
      sku: 'BAN-001',
      categoryId: category.id,
    });

    await adjustStock(owner.agent, organization.id, {
      branchId: main.id,
      productId: product.id,
      quantityDelta: '12.5',
    });
    await adjustStock(owner.agent, organization.id, {
      branchId: main.id,
      productId: product.id,
      quantityDelta: '-2.25',
    });

    const inconsistent = await prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS "count"
      FROM "inventory_levels" AS level
      WHERE level."quantity" <> COALESCE(
        (
          SELECT SUM(movement."quantity_delta")
          FROM "stock_movements" AS movement
          WHERE movement."organization_id" = level."organization_id"
            AND movement."branch_id" = level."branch_id"
            AND movement."product_id" = level."product_id"
        ),
        0
      )
    `;
    expect(inconsistent[0]?.count).toBe(0);

    const movement = await prisma.stockMovement.findFirstOrThrow({
      where: { organizationId: organization.id },
      select: { id: true },
    });

    await expect(
      prisma.stockMovement.update({
        where: { id: movement.id },
        data: { note: 'tampered' },
      }),
    ).rejects.toThrow(/stock_movements are append-only/);
    await expect(prisma.stockMovement.delete({ where: { id: movement.id } })).rejects.toThrow(
      /stock_movements are append-only/,
    );

    await expect(
      prisma.stockMovement.create({
        data: {
          organizationId: organization.id,
          branchId: main.id,
          productId: product.id,
          type: 'ADJUSTMENT',
          reason: 'CORRECTION',
          quantityDelta: '-1000',
          createdByUserId: owner.id,
        },
      }),
    ).rejects.toThrow();
  });
});
