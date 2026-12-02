import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import { PosCalculationError, type ApiErrorCode, type ApiErrorDetail } from '@retailflow/contracts';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/app-error.js';
import { logger } from '../lib/logger.js';

interface NormalizedError {
  statusCode: number;
  code: ApiErrorCode;
  message: string;
  details: ApiErrorDetail[] | undefined;
}

function isJsonSyntaxError(error: unknown): error is SyntaxError {
  return error instanceof SyntaxError && 'body' in error;
}

function isPayloadTooLargeError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    (error as { type?: unknown }).type === 'entity.too.large'
  );
}

function normalizePrismaError(error: PrismaClientKnownRequestError): NormalizedError | undefined {
  switch (error.code) {
    case 'P2002':
      return {
        statusCode: 409,
        code: 'CONFLICT',
        message: 'A resource with these values already exists.',
        details: undefined,
      };
    case 'P2003':
    case 'P2004':
    case 'P2014':
      return {
        statusCode: 409,
        code: 'CONFLICT',
        message: 'The operation conflicts with existing data.',
        details: undefined,
      };
    case 'P2025':
      return {
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'The requested resource was not found.',
        details: undefined,
      };
    case 'P2034':
      return {
        statusCode: 409,
        code: 'CONFLICT',
        message: 'The request conflicted with another change. Try again.',
        details: undefined,
      };
    default:
      return undefined;
  }
}

function normalizeError(error: unknown): NormalizedError {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      details: error.details ? [...error.details] : undefined,
    };
  }

  if (error instanceof PosCalculationError) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: error.message,
      details: [
        {
          ...(error.field ? { field: error.field } : {}),
          code: error.code,
          message: error.message,
        },
      ],
    };
  }

  if (error instanceof PrismaClientKnownRequestError) {
    const normalized = normalizePrismaError(error);
    if (normalized) {
      return normalized;
    }
  }

  if (error instanceof ZodError) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed.',
      details: error.issues.map((issue) => ({
        field: issue.path.map(String).join('.'),
        code: issue.code,
        message: issue.message,
      })),
    };
  }

  if (isJsonSyntaxError(error)) {
    return {
      statusCode: 400,
      code: 'INVALID_JSON',
      message: 'The request body contains invalid JSON.',
      details: undefined,
    };
  }

  if (isPayloadTooLargeError(error)) {
    return {
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'The request body is too large.',
      details: undefined,
    };
  }

  return {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred.',
    details: undefined,
  };
}

export const errorHandler: ErrorRequestHandler = (error: unknown, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const normalized = normalizeError(error);
  const logPayload = {
    err: error,
    requestId: request.id,
    statusCode: normalized.statusCode,
    method: request.method,
    path: request.path,
  };

  if (normalized.statusCode >= 500) {
    logger.error(logPayload, 'request failed');
  } else {
    logger.warn(logPayload, 'request rejected');
  }

  response.status(normalized.statusCode).json({
    error: {
      code: normalized.code,
      message: normalized.message,
      ...(normalized.details ? { details: normalized.details } : {}),
      requestId: request.id,
    },
  });
};
