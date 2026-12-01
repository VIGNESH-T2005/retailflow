---
name: Backend Engineering
description: Build and review RetailFlow REST APIs with clear service layers, request validation, typed error handling, and secure authentication. Use for endpoints, business services, middleware, authorization, and API contract changes.
---

# Backend Engineering

Use this skill when adding or changing an API endpoint, service, middleware,
authentication flow, or backend integration.

## Architecture

Keep a single request path:

```text
router -> authentication middleware -> request validation -> controller
       -> service (business rules, authorization, transaction)
       -> repository (tenant-scoped data access) -> PostgreSQL/Prisma
```

- **Controller:** parse HTTP input, call one service method, map the result to a
  response. No Prisma, no business rules, no multi-step orchestration.
- **Service:** owns the use case, permissions, invariants, transaction
  boundary, idempotency, and audit records. It accepts domain input, not a
  framework `Request` object.
- **Repository:** data access only. Every method requires tenant context.
- Keep domain types and errors independent of Express/Fastify/Nest so they can
  be unit tested and reused by jobs and CLI tools.

## Non-negotiable rules

1. The server is authoritative for tenant, store, permissions, prices, tax,
   totals, and state transitions.
2. Authenticate first, then authorize. Both happen on the server; hiding a UI
   control is not authorization.
3. Validate every external input at the boundary, then enforce business
   invariants in the service and database.
4. One use case gets one transaction. Do not leave partial writes on failure.
5. Use typed domain errors and one central HTTP error mapper. Never leak stack
   traces, SQL, provider payloads, or secrets.
6. Money is integer minor units. Never accept client-calculated totals as
   authoritative.
7. Money-moving and stock-moving writes require an idempotency key.
8. Do not put secrets, tokens, passwords, or full card data in logs or API
   responses.
9. Cap page sizes, request sizes, string lengths, and array lengths.
10. Update the API contract and tests with every behavior change.

## REST contract

- Use `/api/v1` (or the established prefix) and plural resource names:
  `/sales`, `/sales/{id}/payments`, `/products/{id}/stock-adjustments`.
- Nest at most one level deep. Promote deeply nested resources to top-level
  endpoints with filters.
- Use HTTP methods consistently:
  - `GET` is safe and must not mutate state.
  - `POST` creates a resource or triggers a defined action.
  - `PATCH` performs a partial update; `PUT` replaces when truly needed.
  - `DELETE` removes or archives only when the domain allows it. Financial
    records are voided or reversed, not deleted.
- Return the resource on create (`201` plus `Location`), an empty body on
  `204`, and a representation on updates when useful.
- Use these status codes consistently:

| Status | Use |
| --- | --- |
| 200 | Successful read or update |
| 201 | Resource created |
| 204 | Success with no body |
| 400 | Malformed syntax, invalid JSON, bad parameter type |
| 401 | Missing or invalid authentication |
| 403 | Authenticated but not permitted by role |
| 404 | Missing resource, or a cross-tenant resource |
| 409 | State conflict, duplicate, version mismatch, idempotency conflict |
| 422 | Well-formed request that fails domain validation |
| 429 | Rate limited, with `Retry-After` |
| 500 | Unexpected server failure |

- Cross-tenant access returns `404`, not `403`, to avoid disclosing existence.
  Use `403` only when the user can legitimately see the tenant resource but
  lacks the role or store scope.
- Serialize IDs as strings. Use ISO 8601 UTC timestamps. Represent money as
  integer minor units, or decimal strings if values can exceed the JSON safe
  integer range; document the choice and never send binary floating-point
  currency.
- Use one error envelope:

```json
{
  "error": {
    "code": "SALE_PRICE_CHANGED",
    "message": "Cart prices changed. Review the updated totals.",
    "details": [
      { "field": "items[0].unitPriceMinor", "code": "price_changed" }
    ],
    "requestId": "req_01J..."
  }
}
```

- Keep `code` stable for clients. Translate `message` for humans; clients
  should branch on `code`, not prose.
- Paginate collections. Prefer cursor pagination with a bounded `limit`
  (for example, default 25, maximum 100). Return `{ "data": [], "nextCursor":
  null }` and document filters.
- Use an `Idempotency-Key` header for checkout, capture, refund, payout, and
  stock adjustments. Scope keys to tenant plus operation. Replaying with the
  same body returns the original response; reusing a key with a different body
  returns `409`.
- For mutable resources, consider `ETag`/`If-Match` or an explicit version
  field to prevent lost updates.
- Version the API when a breaking change cannot be made backward compatible.

## Service layer

- One service method per use case, for example `completeSale`,
  `refundSaleLine`, or `adjustStock`. Avoid a single god service.
- Accept an authenticated actor context (`userId`, `tenantId`, permissions,
  allowed store IDs) explicitly. Do not read it from a global or request
  singleton.
- Check permission and store scope in the service, close to the operation, not
  only on the route.
- Load and mutate all rows through the same transaction client.
- Enforce idempotency and unique constraints before creating money or stock
  records.
- Write audit records for sensitive actions in the same transaction, or use a
  transactional outbox when the sink is external.
- Publish notifications, emails, and webhooks after commit. Never call them
  inside the transaction.
- Inject the clock and ID generator when testing time-sensitive behavior.
- Return a domain result or throw a typed domain error. Do not return HTTP
  status codes from the service.
- Keep read models separate when a list endpoint needs a different shape; do
  not force one entity DTO into every use case.

## Validation

- Use a schema validator at the boundary. Prefer the project's existing
  library; if none exists, Zod is a reasonable default.
- Parse into a typed DTO; do not pass raw `req.body` deeper into the app.
- Use strict schemas for write bodies so unknown fields are rejected rather
  than silently mass-assigned. Allow unknown fields only with a documented
  forward-compatibility reason.
- Validate type, format, enum membership, ranges, lengths, and array sizes.
  Reject `NaN`, `Infinity`, negative quantities, zero quantities where
  required, and out-of-range page sizes.
- Validate IDs as identifiers before querying; never interpolate them into SQL.
- Normalize before validating where appropriate (trim strings, lowercase
  emails, canonicalize barcodes), but preserve meaningful leading zeros.
- Put cross-field rules in the service or a dedicated domain validator, for
  example payment sum equals total or return quantity does not exceed sold.
- Return field-level errors in the error envelope. Do not expose internal
  schema names or stack traces.
- Enforce the same limits again at the database where integrity depends on it.
- Validate query filters against an allowlist; never pass arbitrary filter
  objects into Prisma.
- Reject unsupported `Content-Type`, malformed JSON, and bodies above the size
  limit with `400` or `413`.

## Error handling

- Define a small error taxonomy: validation, unauthenticated, forbidden,
  not found, conflict, rate limited, dependency failure, and internal.
- Give each error a stable machine-readable code, an HTTP status, a safe
  message, and optional field details.
- Use one error middleware to map known errors and convert unknown errors to
  `500`. Log unknown errors with the request ID and stack; return only a
  generic message.
- Handle async errors explicitly; an unhandled rejected promise must not crash
  the process silently.
- Map database errors deliberately:
  - unique violation -> `409` (or `422` when it is a user-correctable field)
  - foreign-key violation -> `409` or `422`, depending on the action
  - serialization/deadlock (`P2034`) -> bounded retry, then `409` or `503`
  - connection/timeout -> `503` with `Retry-After` when appropriate
- Never return `200` with `{ success: false }` for a failed operation.
- Do not swallow errors in empty `catch` blocks. Add context and rethrow, or
  handle the specific condition.
- Include `requestId` in every error response and in server logs. Correlate
  logs with tenant, actor, route, status, and duration.
- Redact authorization headers, cookies, passwords, tokens, card data, and
  sensitive PII from logs.
- Set server and dependency timeouts. Do not let a downstream call hang a
  request indefinitely.

## Authentication

- Authenticate on every non-public route through one middleware or guard.
- Verify credentials, token signature, issuer, audience, expiry, and revocation
  state. Do not trust a decoded JWT payload without verification.
- Prefer short-lived access tokens plus rotating refresh tokens, or server-side
  sessions in `HttpOnly`, `Secure`, `SameSite` cookies. Store refresh tokens
  hashed and revocable.
- Use generic login errors ("invalid email or password") and rate-limit login,
  registration, password reset, and OTP endpoints.
- Load the user's current membership and permissions from a trusted source.
  Do not rely solely on a stale role claim in a long-lived token.
- Tenant context comes from the authenticated membership, never from
  `tenantId` in the body, query, or an arbitrary header.
- Check store-level scope as well as tenant membership where the role is
  store-limited.
- Use CSRF protection for cookie-authenticated state-changing requests. Use an
  explicit CORS allowlist; never `*` with credentials.
- Invalidate sessions on logout, password change, role change, and account
  disable. Support "sign out everywhere" for privileged users.
- Require MFA for owner/admin accounts where the product supports it.
- Never log passwords, tokens, reset links, or full authorization headers.
- Password hashing, reset-token rules, and lockout policy live in the
  Security Review skill; this layer calls the approved helpers.

## Workflow

1. Read existing routes, services, repositories, error types, and auth guards.
2. Write the contract: method, path, request schema, response schema, status
   codes, permissions, idempotency, and audit events.
3. Add failing tests for the happy path, validation failure, unauthorized and
   forbidden access, cross-tenant access, conflict, and idempotent replay.
4. Implement repository and service logic inside one transaction.
5. Add the controller and route with schema validation.
6. Update OpenAPI or the project's API documentation.
7. Run typecheck, lint, unit, and integration tests. Exercise the endpoint
   manually with a real request.

## Validation requirements

Before considering the change complete:

- TypeScript compiles with no new `any` at the boundary.
- Unit tests cover domain rules and error mapping.
- Integration tests cover the route, validation, authentication, and
  authorization with a real database.
- A cross-tenant request returns `404` and changes no data.
- Invalid, missing, and unknown fields produce a stable `400`/`422` envelope.
- A duplicate idempotency key returns the original result and does not repeat
  side effects; a changed body under the same key returns `409`.
- Unexpected failures return `500` without stack traces, SQL, or secrets.
- Logs contain a request ID and no sensitive values.
- Queries are tenant-scoped, bounded, and free of N+1 access.
- The OpenAPI/contract file and client types are updated.

## Common mistakes

- Business logic or Prisma queries in controllers.
- Trusting `tenantId`, prices, totals, roles, or status from the client.
- Checking authorization only in the UI or only in a route guard.
- Returning `403` for a cross-tenant record, disclosing that it exists.
- Validating with ad-hoc `if` statements and missing nested or unknown fields.
- Mass-assigning the request body into a Prisma update.
- Catching every error and returning `500`, or every validation error as `400`
  when it is a state conflict.
- Returning `200` with an error payload, or leaking stack traces and SQL.
- Using a long transaction with email, webhook, or PDF calls inside.
- Retrying a failed write without an idempotency guard.
- Using floating-point money or parsing currency strings incorrectly.
- Unbounded list queries, page sizes, or request bodies.
- Missing CSRF protection with cookie auth, or wildcard CORS with credentials.
- Logging tokens, passwords, or full provider responses.
- Forgetting to invalidate sessions after a role or password change.
- Changing behavior without updating tests or API documentation.
