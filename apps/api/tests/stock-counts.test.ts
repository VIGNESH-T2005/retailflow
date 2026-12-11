import {
  apiErrorResponseSchema,
  stockCountEnvelopeSchema,
  stockCountsEnvelopeSchema,
  type CreateStockCountRequest,
  type SaveStockCountCountsRequest,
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

interface StoreFixture {
  owner: Awaited<ReturnType<typeof registerUser>>;
  organizationId: string;
  mainId: string;
  northId: string;
  categoryId: string;
  productId: string;
  secondProductId: string;
}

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

async function seedStock(
  agent: TestAgent,
  organizationId: string,
  branchId: string,
  productId: string,
  quantityDelta: string,
): Promise<void> {
  await agent
    .post(`/api/v1/orgs/${organizationId}/inventory/adjustments`)
    .send({ branchId, productId, quantityDelta, reason: 'RECEIPT' })
    .expect(201);
}

async function createStoreFixture(): Promise<StoreFixture> {
  const owner = await registerUser('owner@example.test', 'Olivia Owner');
  const organization = await createOrganization(
    owner.agent,
    'Riverside Market',
    'riverside-market',
  );
  const category = await createCategory(owner.agent, organization.id, 'Produce');
  const main = await getBranch(owner.agent, organization.id, 'MAIN');

  await owner.agent
    .post(`/api/v1/orgs/${organization.id}/branches`)
    .send({ name: 'Riverside North', code: 'NORTH' })
    .expect(201);
  const north = await getBranch(owner.agent, organization.id, 'NORTH');

  const product = await createProduct(owner.agent, organization.id, {
    name: 'Organic Bananas',
    sku: 'BAN-001',
    categoryId: category.id,
    unit: 'KG',
    reorderPoint: '5.500',
  });
  const secondProduct = await createProduct(owner.agent, organization.id, {
    name: 'Butter Croissant',
    sku: 'CRS-001',
    categoryId: category.id,
    unit: 'EACH',
  });

  return {
    owner,
    organizationId: organization.id,
    mainId: main.id,
    northId: north.id,
    categoryId: category.id,
    productId: product.id,
    secondProductId: secondProduct.id,
  };
}

function countBody(
  store: StoreFixture,
  productIds: string[] = [store.productId],
  branchId: string = store.mainId,
): CreateStockCountRequest {
  return {
    branchId,
    note: 'Monthly physical count',
    productIds,
  };
}

async function createCount(
  store: StoreFixture,
  body: CreateStockCountRequest,
  idempotencyKey: string = crypto.randomUUID(),
) {
  const response = await store.owner.agent
    .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(201);

  return {
    stockCount: stockCountEnvelopeSchema.parse(response.body).data,
    headers: response.headers,
  };
}

async function saveCounts(
  store: StoreFixture,
  stockCountId: string,
  input: SaveStockCountCountsRequest,
) {
  const response = await store.owner.agent
    .patch(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCountId}/counts`)
    .send(input)
    .expect(200);

  return stockCountEnvelopeSchema.parse(response.body).data;
}

async function getLevel(organizationId: string, branchId: string, productId: string) {
  const level = await prisma.inventoryLevel.findUniqueOrThrow({
    where: {
      organizationId_branchId_productId: { organizationId, branchId, productId },
    },
    select: { quantity: true },
  });

  return level.quantity.toFixed(3);
}

describe('stock counts', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('creates a numbered draft that snapshots expected quantities without moving stock', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );

    const { stockCount, headers } = await createCount(store, countBody(store));

    expect(headers.location).toBe(
      `/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}`,
    );
    expect(stockCount).toMatchObject({
      countNumber: 'SC-000001',
      status: 'DRAFT',
      note: 'Monthly physical count',
      branch: { id: store.mainId, code: 'MAIN' },
      itemCount: 1,
      countedItemCount: 0,
      varianceItemCount: 0,
      netVarianceQuantity: '0.000',
      createdBy: { id: store.owner.id, displayName: 'Olivia Owner' },
      postedBy: null,
      cancelledBy: null,
      postedAt: null,
      cancelledAt: null,
      items: [
        {
          productId: store.productId,
          name: 'Organic Bananas',
          sku: 'BAN-001',
          unit: 'KG',
          expectedQuantity: '10.000',
          countedQuantity: null,
          varianceQuantity: null,
        },
      ],
    });

    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('10.000');
    expect(
      await prisma.stockMovement.count({
        where: { organizationId: store.organizationId, stockCountId: stockCount.id },
      }),
    ).toBe(0);

    const audit = await prisma.auditLog.findFirst({
      where: { organizationId: store.organizationId, action: 'stock_count.created' },
    });
    expect(audit?.targetId).toBe(stockCount.id);
  });

  it('replays a matching idempotency key and rejects a different payload', async () => {
    const store = await createStoreFixture();
    const idempotencyKey = 'stock-count-idempotency-0001';
    const body = countBody(store);

    const first = await createCount(store, body, idempotencyKey);
    const replay = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', idempotencyKey)
      .send(body)
      .expect(200);

    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(stockCountEnvelopeSchema.parse(replay.body).data.id).toBe(first.stockCount.id);
    expect(await prisma.stockCount.count({ where: { organizationId: store.organizationId } })).toBe(
      1,
    );

    const conflict = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', idempotencyKey)
      .send(countBody(store, [store.secondProductId]))
      .expect(409);
    expect(apiErrorResponseSchema.parse(conflict.body).error.code).toBe('CONFLICT');
  });

  it('saves counted quantities while the count is a draft', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const { stockCount } = await createCount(store, countBody(store));
    const item = stockCount.items[0];
    if (!item) {
      throw new Error('Expected a stock count item.');
    }

    const saved = await saveCounts(store, stockCount.id, {
      items: [{ itemId: item.id, countedQuantity: '8.500' }],
    });

    expect(saved).toMatchObject({
      status: 'DRAFT',
      countedItemCount: 1,
      varianceItemCount: 1,
      netVarianceQuantity: '-1.500',
    });
    expect(saved.items[0]).toMatchObject({
      expectedQuantity: '10.000',
      countedQuantity: '8.500',
      varianceQuantity: '-1.500',
    });
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('10.000');
    expect(
      await prisma.stockMovement.count({
        where: { organizationId: store.organizationId, stockCountId: stockCount.id },
      }),
    ).toBe(0);

    const cleared = await saveCounts(store, stockCount.id, {
      items: [{ itemId: item.id, countedQuantity: null }],
    });
    expect(cleared).toMatchObject({
      countedItemCount: 0,
      varianceItemCount: 0,
      netVarianceQuantity: '0.000',
    });
    expect(cleared.items[0]?.countedQuantity).toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: { organizationId: store.organizationId, action: 'stock_count.counts_saved' },
    });
    expect(audit?.targetId).toBe(stockCount.id);
  });

  it('posts counted differences as stock-count adjustments', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.secondProductId,
      '3.000',
    );
    const { stockCount } = await createCount(
      store,
      countBody(store, [store.productId, store.secondProductId]),
    );

    const bananaItem = stockCount.items.find((item) => item.productId === store.productId);
    const croissantItem = stockCount.items.find((item) => item.productId === store.secondProductId);
    if (!bananaItem || !croissantItem) {
      throw new Error('Expected both stock count items.');
    }

    await saveCounts(store, stockCount.id, {
      items: [
        { itemId: bananaItem.id, countedQuantity: '8.500' },
        { itemId: croissantItem.id, countedQuantity: '3.000' },
      ],
    });

    const postedResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/post`)
      .expect(200);
    const posted = stockCountEnvelopeSchema.parse(postedResponse.body).data;

    expect(posted).toMatchObject({
      status: 'POSTED',
      postedBy: { id: store.owner.id, displayName: 'Olivia Owner' },
      countedItemCount: 2,
      varianceItemCount: 1,
      netVarianceQuantity: '-1.500',
    });
    expect(posted.postedAt).not.toBeNull();
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('8.500');
    expect(await getLevel(store.organizationId, store.mainId, store.secondProductId)).toBe('3.000');

    const movements = await prisma.stockMovement.findMany({
      where: { organizationId: store.organizationId, stockCountId: stockCount.id },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      type: 'ADJUSTMENT',
      reason: 'STOCK_COUNT',
      productId: store.productId,
      stockCountItemId: bananaItem.id,
    });
    expect(movements[0]?.quantityDelta.toFixed(3)).toBe('-1.500');
    expect(movements[0]?.quantityAfter.toFixed(3)).toBe('8.500');
    expect(movements[0]?.note).toContain('SC-000001');

    const repeat = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/post`)
      .expect(409);
    expect(apiErrorResponseSchema.parse(repeat.body).error.code).toBe('CONFLICT');
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('8.500');

    const saveAfterPost = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/counts`)
      .send({ items: [{ itemId: bananaItem.id, countedQuantity: '9.000' }] })
      .expect(409);
    expect(apiErrorResponseSchema.parse(saveAfterPost.body).error.code).toBe('CONFLICT');
  });

  it('refuses to post until every line has been counted', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const { stockCount } = await createCount(
      store,
      countBody(store, [store.productId, store.secondProductId]),
    );

    const bananaItem = stockCount.items.find((item) => item.productId === store.productId);
    if (!bananaItem) {
      throw new Error('Expected the banana count item.');
    }

    await saveCounts(store, stockCount.id, {
      items: [{ itemId: bananaItem.id, countedQuantity: '10.000' }],
    });

    const response = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/post`)
      .expect(409);
    const error = apiErrorResponseSchema.parse(response.body).error;
    expect(error.code).toBe('CONFLICT');
    expect(error.details?.some((detail) => detail.code === 'COUNT_REQUIRED')).toBe(true);

    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('10.000');
    expect(
      await prisma.stockMovement.count({
        where: { organizationId: store.organizationId, stockCountId: stockCount.id },
      }),
    ).toBe(0);

    const detail = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}`)
      .expect(200);
    expect(stockCountEnvelopeSchema.parse(detail.body).data.status).toBe('DRAFT');
  });

  it('rejects posting when stock moved after the count was started', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const { stockCount } = await createCount(store, countBody(store));
    const item = stockCount.items[0];
    if (!item) {
      throw new Error('Expected a stock count item.');
    }

    await saveCounts(store, stockCount.id, {
      items: [{ itemId: item.id, countedQuantity: '9.000' }],
    });
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '1.000',
    );

    const response = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/post`)
      .expect(409);
    const error = apiErrorResponseSchema.parse(response.body).error;
    expect(error.code).toBe('CONFLICT');
    expect(error.details?.[0]?.code).toBe('STALE_COUNT');

    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('11.000');
    expect(
      await prisma.stockMovement.count({
        where: { organizationId: store.organizationId, stockCountId: stockCount.id },
      }),
    ).toBe(0);
  });

  it('cancels only drafts and never moves stock', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const { stockCount } = await createCount(store, countBody(store));
    const item = stockCount.items[0];
    if (!item) {
      throw new Error('Expected a stock count item.');
    }

    await saveCounts(store, stockCount.id, {
      items: [{ itemId: item.id, countedQuantity: '7.000' }],
    });

    const cancelledResponse = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/cancel`)
      .expect(200);
    const cancelled = stockCountEnvelopeSchema.parse(cancelledResponse.body).data;

    expect(cancelled).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: { id: store.owner.id },
    });
    expect(cancelled.cancelledAt).not.toBeNull();
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('10.000');

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/cancel`)
      .expect(409);
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/post`)
      .expect(409);

    const second = await createCount(store, countBody(store));
    await saveCounts(store, second.stockCount.id, {
      items: [
        {
          itemId: second.stockCount.items[0]?.id ?? '',
          countedQuantity: '10.000',
        },
      ],
    });
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${second.stockCount.id}/post`)
      .expect(200);
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${second.stockCount.id}/cancel`)
      .expect(409);
  });

  it('validates branches, products, quantities, and count lines', async () => {
    const store = await createStoreFixture();
    const { stockCount } = await createCount(store, countBody(store));
    const item = stockCount.items[0];
    if (!item) {
      throw new Error('Expected a stock count item.');
    }

    const unknownBranch = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', 'validation-unknown-branch')
      .send(countBody(store, [store.productId], crypto.randomUUID()))
      .expect(404);
    expect(apiErrorResponseSchema.parse(unknownBranch.body).error.code).toBe('NOT_FOUND');

    const unknownProduct = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', 'validation-unknown-product')
      .send(countBody(store, [crypto.randomUUID()]))
      .expect(404);
    expect(apiErrorResponseSchema.parse(unknownProduct.body).error.code).toBe('NOT_FOUND');

    const duplicateProduct = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', 'validation-duplicate-product')
      .send(countBody(store, [store.productId, store.productId]))
      .expect(400);
    expect(apiErrorResponseSchema.parse(duplicateProduct.body).error.code).toBe('VALIDATION_ERROR');

    const emptyProducts = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', 'validation-empty-products')
      .send(countBody(store, []))
      .expect(400);
    expect(apiErrorResponseSchema.parse(emptyProducts.body).error.code).toBe('VALIDATION_ERROR');

    const missingIdempotency = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .send(countBody(store))
      .expect(400);
    expect(apiErrorResponseSchema.parse(missingIdempotency.body).error.code).toBe(
      'VALIDATION_ERROR',
    );

    const negativeCount = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/counts`)
      .send({ items: [{ itemId: item.id, countedQuantity: '-1' }] })
      .expect(400);
    expect(apiErrorResponseSchema.parse(negativeCount.body).error.code).toBe('VALIDATION_ERROR');

    const duplicateLine = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/counts`)
      .send({
        items: [
          { itemId: item.id, countedQuantity: '1' },
          { itemId: item.id, countedQuantity: '2' },
        ],
      })
      .expect(400);
    expect(apiErrorResponseSchema.parse(duplicateLine.body).error.code).toBe('VALIDATION_ERROR');

    const unknownLine = await store.owner.agent
      .patch(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/counts`)
      .send({ items: [{ itemId: crypto.randomUUID(), countedQuantity: '1' }] })
      .expect(400);
    const unknownLineError = apiErrorResponseSchema.parse(unknownLine.body).error;
    expect(unknownLineError.details?.[0]?.code).toBe('ITEM_NOT_FOUND');

    await prisma.branch.update({ where: { id: store.mainId }, data: { isActive: false } });
    const inactiveBranch = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', 'validation-inactive-branch')
      .send(countBody(store))
      .expect(409);
    expect(apiErrorResponseSchema.parse(inactiveBranch.body).error.code).toBe('CONFLICT');
  });

  it('lists stock counts with status, branch, text, and page filters', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const first = await createCount(store, countBody(store));
    const second = await createCount(store, countBody(store));

    const secondItem = second.stockCount.items[0];
    if (!secondItem) {
      throw new Error('Expected a stock count item.');
    }
    await saveCounts(store, second.stockCount.id, {
      items: [{ itemId: secondItem.id, countedQuantity: '10.000' }],
    });
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${second.stockCount.id}/post`)
      .expect(200);

    const drafts = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/stock-counts?status=DRAFT`)
      .expect(200);
    const draftList = stockCountsEnvelopeSchema.parse(drafts.body);
    expect(draftList.data.map((entry) => entry.id)).toEqual([first.stockCount.id]);
    expect(draftList.meta).toMatchObject({ page: 1, pageSize: 20, total: 1 });

    const posted = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/stock-counts?status=POSTED`)
      .expect(200);
    expect(stockCountsEnvelopeSchema.parse(posted.body).data.map((entry) => entry.id)).toEqual([
      second.stockCount.id,
    ]);

    const byBranch = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/stock-counts?branchId=${store.mainId}`)
      .expect(200);
    expect(stockCountsEnvelopeSchema.parse(byBranch.body).meta.total).toBe(2);

    const noneAtNorth = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/stock-counts?branchId=${store.northId}`)
      .expect(200);
    expect(stockCountsEnvelopeSchema.parse(noneAtNorth.body).data).toHaveLength(0);

    const byNumber = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/stock-counts?q=SC-000002`)
      .expect(200);
    expect(stockCountsEnvelopeSchema.parse(byNumber.body).data.map((entry) => entry.id)).toEqual([
      second.stockCount.id,
    ]);

    const paged = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/stock-counts?page=2&pageSize=1`)
      .expect(200);
    const pagedList = stockCountsEnvelopeSchema.parse(paged.body);
    expect(pagedList.data).toHaveLength(1);
    expect(pagedList.meta).toMatchObject({ page: 2, pageSize: 1, total: 2 });
  });

  it('isolates stock counts between organizations', async () => {
    const store = await createStoreFixture();
    const { stockCount } = await createCount(store, countBody(store));

    const outsider = await registerUser('owner@other.test', 'Owen Other');
    const otherOrganization = await createOrganization(
      outsider.agent,
      'Other Market',
      'other-market',
    );

    const list = await outsider.agent
      .get(`/api/v1/orgs/${otherOrganization.id}/stock-counts`)
      .expect(200);
    expect(stockCountsEnvelopeSchema.parse(list.body).data).toHaveLength(0);

    await outsider.agent
      .get(`/api/v1/orgs/${otherOrganization.id}/stock-counts/${stockCount.id}`)
      .expect(404);
    await outsider.agent
      .post(`/api/v1/orgs/${otherOrganization.id}/stock-counts/${stockCount.id}/cancel`)
      .expect(404);
  });

  it('enforces inventory permissions for stock count actions', async () => {
    const store = await createStoreFixture();
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    const manager = await registerUser('manager@example.test', 'Morgan Manager');
    await addMember(store.owner.agent, store.organizationId, manager.email, 'manager');

    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/stock-counts`).expect(200);

    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', 'cashier-count-0001')
      .send(countBody(store))
      .expect(403);

    const managerResponse = await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts`)
      .set('Idempotency-Key', 'manager-count-0001')
      .send(countBody(store))
      .expect(201);
    const stockCount = stockCountEnvelopeSchema.parse(managerResponse.body).data;
    const item = stockCount.items[0];
    if (!item) {
      throw new Error('Expected a stock count item.');
    }

    await cashier.agent
      .patch(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/counts`)
      .send({ items: [{ itemId: item.id, countedQuantity: '1.000' }] })
      .expect(403);

    await manager.agent
      .patch(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/counts`)
      .send({ items: [{ itemId: item.id, countedQuantity: '2.000' }] })
      .expect(200);

    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/post`)
      .expect(403);
    await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/post`)
      .expect(200);
  });

  it('enforces append-only and state guards in the database', async () => {
    const store = await createStoreFixture();
    const { stockCount } = await createCount(store, countBody(store));
    const item = stockCount.items[0];
    if (!item) {
      throw new Error('Expected a stock count item.');
    }

    await saveCounts(store, stockCount.id, {
      items: [{ itemId: item.id, countedQuantity: '12.000' }],
    });
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/stock-counts/${stockCount.id}/post`)
      .expect(200);

    await expect(
      prisma.stockCountItem.update({
        where: { organizationId_id: { organizationId: store.organizationId, id: item.id } },
        data: { countedQuantity: '13.000' },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.stockCount.update({
        where: { organizationId_id: { organizationId: store.organizationId, id: stockCount.id } },
        data: { status: 'DRAFT' },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.stockCountItem.delete({
        where: { organizationId_id: { organizationId: store.organizationId, id: item.id } },
      }),
    ).rejects.toThrow();
  });
});
