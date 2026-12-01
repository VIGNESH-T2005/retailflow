---
name: "Testing & QA"
description: Plan and implement RetailFlow unit, integration, and end-to-end tests for POS calculations, APIs, tenant isolation, permissions, and critical cashier journeys. Use when adding tests, fixing bugs, or defining quality gates.
---

# Testing and QA

Use this skill when adding a feature, fixing a defect, changing a database
schema, or deciding what evidence is needed before release.

## Strategy

Test at the lowest level that can catch the failure, then add one end-to-end
test for the user journey.

| Level | Scope | Use for |
| --- | --- | --- |
| Unit | Pure functions and components | Money, tax, discounts, returns, state machines, validation, formatting |
| Integration | Service + repository + real PostgreSQL, or route + auth + database | Transactions, constraints, tenant isolation, idempotency, permissions |
| E2E | Running app + browser + API + database | Sale, payment, invoice, return, stock adjustment, login and role journeys |

- Unit tests are fast and numerous. They must not touch the network, database,
  filesystem, clock, or random generators directly.
- Integration tests use the real database engine and real migrations. Do not
  substitute SQLite or an in-memory repository for PostgreSQL behavior.
- E2E tests cover critical revenue and security paths, not every field and
  branch. Keep the suite small, deterministic, and fast enough to run on every
  pull request or before merge.
- Every bug fix gets a regression test that fails on the old behavior.
- Test behavior and contracts, not private implementation details.

## Unit tests

- Focus on pure domain logic: line totals, discount allocation, tax-inclusive
  and tax-exclusive calculations, rounding, change due, return caps, refund
  allocation, state transitions, barcode normalization, and permission
  predicates.
- Use table-driven tests for calculation matrices. Include zero quantity,
  single item, maximum quantity, zero-rate tax, 100% discount, half-cent
  rounding, and multi-line allocation.
- Keep money in integer minor units in tests. Never compare floats with
  equality.
- Test discount allocation invariants: allocations sum exactly to the order
  discount, no line goes negative, and no line receives more than its net.
- Test tax with both inclusive and exclusive pricing and with mixed tax
  categories in one sale.
- Test returns against already-returned quantities, partial returns, and
  refunds that include proportional order discounts and tax.
- Test payment state transitions: pending, authorized, captured, declined,
  cancelled, refunded. Assert that a pending authorization is not "paid."
- Test barcode input edge cases: leading zeros, whitespace, Enter suffix,
  duplicate scan, unknown code, inactive product, and ambiguous code.
- Use a fake clock and deterministic ID generator. Never depend on the current
  date, timezone, locale, or random values in a unit test.
- Mock only true boundaries (payment provider, email, object storage). Do not
  mock the domain functions you are trying to verify.
- Prefer explicit expected values over recomputing the result with the same
  formula in the test.
- Require branch coverage for money, tax, discount, and return helpers. Do not
  chase a global coverage percentage at the expense of meaningful assertions.

## Integration tests

- Run against a real PostgreSQL instance, preferably an ephemeral container or
  a dedicated test database. Apply the real Prisma migrations before the suite.
- Test the service and repository together, or the HTTP route through the real
  service and database. Do not mock Prisma for transaction and constraint
  behavior.
- Cover:
  - successful use case and persisted rows
  - transaction rollback when a later step fails
  - unique, foreign-key, check, and not-null constraint violations
  - tenant isolation for reads, writes, deletes, aggregates, and nested IDs
  - permission and store-scope enforcement at the service layer
  - idempotent replay of checkout, payment, refund, and stock adjustment
  - concurrent stock posting and invoice number allocation
  - `BigInt`/`Decimal` serialization at the API boundary
  - migration from an empty database to the current schema
- Use unique tenants per test or per worker. Seed through factories that make
  the tenant explicit, and never rely on data created by another test.
- Isolate tests with a transaction rollback per test or a schema/database per
  worker. Ensure the cleanup strategy works with connection pooling.
- Run tests that share a database in parallel only when their data is isolated.
  A test that passes alone but fails in parallel is a real defect in isolation,
  not a reason to disable parallelism globally.
- Exercise concurrency with real parallel requests or transactions: two
  checkouts for the last unit, two refunds for the same line, two invoice
  allocations for one tenant.
- Mock external payment providers at the adapter boundary and verify both
  success and failure paths. Do not call a real provider from CI.
- Assert the response status, error code, and persisted state. Do not assert
  only that no exception was thrown.

## End-to-end tests

Use the project's existing browser tool (Playwright or Cypress). Cover these
journeys:

1. Sign in and reach the correct store and role.
2. Scan or search a product, change quantity, and verify the server total.
3. Apply an allowed discount, and verify that an over-limit discount requires
   manager approval.
4. Complete a split payment (for example cash plus card), verify change, and
   open the invoice/receipt.
5. Return part of the sale, verify the refund, credit note, and stock change.
6. Attempt a refund or stock write-off as a cashier and confirm it is denied.
7. Attempt to open another tenant's sale or invoice directly by URL and confirm
   it is not found.
8. Complete a stock adjustment and verify the resulting on-hand quantity.
9. Verify the cart survives a failed payment and a safe retry does not
   double-charge.
10. Verify the POS layout and keyboard flow at a tablet viewport.

E2E rules:

- Create an isolated tenant and store for the run. Seed through the API or
  documented factories; do not reuse production data.
- Select elements by role, accessible name, or label first. Add a stable
  `data-testid` only when no meaningful accessible selector exists.
- Do not use fixed sleeps. Rely on web-first assertions and explicit waits for
  the state you need.
- Do not assert on implementation details, internal network calls, or CSS
  classes.
- Capture a trace, screenshot, and console/network logs on failure. Keep videos
  only if they do not mask the root cause.
- Run against a production-like build, not the dev server, for the release
  gate.
- Use the payment provider's sandbox or a deterministic fake. Never hit live
  payment endpoints.
- Test at least one narrow viewport and one keyboard-only checkout path.
- Keep test data free of real customer PII and real card data.
- Investigate and fix flaky tests. If quarantine is unavoidable, assign an
  owner and an expiry date; do not hide the failure with unlimited retries.

## Test design

- Follow arrange-act-assert. A test should have one clear reason to fail.
- Name tests by behavior and condition:
  `applies inclusive tax after a line discount` rather than `test sale 2`.
- Build data with factories that accept overrides. Keep defaults valid and make
  the fields relevant to the test explicit.
- Avoid shared mutable fixtures and test-order dependencies. Generate unique
  values for barcodes, emails, and invoice series.
- Do not put branching or loops in tests unless the test is genuinely
  table-driven.
- Prefer assertions on user-visible or contract-visible outcomes over private
  method calls.
- Do not use snapshots for business rules, money, tax, or permissions. Use
  them only for stable serialized output where a reviewer can understand the
  diff.
- Avoid over-mocking. A test that mocks the service, repository, and clock
  often proves only that the mocks were called.
- Verify a regression test fails without the fix. If it passes both ways, it
  does not cover the bug.
- Use coverage to find untested branches, not as a substitute for scenario
  design. Require critical-path coverage and review uncovered error paths.
- Keep the suite fast enough to run locally. Move slow E2E cases to a merge or
  nightly gate rather than deleting them.
- Test error paths and permissions as thoroughly as happy paths.

## RetailFlow test matrix

| Area | Unit | Integration | E2E |
| --- | --- | --- | --- |
| Barcode normalization and lookup errors | Yes | Yes | Yes |
| Line math, discount allocation, rounding | Yes | - | - |
| Tax inclusive, exclusive, exempt, rounding | Yes | Yes | Yes |
| Payment states, split tender, change | Yes | Yes | Yes |
| Checkout transaction and rollback | - | Yes | - |
| Invoice numbering and snapshot | Yes | Yes | Yes |
| Return caps, refund math, restock | Yes | Yes | Yes |
| Stock ledger and concurrency | Yes | Yes | Yes |
| Tenant isolation and IDOR | - | Yes | Yes |
| RBAC and approval thresholds | Yes | Yes | Yes |
| Idempotent replay and duplicate prevention | - | Yes | Yes |
| Auth, session invalidation, reset tokens | Yes | Yes | Yes |
| Responsive and keyboard checkout | - | Component | Yes |

## Workflow

1. Identify the behavior, the risk, and the cheapest test level that proves it.
2. For a bug, write a failing regression test before changing the code.
3. Build the smallest valid fixture for the scenario, with an explicit tenant.
4. Assert the observable outcome and the important persisted state.
5. Run the focused test, then the full affected suite.
6. For concurrency or transaction changes, run the integration suite against
   real PostgreSQL.
7. For POS UI changes, complete the manual smoke path and check keyboard and
   narrow viewport behavior.
8. Update CI gates and documentation if the test strategy changed.

## Validation requirements

Before merging:

- Typecheck and lint pass.
- All unit, integration, and affected E2E tests pass locally.
- No `.only` or unexplained `.skip` remains.
- New behavior has a test that fails without the implementation.
- Money, tax, discount, return, and permission branches are covered.
- Integration tests run against PostgreSQL with real migrations.
- Concurrency tests cover stock, payments, and invoice numbering where those
  paths changed.
- Cross-tenant and permission-denied cases are tested for new endpoints and
  queries.
- E2E tests pass three consecutive runs for a changed critical flow.
- No secrets, real tokens, production data, or customer PII are committed.
- CI runs typecheck, lint, unit, integration, and the agreed E2E smoke set.
- A failure is diagnosable from the test name, assertion, and captured trace.

## Common mistakes

- Mocking the database and then claiming transaction or constraint coverage.
- Testing implementation details and breaking tests on every refactor.
- Shared database rows or test order dependence.
- Fixed sleeps and arbitrary timeouts instead of state-based waits.
- Selecting elements by CSS class or brittle DOM path.
- Testing every calculation through the browser instead of unit tests.
- Only testing the happy path, or only testing validation on the client.
- Comparing floating-point money values with strict equality.
- Depending on the current date, timezone, locale, or random data.
- Reusing a tenant or invoice series across parallel tests and causing
  collisions.
- Calling a real payment provider or using real card data in tests.
- Unlimited retries that hide a flaky test.
- Coverage theater: high global coverage with no assertions on critical rules.
- A regression test that passes before the fix.
- Forgetting to test rollback after a partial failure.
- No test for idempotent replay or concurrent invoice allocation.
- Skipping accessibility, keyboard, and narrow-viewport checks for POS UI.
- Leaving skipped tests or debug logging in the suite.
