import {
  createExpenseCategoryRequestSchema,
  createExpenseRequestSchema,
  expenseListQuerySchema,
  idempotencyKeySchema,
  updateExpenseCategoryRequestSchema,
  voidExpenseRequestSchema,
} from '@retailflow/contracts';
import { Router, type Request } from 'express';
import { AppError } from '../../lib/app-error.js';
import { getRequestMetadata } from '../../lib/request-metadata.js';
import { parseUuidParam, requireAuth, requireTenant } from '../../lib/request-context.js';
import { requirePermission } from '../../middleware/authorize.js';
import * as expenseService from './expense.service.js';

function requireIdempotencyKey(request: Request, action: string): string {
  const header = request.header('Idempotency-Key');
  if (!header) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The Idempotency-Key header is required.', [
      {
        field: 'Idempotency-Key',
        code: 'REQUIRED',
        message: `Send a unique Idempotency-Key header for each ${action}.`,
      },
    ]);
  }

  return idempotencyKeySchema.parse(header);
}

export const expenseRouter = Router();

expenseRouter.get('/', requirePermission('expense:read'), async (request, response) => {
  const query = expenseListQuerySchema.parse(request.query);
  const result = await expenseService.getExpenses(requireTenant(request), query);

  response.status(200).json({
    data: result.items,
    meta: result.meta,
    summary: result.summary,
  });
});

expenseRouter.post('/', requirePermission('expense:manage'), async (request, response) => {
  const auth = requireAuth(request);
  const tenant = requireTenant(request);
  const idempotencyKey = requireIdempotencyKey(request, 'expense');
  const input = createExpenseRequestSchema.parse(request.body);
  const result = await expenseService.recordExpense(
    tenant,
    auth.user.id,
    idempotencyKey,
    input,
    getRequestMetadata(request),
  );

  if (result.replay) {
    response.setHeader('Idempotent-Replay', 'true');
  }

  response.setHeader(
    'Location',
    `/api/v1/orgs/${tenant.organizationId}/expenses/${result.expense.id}`,
  );
  response.status(result.replay ? 200 : 201).json({ data: result.expense });
});

expenseRouter.get('/categories', requirePermission('expense:read'), async (request, response) => {
  const categories = await expenseService.getExpenseCategories(requireTenant(request));
  response.status(200).json({ data: categories });
});

expenseRouter.post(
  '/categories',
  requirePermission('expense:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const input = createExpenseCategoryRequestSchema.parse(request.body);
    const category = await expenseService.addExpenseCategory(
      tenant,
      auth.user.id,
      input,
      getRequestMetadata(request),
    );

    response.setHeader('Location', `/api/v1/orgs/${tenant.organizationId}/expenses/categories`);
    response.status(201).json({ data: category });
  },
);

expenseRouter.patch(
  '/categories/:categoryId',
  requirePermission('expense:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const categoryId = parseUuidParam(request.params.categoryId);
    const input = updateExpenseCategoryRequestSchema.parse(request.body);
    const category = await expenseService.editExpenseCategory(
      tenant,
      auth.user.id,
      categoryId,
      input,
      getRequestMetadata(request),
    );

    response.status(200).json({ data: category });
  },
);

expenseRouter.get('/:expenseId', requirePermission('expense:read'), async (request, response) => {
  const expenseId = parseUuidParam(request.params.expenseId);
  const expense = await expenseService.getExpense(requireTenant(request), expenseId);
  response.status(200).json({ data: expense });
});

expenseRouter.post(
  '/:expenseId/void',
  requirePermission('expense:manage'),
  async (request, response) => {
    const auth = requireAuth(request);
    const tenant = requireTenant(request);
    const expenseId = parseUuidParam(request.params.expenseId);
    const idempotencyKey = requireIdempotencyKey(request, 'expense void');
    const input = voidExpenseRequestSchema.parse(request.body);
    const result = await expenseService.voidExpense(
      tenant,
      auth.user.id,
      expenseId,
      idempotencyKey,
      input,
      getRequestMetadata(request),
    );

    if (result.replay) {
      response.setHeader('Idempotent-Replay', 'true');
    }

    response.status(200).json({ data: result.expense });
  },
);
