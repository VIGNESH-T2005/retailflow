import type { AuthContext, TenantContext } from './auth.js';

export {};

declare module 'express-serve-static-core' {
  interface Request {
    id: string;
    auth?: AuthContext;
    tenant?: TenantContext;
  }
}
