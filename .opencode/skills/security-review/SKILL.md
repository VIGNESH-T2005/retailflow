---
name: Security Review
description: Review and implement RetailFlow security controls including RBAC, tenant authorization, password security, input validation, and audit logs. Use for authentication and permission changes, sensitive POS operations, threat reviews, and security hardening.
---

# Security Review

Use this skill for authentication, authorization, tenant isolation, credential
handling, input validation, audit logging, and security review of a change.

## Security priorities

RetailFlow handles money, inventory, customer data, and staff accounts. The
highest-risk failures are:

1. Cross-tenant data access or mutation.
2. A cashier performing manager-only actions (refunds, voids, large discounts,
   stock write-offs, price overrides).
3. Credential compromise through weak hashing, enumeration, or unlimited
   guessing.
4. Injection, XSS, SSRF, or mass assignment through unvalidated input.
5. Missing or tamperable audit trails for financial actions.
6. Secret leakage through logs, errors, repositories, or build artifacts.

## Non-negotiable rules

1. Deny by default. A missing role, permission, or tenant membership is a deny.
2. Authorize on the server for every request. UI hiding is not a control.
3. Derive tenant and actor identity from the authenticated session, never from
   request data.
4. Enforce the permission close to the operation, in the service or domain
   layer, not only at the route.
5. Hash passwords with Argon2id (or the approved bcrypt configuration). Never
   encrypt, encode, or hash them with a general-purpose digest.
6. Parameterize every database query. Never concatenate input into SQL.
7. Validate untrusted input with an allowlist schema and enforce limits.
8. Record security-relevant and financial actions in an append-only audit log.
9. Do not log passwords, tokens, secrets, full card data, or unnecessary PII.
10. Treat every security control as testable. Add negative tests for the bypass
    you are trying to prevent.

## RBAC

### Model

- Model permissions as explicit capabilities, for example `sale:create`,
  `sale:refund`, `sale:void`, `discount:override`, `price:override`,
  `stock:adjust`, `stock:write_off`, `report:read`, `user:manage`,
  `settings:manage`, and `audit:read`.
- Roles are named bundles of permissions: owner, admin, manager, cashier, and
  auditor/read-only are common examples. Follow the project's actual roles.
- Resolve permissions from the database or a trusted cache. Do not hardcode
  role names throughout controllers and components.
- Scope permissions by tenant and, where applicable, store. A manager at store
  A must not manage store B unless explicitly granted.
- Check the permission for the exact action and target, not a broad "is admin"
  shortcut.
- Keep one permission-check helper or policy module. Do not reimplement string
  comparisons in each endpoint.

### Rules

- Default deny unknown permissions and unknown roles.
- Apply least privilege. Cashiers get the minimum needed to sell; refunds,
  voids, discounts above a threshold, price overrides, and stock write-offs
  require elevated permissions.
- Enforce approval thresholds server-side: for example, a discount above 20%
  or a cash refund above the configured limit requires a manager approval
  record. Do not let the client declare that approval happened.
- Never accept an `approvedBy` field from the client without verifying that the
  approver is authenticated, has the permission, and actually approved this
  action (for example via a short-lived approval token or server-side flow).
- Consider separation of duties for high-risk actions. At minimum, record the
  requester and approver separately; allow self-approval only if policy
  explicitly permits it.
- Role and permission changes take effect immediately and invalidate or
  refresh affected sessions. A demoted user must not keep old capabilities for
  the lifetime of a token.
- Owners/admins cannot remove the last owner or lock the tenant out of
  administration. Protect against privilege escalation through role assignment:
  only someone with `user:manage` may grant roles, and cannot grant a role with
  permissions they do not hold unless policy allows it.
- Support accounts (impersonation, break-glass) must be explicit, time-bound,
  strongly authenticated, and audited. Never share accounts.
- Test the full permission matrix, including "role exists but lacks this
  action" and "permission exists at another store."

## Tenant authorization

- Authentication establishes the user; tenant membership establishes access.
  Require an active membership row for every tenant-scoped request.
- Put `tenantId` on every tenant-owned table and include it in every query,
  including joins, aggregates, updates, and deletes.
- Do not trust `tenantId` from the URL, body, query string, or a custom header
  as authorization. If the route includes a tenant slug, verify membership and
  resolve it to the session's tenant; do not use it as a free-floating scope.
- Load the target row by both its ID and the authorized tenant. If it does not
  belong to the tenant, return `404` rather than revealing that it exists.
- Check nested resources end to end. A sale may belong to the tenant while its
  payment, return, or invoice belongs to another; verify the whole chain.
- Use composite foreign keys or equivalent constraints so a child row cannot
  reference a parent in another tenant.
- Background jobs, exports, webhooks, and scheduled reports must carry an
  explicit tenant context and revalidate it. Never run an unscoped "all
  tenants" query in a request path.
- Include the tenant in cache keys. Clear or invalidate caches on membership
  and permission changes.
- Row-level security is useful defense in depth, but still scope application
  queries. Use a non-owner database role and `FORCE ROW LEVEL SECURITY` when
  enabled.
- Review logs and support tooling for cross-tenant leakage. Redact or restrict
  access as appropriate.
- Test direct object reference attacks with valid IDs from another tenant for
  reads, writes, deletes, exports, and file downloads.

## Password security

- Use Argon2id through a maintained library. A minimum baseline is 19 MiB
  memory, 2 iterations, and 1 degree of parallelism (OWASP), calibrated so a
  login takes roughly 100-500 ms on production hardware. Prefer stronger
  parameters when capacity allows.
- If bcrypt is already deployed, use a work factor of at least 12 and account
  for its 72-byte input limit. Plan a migration to Argon2id rather than mixing
  schemes indefinitely.
- Never use MD5, SHA-1, SHA-256, or any fast digest for passwords. Never
  encrypt passwords reversibly.
- Use a unique salt per password (provided by the hashing library). A pepper
  is optional and must live in a secret manager, not the database.
- Verify with the library's constant-time comparison. Rehash on successful
  login when parameters change.
- Require at least 12 characters. Never allow fewer than 8, even for legacy
  accounts; accept at least 64 and ideally 128, allow spaces and Unicode, and
  do not impose composition rules or silent truncation. Do not rotate
  passwords on a schedule without evidence of compromise.
- Screen new passwords against a breached-password list and common-password
  blocklist. Do not use knowledge-based recovery questions.
- Rate-limit login by account and by IP, with exponential backoff. Return a
  generic "invalid email or password" message and keep timing reasonably
  uniform to reduce enumeration. Avoid a permanent lockout that enables a
  denial-of-service attack; prefer throttling and alerting.
- Require the current password for password changes and invalidate other
  sessions afterward. Invalidate all sessions on reset and on suspected
  compromise.
- Generate reset and invite tokens with a cryptographically secure random
  generator (at least 32 bytes), store only a hash, make them single-use,
  expire them within 15-60 minutes, and invalidate them after use or password
  change. Never put a password in email.
- Require MFA (TOTP or WebAuthn) for owner/admin accounts where supported.
  Store recovery codes hashed and single-use.
- Never log passwords, password hashes, reset tokens, MFA codes, or full
  authentication payloads.
- Protect against credential stuffing with rate limits, breached-password
  checks, anomaly alerts, and optional device/session review.

## Sessions and tokens

- Prefer server-side sessions with `HttpOnly`, `Secure`, and `SameSite`
  cookies, or short-lived access tokens with rotating refresh tokens.
- Set an idle timeout and an absolute session lifetime. Rotate session IDs on
  login and privilege change.
- Store refresh tokens hashed and revocable. Detect refresh-token reuse and
  revoke the token family.
- Verify JWT signature, issuer, audience, expiry, and revocation state. Never
  trust a decoded payload without verification.
- Use CSRF tokens or strict same-site cookies for cookie-authenticated state
  changes. Use an explicit CORS allowlist, never wildcard with credentials.
- Send authentication cookies with `Path=/`, no `Domain` wildcard, and the
  `__Host-` prefix where practical.
- Log authentication events (success, failure, logout, MFA change, reset) with
  actor, IP, user agent, and request ID, but no credentials.

## Input validation and injection

- Validate every external input with a server-side allowlist schema: JSON
  bodies, query parameters, path parameters, headers used in logic, cookies,
  webhook payloads, file metadata, and imported CSV rows.
- Enforce types, formats, enums, lengths, numeric ranges, array sizes, and
  total request size. Reject unknown fields for writes unless there is a
  documented compatibility reason.
- Use Prisma's parameterized queries. If raw SQL is unavoidable, bind every
  value and never interpolate identifiers; use an allowlist for dynamic column
  or sort names.
- Do not rely on client-side validation. It is a UX aid, not a security
  boundary.
- React escapes text by default. Avoid `dangerouslySetInnerHTML`; if required,
  sanitize with a maintained allowlist sanitizer and document why.
- Apply context-appropriate output encoding for HTML, attributes, URLs,
  JavaScript, and CSV. Prevent CSV formula injection by prefixing dangerous
  leading characters when exporting user-controlled values.
- Prevent mass assignment by mapping validated fields explicitly. Never pass a
  request body directly into an ORM create/update.
- Prevent IDOR by authorizing the specific object and tenant, not just the
  route.
- For URL fetching, webhooks, and imports, enforce an allowlist or block private
  and link-local address ranges to prevent SSRF. Re-resolve DNS and limit
  redirects.
- For uploads, limit size, verify content rather than trusting the extension
  or MIME type, generate random storage names, keep files outside the web root,
  and scan or quarantine when the risk warrants it.
- Avoid shelling out with user input. If unavoidable, use an argument array and
  never a shell string.
- Set security headers (CSP, HSTS, `X-Content-Type-Options`, frame ancestors,
  referrer policy) at the edge or app layer. Use a restrictive CSP and avoid
  unsafe inline scripts.
- Rate-limit authentication, password reset, checkout, refund, search, export,
  and webhook endpoints. Return `429` with `Retry-After`.
- Keep dependencies patched and lockfiles committed. Review advisories and
  remove unused packages. Do not add an unverified third-party skill or package
  just to save a few lines.

## Audit logs

Audit logs are evidence, not application debug logs.

- Record at least: event ID, UTC timestamp, tenant ID, store ID where relevant,
  actor ID and type (user, system, integration), action, entity type and ID,
  outcome, reason, request ID, IP address, user agent, and approval reference.
- For changes, record a redacted before/after summary or the changed fields.
  Never store passwords, tokens, full card numbers, or unnecessary PII.
- Log successful and failed security-relevant actions: login, logout, failed
  login, MFA changes, password reset, role/permission changes, membership
  changes, sale void, refund, discount override, price override, stock
  adjustment, write-off, export, settings change, and support impersonation.
- Write audit records for financial operations in the same transaction as the
  operation when the database can do so. If the sink is external, use a
  transactional outbox and a retryable consumer; never silently drop the event.
- Make the audit store append-only. Use a database role with insert/select only,
  no update/delete. Consider hash chaining or periodic signed exports for
  tamper evidence if the risk requires it.
- Protect audit data with the same tenant isolation as operational data, and
  restrict who can read it. An `audit:read` permission is not the same as
  general admin access.
- Keep time synchronized (UTC, NTP). Audit ordering must be reliable.
- Define a retention period that satisfies legal, tax, and operational
  requirements, and document deletion/archival.
- Alert on anomalies: repeated failed logins, permission denials, unusual
  refunds, after-hours voids, large discounts, mass exports, and role changes.
- Do not make audit writes best-effort inside a catch that swallows failures.
  If the audit requirement is mandatory, fail the operation when it cannot be
  recorded.

## Workflow

1. Identify the asset and actor: tenant data, money, inventory, credentials, or
   audit evidence.
2. Map the trust boundary and every input that crosses it.
3. Check authentication, membership, permission, store scope, and object
   ownership in that order.
4. Add negative tests before or alongside the fix: cross-tenant ID, missing
   permission, stale role, replay, injection payload, oversized input.
5. Implement the control in the service or domain layer, with database
   constraints where integrity depends on it.
6. Add audit records and verify they contain no secrets.
7. Run the security validation checklist and review logs for leakage.

## Validation requirements

Before considering a security-sensitive change complete:

- The permission matrix is tested for every affected role and action.
- Cross-tenant read, write, delete, export, and file access return `404` and
  cause no side effects.
- A user with a valid session but revoked membership or permission is denied on
  the next request.
- Passwords are hashed with the approved algorithm and parameters; hashes are
  never returned by an API.
- Login, reset, and MFA endpoints are rate-limited, and errors do not enumerate
  accounts.
- Reset tokens are single-use, expiring, stored hashed, and invalidated after
  password change.
- Every write endpoint rejects unknown fields or maps fields explicitly.
- SQL uses parameters; no user input reaches raw SQL, shell, or unsanitized
  HTML.
- Security headers, CORS, CSRF, and cookie flags are configured and verified.
- High-risk actions produce an audit record with actor, tenant, target,
  outcome, and request ID, and the record cannot be updated or deleted by the
  application role.
- Logs and error responses contain no passwords, tokens, secrets, or full card
  data.
- Dependency and secret scans show no new critical findings.

## Common mistakes

- Checking permissions only in the UI or only in a route guard.
- Checking "is admin" instead of the specific permission and store scope.
- Trusting `tenantId`, `role`, `approvedBy`, or `actorId` from the request.
- Looking up a record by ID alone and returning it across tenants.
- Returning `403` for a cross-tenant record and confirming its existence.
- Leaving old permissions active in a long-lived token after a role change.
- Using SHA-256, MD5, or reversible encryption for passwords.
- Truncating passwords, banning spaces, or imposing arbitrary composition
  rules.
- Account enumeration through distinct "unknown email" and "wrong password"
  messages.
- Reset tokens stored in plaintext, reusable, or valid indefinitely.
- Concatenating SQL, shell commands, or HTML with user input.
- Mass-assigning a request body into a database update.
- Trusting file extensions or MIME types for uploads.
- Logging authorization headers, cookies, tokens, or full provider payloads.
- Audit logs stored in a mutable table, written best-effort, or missing the
  actor and tenant.
- Relying on row-level security while still running unscoped queries.
- Installing an unverified skill or package that can read secrets or execute
  code.
