---
name: Database Design
description: Design and review RetailFlow PostgreSQL schemas with Prisma, including tenant isolation, transactions, constraints, indexes, and safe migrations. Use when changing the data model, writing queries, or debugging integrity, locking, or performance issues.
---

# Database Design

Use this skill for schema changes, Prisma queries, migrations, transaction
design, tenant isolation, and data-integrity reviews.

## Core rules

1. The Prisma schema and committed SQL migrations are the source of truth.
   Never change a shared or production database by hand.
2. Use `prisma migrate dev` locally and `prisma migrate deploy` in CI and
   production. `prisma db push` is only for disposable local experiments.
3. Every tenant-owned row carries `tenantId`. Composite uniques and foreign
   keys must include it where practical.
4. Money is stored as integer minor units (`BIGINT` / Prisma `BigInt`), never
   `Float`. Quantities are integers in the base unit, or exact `Decimal` when
   the product is genuinely divisible.
5. Financial and inventory history is append-only. Use status transitions and
   compensating rows, not destructive updates.
6. A use case gets one transaction boundary. Do not spread one business
   operation across multiple independent transactions.
7. Let the database enforce invariants with `NOT NULL`, foreign keys, unique
   constraints, and `CHECK` constraints. Application validation is not enough.
8. Read queries must be tenant-scoped and indexed for their actual access
   pattern. Verify with `EXPLAIN (ANALYZE, BUFFERS)`, not intuition.

## Schema conventions

- Follow existing naming. If starting fresh, use Prisma models in PascalCase
  and map tables/columns to `snake_case` with `@@map` and `@map`.
- Use UUIDs or sortable IDs consistently. Prefer UUIDv7/ULID for index locality
  if the project already supports them.
- Use `DateTime @db.Timestamptz(3)` for instants. Store UTC; render in the
  store timezone. Do not use naive timestamps for business events.
- Make nullability meaningful. Prefer `NOT NULL` with an explicit default or
  state over nullable fields whose meaning depends on another column.
- Use enums or constrained lookup tables for sale, payment, return, and stock
  states. Do not store free-text state.
- Add `createdAt` and `updatedAt` to mutable entities. Use `deletedAt` only
  where recovery or audit requirements demand soft deletion.
- Keep money and quantity units explicit in names, for example
  `unitPriceMinor`, `taxRateBps`, `quantityBaseUnits`.
- Snapshot sale-line descriptions, prices, tax rates, and totals. Do not rely
  on joins to current catalog rows for historical documents.
- Use `onDelete: Restrict` for financial references. `Cascade` is acceptable
  only for rows that have no meaning without their parent, and still needs a
  tenant-safe design.

## Tenant isolation

- `tenantId` is derived from the authenticated membership, never from a request
  body, query string, or client header.
- Put `tenantId` on every tenant-owned table, including join and audit tables.
- Prefer composite uniques such as `@@unique([tenantId, barcode])` and
  `@@unique([tenantId, invoiceNumber])`. A global unique constraint on a
  tenant-owned natural key is a bug.
- Use composite foreign keys to prevent cross-tenant links:

```prisma
model Sale {
  id       String @id @default(uuid())
  tenantId String
  // ...
  @@unique([tenantId, id])
  @@index([tenantId, createdAt])
}
```

  A child row can then reference `(tenantId, saleId)` against
  `(tenantId, id)`. Add an index on the child's `(tenantId, saleId)`.
- Scope every repository method by tenant. Do not expose an unscoped Prisma
  model client to controllers or ad-hoc jobs.
- If using raw SQL, always bind parameters and include a tenant predicate.
  Never interpolate identifiers or values into SQL strings.
- Row-level security is optional defense in depth, not a replacement for
  scoped queries. If enabled, use `SET LOCAL app.tenant_id = ...` inside the
  transaction, use a non-owner role, and `FORCE ROW LEVEL SECURITY`.
- Include tenant in cache keys, background-job payloads, exports, and logs.
- Test that tenant A receives not-found or forbidden for every tenant B ID,
  including nested resources.

## Transactions and concurrency

- Use Prisma interactive transactions for multi-row use cases:
  `prisma.$transaction(async (tx) => { ... })`.
- Keep transactions short. No HTTP calls, PDF rendering, email, file uploads,
  or user prompts inside a transaction.
- Read every row you mutate through the same transaction client (`tx`), not
  the global client.
- Set an explicit timeout and handle `P2034` (write conflict or deadlock) with
  bounded retries and jitter. Do not retry validation or permission failures.
- Use `Serializable` for stock posting, returns, payment capture, and invoice
  number allocation when correctness depends on concurrent reads. Otherwise
  use the default `ReadCommitted` and protect invariants with constraints.
- Lock rows in a stable order (`SELECT ... FOR UPDATE`) to avoid deadlocks.
  Prefer atomic updates such as `UPDATE ... SET value = value + 1 RETURNING`
  over read-modify-write.
- Allocate invoice numbers from an atomic counter row or sequence per tenant.
  Never use `MAX() + 1`.
- Make retries idempotent. Store an idempotency key with a unique constraint on
  `(tenantId, operation, key)` and return the original result on replay.
- Do not cache data inside a transaction and assume it stays valid after
  commit. Re-read or invalidate after commit.

## Constraints

- Add `NOT NULL` wherever the domain requires a value; do not rely on empty
  strings or sentinel dates.
- Add `CHECK` constraints for non-negative money, positive quantities,
  discount caps, and valid ranges. Add them in SQL migrations when Prisma
  cannot express them.
- Enforce uniqueness in the database, not only in application code.
- Foreign keys need deliberate delete behavior. Financial history should
  restrict deletion.
- For state machines, use a `CHECK` constraint or a transition table if the
  database must reject invalid states. Service-level guards are still needed.
- If soft deletes are used, make uniqueness partial, for example a unique
  barcode among rows `WHERE deleted_at IS NULL`. Add partial indexes in SQL
  migrations.
- Do not use floating-point columns for money, tax rates, or quantities that
  must reconcile exactly.
- Validate that aggregate caches (such as on-hand quantity) match the ledger
  in tests and reconciliation jobs.

## Indexes and query performance

- Index every foreign key, especially composite tenant keys.
- Lead composite indexes with `tenantId` for tenant-scoped access, then the
  filter/order columns the query actually uses. Column order matters.
- Add indexes for known access paths: `(tenantId, createdAt)`,
  `(tenantId, storeId, status)`, `(tenantId, barcode)`, and
  `(tenantId, saleId)`.
- Prefer unique indexes when they also serve lookups.
- Use partial indexes for sparse conditions such as active products or open
  sales.
- Do not index every column. Each index costs writes and storage. Measure a
  real query plan before adding one.
- Avoid `SELECT *` in hot paths. Select only needed fields and avoid N+1
  queries; Prisma `include` can hide a fan-out.
- Use cursor pagination for large lists. Offset pagination degrades on deep
  pages and can skip/duplicate rows under concurrent writes.
- For text search, use PostgreSQL full-text or trigram indexes. Leading-wildcard
  `ILIKE '%term%'` scans are not acceptable at scale without one.
- Re-check plans after data growth and after adding indexes. Remove unused
  indexes deliberately.

## Prisma specifics

- Run `npx prisma format`, `npx prisma validate`, and generate the client after
  schema changes.
- Use `select`/`include` deliberately and return DTOs from services, not raw
  Prisma models with accidental fields.
- `BigInt` does not serialize to JSON natively; convert to a string at the API
  boundary. Never convert blindly to `Number`.
- `Decimal` requires exact handling; do not call `Number()` on monetary values.
- Use parameterized `$queryRaw` tagged templates. Avoid `$queryRawUnsafe` and
  `$executeRawUnsafe` unless the input is fully controlled.
- Do not put business logic in Prisma middleware or client extensions that
  silently rewrites queries. Explicit repositories and service calls are easier
  to audit for tenant scoping.
- Use `$transaction` with the correct isolation level rather than nested
  independent writes.
- Keep `schema.prisma` and migration SQL consistent; review generated SQL
  before committing.

## Migrations

- One logical change per migration with a descriptive name.
- Review the generated SQL, including locks and defaults, before committing.
  Prisma may choose a table rewrite where a safer pattern exists.
- Use expand/contract for destructive or rename changes:
  1. Add the new nullable column or table.
  2. Dual-write and backfill in batches.
  3. Switch reads.
  4. Add constraints and remove the old path in a later deploy.
- Backfill large tables in batches with progress tracking and throttling. Do
  not run one unbounded `UPDATE` in a migration.
- Set `lock_timeout` and `statement_timeout` for production migrations. Add
  indexes concurrently where PostgreSQL supports it, outside a transaction
  block when required.
- Test migrations from an empty database and from a production-like snapshot.
  Verify rollback or forward-fix plans before deploying destructive changes.
- Never edit a migration that has already been applied to a shared environment.
  Add a new migration.

## Workflow

1. Read the existing schema, migration history, repositories, and tests.
2. Model the invariant: which row, constraint, or index guarantees it.
3. Write the schema change and generate the migration; inspect the SQL.
4. Update repository/service code with tenant scoping and transaction scope.
5. Add or update integration tests for constraints, isolation, and concurrency.
6. Run validation and migration tests on a fresh database.
7. Check query plans for new access paths and remove unnecessary indexes.

## Validation requirements

Before completing a database change:

- `npx prisma validate` and `npx prisma format` pass.
- `npx prisma migrate dev --name <change>` applies cleanly on a fresh database,
  and the generated SQL has been reviewed.
- `npx prisma generate` succeeds and TypeScript compiles.
- Integration tests cover the new constraint, tenant boundary, and transaction
  rollback path.
- A concurrency test proves stock, payments, and invoice numbering cannot
  duplicate or lose updates.
- Cross-tenant reads and writes fail even when IDs are guessed.
- New queries use an index and do not introduce N+1 access.
- Migration and backfill have been tested on a production-like snapshot.

## Common mistakes

- Missing `tenantId` on a table or query, or trusting a client-supplied tenant.
- Global unique constraints on tenant-owned barcodes or invoice numbers.
- Using floats for money, or converting `BigInt`/`Decimal` through `Number`.
- Trusting application checks without database constraints.
- Allocating invoice numbers with `MAX() + 1` or outside the sale transaction.
- Directly updating an on-hand quantity without a ledger entry.
- Long transactions containing external calls, or retries that repeat side
  effects.
- Missing indexes on foreign keys and tenant-leading query paths.
- Adding every possible index and slowing writes.
- Using `db push` on shared environments or editing an applied migration.
- Destructive schema changes in one deploy without expand/contract.
- Assuming Prisma middleware enforces tenant isolation automatically.
- Catching `P2034` but retrying non-idempotent work.
