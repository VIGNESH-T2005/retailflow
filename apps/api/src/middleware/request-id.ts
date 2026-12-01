import type { RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * Assigns a request ID from a trusted-looking inbound header or generates one.
 * The ID is returned to the client and included in every error envelope.
 */
export const requestId: RequestHandler = (request, response, next) => {
  const incoming = request.header('x-request-id');
  const id = incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();

  request.id = id;
  response.setHeader('X-Request-Id', id);
  next();
};
