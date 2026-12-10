import {
  apiErrorResponseSchema,
  stockTransferEnvelopeSchema,
  stockTransfersEnvelopeSchema,
  type CreateStockTransferRequest,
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

  return {
    owner,
    organizationId: organization.id,
    mainId: main.id,
    northId: north.id,
    categoryId: category.id,
    productId: product.id,
  };
}

function transferBody(
  store: Pick<StoreFixture, 'mainId' | 'northId' | 'productId'>,
  quantity = '4.000',
): CreateStockTransferRequest {
  return {
    fromBranchId: store.mainId,
    toBranchId: store.northId,
    note: 'Weekly replenishment',
    items: [{ productId: store.productId, quantity }],
  };
}

async function createTransfer(
  store: StoreFixture,
  body: CreateStockTransferRequest,
  idempotencyKey: string = crypto.randomUUID(),
) {
  const response = await store.owner.agent
    .post(`/api/v1/orgs/${store.organizationId}/transfers`)
    .set('Idempotency-Key', idempotencyKey)
    .send(body)
    .expect(201);

  return {
    transfer: stockTransferEnvelopeSchema.parse(response.body).data,
    headers: response.headers,
  };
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

describe('stock transfers', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('creates a numbered draft without moving stock', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );

    const { transfer, headers } = await createTransfer(store, transferBody(store));

    expect(headers.location).toBe(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}`);
    expect(transfer).toMatchObject({
      transferNumber: 'TR-000001',
      status: 'DRAFT',
      note: 'Weekly replenishment',
      fromBranch: { id: store.mainId, code: 'MAIN' },
      toBranch: { id: store.northId, code: 'NORTH' },
      itemCount: 1,
      totalQuantity: '4.000',
      createdBy: { id: store.owner.id, displayName: 'Olivia Owner' },
      dispatchedBy: null,
      receivedBy: null,
      cancelledBy: null,
      dispatchedAt: null,
      receivedAt: null,
      cancelledAt: null,
      items: [
        {
          productId: store.productId,
          name: 'Organic Bananas',
          sku: 'BAN-001',
          unit: 'KG',
          quantity: '4.000',
        },
      ],
    });

    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('10.000');
    expect(await getLevel(store.organizationId, store.northId, store.productId)).toBe('0.000');

    const movements = await prisma.stockMovement.count({
      where: { organizationId: store.organizationId, stockTransferId: transfer.id },
    });
    expect(movements).toBe(0);

    const audit = await prisma.auditLog.findFirst({
      where: { organizationId: store.organizationId, action: 'stock_transfer.created' },
    });
    expect(audit?.targetId).toBe(transfer.id);
  });

  it('replays a matching idempotency key and rejects a different payload', async () => {
    const store = await createStoreFixture();
    const idempotencyKey = 'transfer-idempotency-0001';
    const body = transferBody(store);

    const first = await createTransfer(store, body, idempotencyKey);
    const replay = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', idempotencyKey)
      .send(body)
      .expect(200);

    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(stockTransferEnvelopeSchema.parse(replay.body).data.id).toBe(first.transfer.id);
    expect(
      await prisma.stockTransfer.count({ where: { organizationId: store.organizationId } }),
    ).toBe(1);

    const conflict = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', idempotencyKey)
      .send(transferBody(store, '5.000'))
      .expect(409);
    expect(apiErrorResponseSchema.parse(conflict.body).error.code).toBe('CONFLICT');
  });

  it('dispatches once and decrements the source stock', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const { transfer } = await createTransfer(store, transferBody(store));

    const dispatched = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/dispatch`)
      .expect(200);
    const dispatchedTransfer = stockTransferEnvelopeSchema.parse(dispatched.body).data;

    expect(dispatchedTransfer).toMatchObject({
      status: 'DISPATCHED',
      dispatchedBy: { id: store.owner.id, displayName: 'Olivia Owner' },
    });
    expect(dispatchedTransfer.dispatchedAt).not.toBeNull();
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('6.000');
    expect(await getLevel(store.organizationId, store.northId, store.productId)).toBe('0.000');

    const movement = await prisma.stockMovement.findFirstOrThrow({
      where: { organizationId: store.organizationId, stockTransferId: transfer.id },
    });
    expect(movement.type).toBe('TRANSFER_OUT');
    expect(movement.quantityDelta.toFixed(3)).toBe('-4.000');
    expect(movement.quantityAfter.toFixed(3)).toBe('6.000');
    expect(movement.note).toContain('TR-000001');
    expect(movement.note).toContain('NORTH');

    const repeat = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/dispatch`)
      .expect(409);
    expect(apiErrorResponseSchema.parse(repeat.body).error.code).toBe('CONFLICT');
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('6.000');
  });

  it('blocks dispatch when the source branch lacks stock', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '3.000',
    );
    const { transfer } = await createTransfer(store, transferBody(store, '5.000'));

    const response = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/dispatch`)
      .expect(409);
    const error = apiErrorResponseSchema.parse(response.body).error;
    expect(error.code).toBe('CONFLICT');
    expect(error.details?.[0]?.code).toBe('INSUFFICIENT_STOCK');

    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('3.000');
    expect(
      await prisma.stockMovement.count({
        where: { organizationId: store.organizationId, stockTransferId: transfer.id },
      }),
    ).toBe(0);

    const detail = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}`)
      .expect(200);
    expect(stockTransferEnvelopeSchema.parse(detail.body).data.status).toBe('DRAFT');
  });

  it('receives a dispatched transfer exactly once', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const { transfer } = await createTransfer(store, transferBody(store));

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/dispatch`)
      .expect(200);

    const received = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/receive`)
      .expect(200);
    const receivedTransfer = stockTransferEnvelopeSchema.parse(received.body).data;

    expect(receivedTransfer).toMatchObject({
      status: 'RECEIVED',
      receivedBy: { id: store.owner.id, displayName: 'Olivia Owner' },
    });
    expect(receivedTransfer.receivedAt).not.toBeNull();
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('6.000');
    expect(await getLevel(store.organizationId, store.northId, store.productId)).toBe('4.000');

    const movement = await prisma.stockMovement.findFirstOrThrow({
      where: {
        organizationId: store.organizationId,
        stockTransferId: transfer.id,
        type: 'TRANSFER_IN',
      },
    });
    expect(movement.quantityDelta.toFixed(3)).toBe('4.000');
    expect(movement.quantityAfter.toFixed(3)).toBe('4.000');
    expect(movement.note).toContain('MAIN');

    const repeat = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/receive`)
      .expect(409);
    expect(apiErrorResponseSchema.parse(repeat.body).error.code).toBe('CONFLICT');
    expect(await getLevel(store.organizationId, store.northId, store.productId)).toBe('4.000');
  });

  it('rejects receiving a draft and cancels only drafts', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const { transfer } = await createTransfer(store, transferBody(store));

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/receive`)
      .expect(409);

    const cancelled = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/cancel`)
      .expect(200);
    const cancelledTransfer = stockTransferEnvelopeSchema.parse(cancelled.body).data;
    expect(cancelledTransfer).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: { id: store.owner.id },
    });
    expect(cancelledTransfer.cancelledAt).not.toBeNull();
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('10.000');

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/cancel`)
      .expect(409);
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/dispatch`)
      .expect(409);

    const second = await createTransfer(store, transferBody(store, '2.000'));
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${second.transfer.id}/dispatch`)
      .expect(200);
    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${second.transfer.id}/cancel`)
      .expect(409);
  });

  it('validates branches, products, and item quantities', async () => {
    const store = await createStoreFixture();

    const sameBranch = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', 'validation-same-branch')
      .send({ ...transferBody(store), toBranchId: store.mainId })
      .expect(400);
    expect(apiErrorResponseSchema.parse(sameBranch.body).error.code).toBe('VALIDATION_ERROR');

    const duplicateProduct = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', 'validation-duplicate')
      .send({
        ...transferBody(store),
        items: [
          { productId: store.productId, quantity: '1' },
          { productId: store.productId, quantity: '2' },
        ],
      })
      .expect(400);
    expect(apiErrorResponseSchema.parse(duplicateProduct.body).error.code).toBe('VALIDATION_ERROR');

    const zeroQuantity = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', 'validation-zero')
      .send(transferBody(store, '0.000'))
      .expect(400);
    expect(apiErrorResponseSchema.parse(zeroQuantity.body).error.code).toBe('VALIDATION_ERROR');

    const missingIdempotency = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .send(transferBody(store))
      .expect(400);
    expect(apiErrorResponseSchema.parse(missingIdempotency.body).error.code).toBe(
      'VALIDATION_ERROR',
    );

    const unknownProduct = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', 'validation-unknown-product')
      .send({
        ...transferBody(store),
        items: [{ productId: crypto.randomUUID(), quantity: '1' }],
      })
      .expect(404);
    expect(apiErrorResponseSchema.parse(unknownProduct.body).error.code).toBe('NOT_FOUND');

    await prisma.branch.update({
      where: { id: store.northId },
      data: { isActive: false },
    });
    const inactiveDestination = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', 'validation-inactive-branch')
      .send(transferBody(store))
      .expect(409);
    expect(apiErrorResponseSchema.parse(inactiveDestination.body).error.code).toBe('CONFLICT');
  });

  it('blocks dispatch when a branch is deactivated after drafting', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const { transfer } = await createTransfer(store, transferBody(store));

    await prisma.branch.update({ where: { id: store.mainId }, data: { isActive: false } });

    const response = await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/dispatch`)
      .expect(409);
    expect(apiErrorResponseSchema.parse(response.body).error.code).toBe('CONFLICT');
    expect(await getLevel(store.organizationId, store.mainId, store.productId)).toBe('10.000');
  });

  it('isolates transfers between organizations', async () => {
    const store = await createStoreFixture();
    const { transfer } = await createTransfer(store, transferBody(store));

    const outsider = await registerUser('owner@other.test', 'Owen Other');
    const otherOrganization = await createOrganization(
      outsider.agent,
      'Other Market',
      'other-market',
    );

    const list = await outsider.agent
      .get(`/api/v1/orgs/${otherOrganization.id}/transfers`)
      .expect(200);
    expect(stockTransfersEnvelopeSchema.parse(list.body).data).toHaveLength(0);

    await outsider.agent
      .get(`/api/v1/orgs/${otherOrganization.id}/transfers/${transfer.id}`)
      .expect(404);
    await outsider.agent
      .post(`/api/v1/orgs/${otherOrganization.id}/transfers/${transfer.id}/dispatch`)
      .expect(404);
    await outsider.agent
      .post(`/api/v1/orgs/${otherOrganization.id}/transfers/${transfer.id}/cancel`)
      .expect(404);
  });

  it('lists transfers with status, branch, and text filters', async () => {
    const store = await createStoreFixture();
    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );
    const first = await createTransfer(store, transferBody(store, '1.000'));
    const second = await createTransfer(store, transferBody(store, '2.000'));

    await store.owner.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${second.transfer.id}/dispatch`)
      .expect(200);

    const drafts = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/transfers?status=DRAFT`)
      .expect(200);
    const draftList = stockTransfersEnvelopeSchema.parse(drafts.body);
    expect(draftList.data.map((entry) => entry.id)).toEqual([first.transfer.id]);
    expect(draftList.meta).toMatchObject({ page: 1, pageSize: 20, total: 1 });

    const byBranch = await store.owner.agent
      .get(
        `/api/v1/orgs/${store.organizationId}/transfers?branchId=${store.northId}&status=DISPATCHED`,
      )
      .expect(200);
    expect(stockTransfersEnvelopeSchema.parse(byBranch.body).data.map((entry) => entry.id)).toEqual(
      [second.transfer.id],
    );

    const byNumber = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/transfers?q=TR-000002`)
      .expect(200);
    expect(stockTransfersEnvelopeSchema.parse(byNumber.body).data.map((entry) => entry.id)).toEqual(
      [second.transfer.id],
    );

    const paged = await store.owner.agent
      .get(`/api/v1/orgs/${store.organizationId}/transfers?page=2&pageSize=1`)
      .expect(200);
    const pagedList = stockTransfersEnvelopeSchema.parse(paged.body);
    expect(pagedList.data).toHaveLength(1);
    expect(pagedList.meta).toMatchObject({ page: 2, pageSize: 1, total: 2 });
  });

  it('enforces inventory permissions for transfer actions', async () => {
    const store = await createStoreFixture();
    const cashier = await registerUser('cashier@example.test', 'Casey Cashier');
    await addMember(store.owner.agent, store.organizationId, cashier.email, 'cashier');
    const manager = await registerUser('manager@example.test', 'Morgan Manager');
    await addMember(store.owner.agent, store.organizationId, manager.email, 'manager');

    await cashier.agent.get(`/api/v1/orgs/${store.organizationId}/transfers`).expect(200);

    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', 'cashier-transfer-0001')
      .send(transferBody(store))
      .expect(403);

    const managerResponse = await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers`)
      .set('Idempotency-Key', 'manager-transfer-0001')
      .send(transferBody(store))
      .expect(201);
    const transfer = stockTransferEnvelopeSchema.parse(managerResponse.body).data;

    await seedStock(
      store.owner.agent,
      store.organizationId,
      store.mainId,
      store.productId,
      '10.000',
    );

    await cashier.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/dispatch`)
      .expect(403);
    await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/dispatch`)
      .expect(200);
    await manager.agent
      .post(`/api/v1/orgs/${store.organizationId}/transfers/${transfer.id}/receive`)
      .expect(200);
  });
});
