import type { Request } from 'express';

export interface RequestMetadata {
  requestId: string;
  ipAddress: string | undefined;
  userAgent: string | undefined;
}

export function getRequestMetadata(request: Request): RequestMetadata {
  return {
    requestId: request.id,
    ipAddress: request.ip?.slice(0, 64),
    userAgent: request.get('user-agent')?.slice(0, 512),
  };
}
