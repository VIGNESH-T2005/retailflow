import type { ApiErrorCode, ApiErrorDetail } from '@retailflow/contracts';

/**
 * An expected application failure that maps directly to the public API error
 * contract. Unexpected errors are normalized by the central error handler.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ApiErrorCode;
  readonly details: readonly ApiErrorDetail[] | undefined;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: readonly ApiErrorDetail[],
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
