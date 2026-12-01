import type { RequestMetadata } from './request-metadata.js';

export function auditFields(metadata: RequestMetadata) {
  return {
    requestId: metadata.requestId,
    ...(metadata.ipAddress ? { ipAddress: metadata.ipAddress } : {}),
    ...(metadata.userAgent ? { userAgent: metadata.userAgent } : {}),
  };
}
