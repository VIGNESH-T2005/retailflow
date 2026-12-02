# RetailFlow

RetailFlow is a multi-tenant retail operations platform for point of sale, inventory, purchasing,
customers, staff, and reporting.

This repository is currently at **Phase 4: point-of-sale checkout**. The workspace, web client,
API, shared contracts, database, authentication, organizations, memberships, branches, RBAC, audit
logging, product catalog, branch inventory, stock ledger, customers, GST settings, checkout, split
payments, invoices, thermal receipts, and their tests are implemented.

## What is included

- npm workspaces for the web app, API, shared contracts, and TypeScript presets.
- React 19, Vite, Tailwind CSS 4, and shadcn/ui primitives with a responsive application shell.
- Express 5 with request IDs, structured Pino logging, Helmet, an explicit CORS allowlist, and
  centralized error handling.
- Prisma 7 with the PostgreSQL driver adapter, reviewed migrations, an idempotent development seed,
  and a database readiness probe.
- Argon2id password hashing, server-side sessions with opaque HttpOnly cookies, and login/register
  rate limiting.
- Multi-tenant organizations with branch records, fixed system roles, permission checks, and
  append-only audit logs.
- Categories and products with normalized unique SKUs and barcodes, soft archiving, decimal prices,
  and validated tax and unit metadata.
- Branch inventory provisioned automatically, an append-only stock ledger, transactional stock
  adjustments with row locking, and low-stock queries.
- Customer records and per-organization GST settings with inclusive or exclusive pricing, an
  invoice prefix, and an atomic invoice counter.
- Barcode-first POS checkout with fast product search, cart editing, absolute line discounts,
  split cash/UPI/card payments, cash tender and change, customer selection, notes, and idempotent
  retries.
- Transactional sales that snapshot monetary values and tax rates, lock inventory before writing
  `SALE` stock movements, allocate invoice numbers without `MAX()+1`, and validate every total
  again at commit.
- An 80 mm thermal receipt view backed by the immutable invoice snapshot, with browser print styles.
- Runtime-validated API contracts shared by the client and server with Zod.
- A dark-first UI with session-gated login, a live POS register, recent-sale invoice replay, and
  real web/API/PostgreSQL status. There is no mock business data or placeholder feature UI.
- ESLint, Prettier, strict TypeScript, Vitest, Supertest, and real-PostgreSQL integration tests.

## Requirements

- Node.js **22.12 or newer** (`.nvmrc` uses Node 22).
- npm **10 or newer**.
- PostgreSQL **16 or newer**, either local or through Docker.

## Quick start

```bash
npm install
cp .env.example .env
docker compose up -d postgres
npm run db:migrate:deploy
npm run db:seed
npm run dev
```

Set `SEED_PASSWORD` in `.env` before seeding. The seed creates two isolated demonstration
organizations with owner, manager, and cashier accounts, catalog products, opening stock, customers,
and default GST settings. It refuses to run when `NODE_ENV=production`.

Open http://localhost:5173, sign in with a seeded account such as `cashier@riverside.test`, and
choose **Point of sale**. The password is the `SEED_PASSWORD` value you configured.

On Windows PowerShell, copy the environment file with:

```powershell
Copy-Item .env.example .env
```

The development stack is then available at:

| Service       | URL                                       |
| ------------- | ----------------------------------------- |
| Web client    | http://localhost:5173                     |
| API liveness  | http://localhost:4000/api/v1/health/live  |
| API readiness | http://localhost:4000/api/v1/health/ready |
| PostgreSQL    | `localhost:5432` by default               |

Vite proxies `/api` requests to the API, so the browser can use same-origin requests in development.

If Docker is not available, create a PostgreSQL database and role that match `.env`, or point
`DATABASE_URL` at an existing database, then run `npm run db:migrate:deploy`.

## Configuration

All local configuration lives in one gitignored `.env` file at the repository root. The API loads it
by walking up from its source directory, and Vite uses it through `envDir`. Platform-provided
environment variables take precedence over values in the file.

| Variable             | Purpose                                                 | Example                 |
| -------------------- | ------------------------------------------------------- | ----------------------- |
| `HOST`               | API bind address                                        | `0.0.0.0`               |
| `PORT`               | API port                                                | `4000`                  |
| `LOG_LEVEL`          | Pino log level                                          | `info`                  |
| `DATABASE_URL`       | PostgreSQL connection string used by Prisma             | `postgresql://...`      |
| `TEST_DATABASE_URL`  | Isolated database used by integration tests             | `.../retailflow_test`   |
| `SESSION_TTL_HOURS`  | Absolute server-side session lifetime                   | `168`                   |
| `SESSION_IDLE_HOURS` | Inactivity timeout before a session is revoked          | `24`                    |
| `SEED_PASSWORD`      | Password assigned to development seed accounts          | long local-only value   |
| `CORS_ORIGIN`        | Comma-separated browser origins allowed to call the API | `http://localhost:5173` |
| `VITE_API_URL`       | API base path or absolute URL used by the web client    | `/api/v1`               |
| `API_PROXY_TARGET`   | Vite development proxy target                           | `http://localhost:4000` |
| `POSTGRES_*`         | Local Docker PostgreSQL settings                        | see `.env.example`      |

`CORS_ORIGIN` must contain explicit origins; wildcard origins are rejected because credentialed
requests are enabled. Use long random values for PostgreSQL credentials outside local development,
and never commit the real `.env` file.

Do not set `NODE_ENV` in `.env`. Vite uses its command mode for development and production builds,
and a `NODE_ENV` value in the shared file would cause the production build to include development
React code. The API defaults to `development`; set `NODE_ENV=production` in the deployment
environment only.

## Workspace layout

```text
RetailFlow/
├── apps/
│   ├── api/                  Express API, Prisma schema, migrations, and tests
│   └── web/                  React client, routes, UI components, and API client
├── packages/
│   ├── config/               Shared strict TypeScript presets
│   └── contracts/            Zod schemas and inferred API types
├── .env.example              Safe local configuration template
├── compose.yaml              PostgreSQL development service
└── package.json              Workspace scripts and tooling
```

The API follows a modular structure: controllers/routes, services, repositories, and Prisma access
will be added by feature. Cross-cutting concerns live in `src/config`, `src/lib`, and
`src/middleware`. Tenant-scoped routes will use `/api/v1/orgs/:orgId/...`, with explicit branch
scope where needed.

## Root commands

| Command                     | Description                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `npm run dev`               | Generate Prisma, build contracts, then run contracts, API, and web                      |
| `npm run dev:web`           | Start only the Vite client                                                              |
| `npm run dev:api`           | Start only the API in watch mode                                                        |
| `npm run build`             | Build contracts, API, and web for production                                            |
| `npm run typecheck`         | Generate Prisma and type-check every workspace                                          |
| `npm run lint`              | Run ESLint with zero warnings allowed                                                   |
| `npm run format`            | Format the repository with Prettier                                                     |
| `npm run format:check`      | Verify formatting without changing files                                                |
| `npm test`                  | Run API unit, HTTP, and PostgreSQL integration tests                                    |
| `npm run verify`            | Run formatting, lint, type checks, tests, and builds                                    |
| `npm run db:migrate:dev`    | Create and apply a development migration                                                |
| `npm run db:migrate:deploy` | Apply committed migrations                                                              |
| `npm run db:seed`           | Upsert demo organizations, users, roles, branches, catalog, customers, and GST settings |
| `npm run db:studio`         | Open Prisma Studio                                                                      |
| `npm run db:generate`       | Regenerate the Prisma client                                                            |

The generated Prisma client is written to `apps/api/src/generated/prisma` and is intentionally
gitignored. Run `npm run db:generate` after changing the Prisma schema.

## API foundation

### Liveness

```http
GET /api/v1/health/live
```

Returns `200` while the API process is running. It never queries the database.

```json
{
  "data": {
    "status": "ok",
    "service": "retailflow-api",
    "version": "0.1.0",
    "environment": "development",
    "timestamp": "2026-11-30T12:00:00.000Z",
    "uptimeSeconds": 42
  }
}
```

### Readiness

```http
GET /api/v1/health/ready
```

Returns `200` when PostgreSQL answers a `SELECT 1` probe, or `503` with the same payload shape and a
`degraded` status when it does not. The response is always validated against the shared contract by
the web client.

```json
{
  "data": {
    "status": "ok",
    "service": "retailflow-api",
    "version": "0.1.0",
    "environment": "development",
    "timestamp": "2026-11-30T12:00:00.000Z",
    "uptimeSeconds": 42,
    "checks": {
      "database": {
        "status": "up",
        "latencyMs": 3
      }
    }
  }
}
```

### Authentication

| Method | Endpoint                | Purpose                                         |
| ------ | ----------------------- | ----------------------------------------------- |
| `POST` | `/api/v1/auth/register` | Create an account and start a session           |
| `POST` | `/api/v1/auth/login`    | Verify credentials and start a session          |
| `POST` | `/api/v1/auth/logout`   | Revoke the current session and clear the cookie |
| `GET`  | `/api/v1/auth/me`       | Return the current user and their organizations |

Passwords are hashed with Argon2id. Sessions are server-side records; the browser receives a random
opaque token in a `retailflow_session` cookie, while the database stores only its SHA-256 hash. The
cookie is `HttpOnly`, `SameSite=Lax`, `Secure` in production, and has a `Path=/` scope. Login and
registration are rate-limited. Cookie-authenticated writes also require a trusted `Origin` header
when a browser supplies one.

Authenticated responses include the user's organizations, role key, and effective permissions.
Sessions are revoked on logout, absolute expiry, inactivity expiry, or account disablement.

### Organizations and RBAC

| Method   | Endpoint                                  | Required permission |
| -------- | ----------------------------------------- | ------------------- |
| `POST`   | `/api/v1/orgs`                            | Authenticated       |
| `GET`    | `/api/v1/orgs`                            | Authenticated       |
| `GET`    | `/api/v1/orgs/:orgId`                     | `organization:read` |
| `GET`    | `/api/v1/orgs/:orgId/members`             | `member:read`       |
| `POST`   | `/api/v1/orgs/:orgId/members`             | `member:manage`     |
| `PATCH`  | `/api/v1/orgs/:orgId/members/:membership` | `member:manage`     |
| `DELETE` | `/api/v1/orgs/:orgId/members/:membership` | `member:manage`     |
| `GET`    | `/api/v1/orgs/:orgId/branches`            | `branch:read`       |
| `POST`   | `/api/v1/orgs/:orgId/branches`            | `branch:manage`     |
| `GET`    | `/api/v1/orgs/:orgId/roles`               | `role:read`         |

Organizations are created with four system roles, an owner membership, and a `MAIN` branch. Members
must already have a RetailFlow account. Owners manage every role; administrators can manage managers
and cashiers but cannot create administrators, change administrators, or alter the owner. No member
can change or remove their own membership through these endpoints.

| Role      | Summary                                                           |
| --------- | ----------------------------------------------------------------- |
| `owner`   | Full organization control, including membership and settings      |
| `admin`   | Manages people, branches, catalog, sales, and operational reports |
| `manager` | Runs day-to-day store operations and can view the team            |
| `cashier` | Creates sales, manages customers, and views catalog and branches  |

Every tenant route resolves `/api/v1/orgs/:orgId` through the authenticated user's active membership.
A missing, suspended, or foreign membership returns `404` so the API never reveals whether another
organization exists. Authenticated users who lack a permission on their own organization receive
`403`. PostgreSQL triggers additionally enforce that a membership role belongs to the same
organization and that audit rows cannot be updated or deleted.

### Product catalog

| Method   | Endpoint                                        | Required permission |
| -------- | ----------------------------------------------- | ------------------- |
| `GET`    | `/api/v1/orgs/:orgId/categories`                | `product:read`      |
| `POST`   | `/api/v1/orgs/:orgId/categories`                | `product:manage`    |
| `GET`    | `/api/v1/orgs/:orgId/categories/:categoryId`    | `product:read`      |
| `PATCH`  | `/api/v1/orgs/:orgId/categories/:categoryId`    | `product:manage`    |
| `DELETE` | `/api/v1/orgs/:orgId/categories/:categoryId`    | `product:manage`    |
| `GET`    | `/api/v1/orgs/:orgId/products`                  | `product:read`      |
| `POST`   | `/api/v1/orgs/:orgId/products`                  | `product:manage`    |
| `GET`    | `/api/v1/orgs/:orgId/products/:productId`       | `product:read`      |
| `GET`    | `/api/v1/orgs/:orgId/products/barcode/:barcode` | `product:read`      |
| `PATCH`  | `/api/v1/orgs/:orgId/products/:productId`       | `product:manage`    |
| `DELETE` | `/api/v1/orgs/:orgId/products/:productId`       | `product:manage`    |

Products carry a name, SKU, optional barcode, category, cost price, selling price, tax category,
unit, status, and reorder point. Prices accept up to four decimal places and quantities up to three;
the API returns both as fixed-scale decimal strings (`"1.9900"` and `"12.500"`). SKUs and barcodes
are trimmed, uppercased, and unique per organization, and category names are case-insensitively
unique. `GET /products` supports `page`, `pageSize`, `q`, `categoryId`, and `status` filters.

Deleting a product archives it instead of removing history: the record and its stock ledger stay
intact, but barcode lookup and low-stock alerts ignore archived products. A category that still
contains products cannot be deleted. Foreign category, product, and branch identifiers return `404`
within the tenant boundary.

### Inventory

| Method | Endpoint                                    | Required permission |
| ------ | ------------------------------------------- | ------------------- |
| `GET`  | `/api/v1/orgs/:orgId/inventory`             | `product:read`      |
| `GET`  | `/api/v1/orgs/:orgId/inventory/low-stock`   | `product:read`      |
| `GET`  | `/api/v1/orgs/:orgId/inventory/movements`   | `product:read`      |
| `POST` | `/api/v1/orgs/:orgId/inventory/adjustments` | `inventory:adjust`  |

Every branch/product pair has an inventory level. PostgreSQL triggers provision levels when branches
or products are created, and applying a stock movement updates the corresponding level in the same
statement. `GET /inventory` and `GET /inventory/low-stock` support `page`, `pageSize`, and
`branchId`; the inventory list also accepts `productId` and `q`, while low-stock results only include
active branches and active products whose reorder point is reached.

`GET /inventory/movements` returns ledger history newest-first and accepts `branchId`, `productId`,
`type`, `reason`, `from`, `to`, `page`, and `pageSize`. A stock adjustment accepts a signed
`quantityDelta`, a `reason`, and an optional note. Adjustments run in one transaction: the inventory
row is locked, the resulting quantity is validated as non-negative, the ledger row is inserted, and
an audit entry is written. Concurrent adjustments therefore serialize instead of overwriting each
other, and the database rejects negative stock even for direct SQL.

The stock ledger is append-only. `quantity_after` is computed by a trigger, and updates or deletes on
`stock_movements` fail with a constraint error.

### Customers and GST settings

| Method  | Endpoint                                    | Required permission   |
| ------- | ------------------------------------------- | --------------------- |
| `GET`   | `/api/v1/orgs/:orgId/customers`             | `customer:read`       |
| `POST`  | `/api/v1/orgs/:orgId/customers`             | `customer:manage`     |
| `GET`   | `/api/v1/orgs/:orgId/customers/:customerId` | `customer:read`       |
| `PATCH` | `/api/v1/orgs/:orgId/customers/:customerId` | `customer:manage`     |
| `GET`   | `/api/v1/orgs/:orgId/tax-settings`          | `organization:read`   |
| `PATCH` | `/api/v1/orgs/:orgId/tax-settings`          | `organization:manage` |

Customers support a name, optional phone, email, GSTIN, and address. The customer list accepts `q`
(name, phone, email, or GSTIN) and `limit`. GSTIN values are trimmed and uppercased. Invoices copy
the customer details they were issued with, so later customer edits never rewrite old invoices.

Each organization is provisioned with one `TaxSetting`. Defaults are an 1800 bps standard GST rate,
a 500 bps reduced rate, tax-exclusive pricing, invoice prefix `INV`, and invoice sequence `0`.
Owners and administrators can change the rates, switch to tax-inclusive pricing, and update the
seller legal name, GSTIN, address, and invoice prefix. Invoice numbers are allocated with an atomic
`UPDATE ... RETURNING` on the counter row in the checkout transaction; the API never uses
`MAX(...) + 1`.

### POS checkout and sales

| Method | Endpoint                                            | Required permission |
| ------ | --------------------------------------------------- | ------------------- |
| `GET`  | `/api/v1/orgs/:orgId/pos/products/search`           | `product:read`      |
| `GET`  | `/api/v1/orgs/:orgId/pos/products/barcode/:barcode` | `product:read`      |
| `POST` | `/api/v1/orgs/:orgId/sales`                         | `sale:create`       |
| `GET`  | `/api/v1/orgs/:orgId/sales`                         | `sale:create`       |
| `GET`  | `/api/v1/orgs/:orgId/sales/:saleId`                 | `sale:create`       |
| `GET`  | `/api/v1/orgs/:orgId/sales/:saleId/invoice`         | `sale:create`       |

`GET /pos/products/search` accepts `branchId`, optional `q`, and `limit`. It searches active product
names, SKUs, and barcodes and returns each product's price, tax category, unit, and branch stock.
`GET /pos/products/barcode/:barcode` is an exact lookup used by USB keyboard-wedge scanners; unknown
or archived barcodes return `404`.

Checkout requires a unique `Idempotency-Key` header:

```http
POST /api/v1/orgs/:orgId/sales
Idempotency-Key: pos-7f6a2c64-1f8d-4f0e-9a5d-5fb8c1e9d2a1
Content-Type: application/json
```

```json
{
  "branchId": "8c1f4f3c-3d1e-4b8e-9f2a-6a0f8e7d5c41",
  "customerId": "2b9d9b1a-6c7e-4f5d-8e2a-0b1c2d3e4f50",
  "items": [
    {
      "productId": "3e7a9c22-1b4d-4e6f-8a90-2c3d4e5f6a71",
      "quantity": "2.000",
      "discount": "20.0000"
    }
  ],
  "payments": [
    { "method": "UPI", "amount": "200.0000", "reference": "upi-42" },
    { "method": "CASH", "amount": "64.9000", "tenderedAmount": "100.0000" }
  ],
  "notes": "Office order"
}
```

The server ignores client-calculated totals and recomputes every line from the saved product price,
tax category, and organization GST settings using the shared decimal calculation module. A line
discount is an absolute amount and cannot exceed that line's gross amount. Tax-exclusive prices add
GST to the line; tax-inclusive prices extract it, and `subtotal` always means net before tax. The
API returns the sale, its captured payments, and the issued invoice with the same four-decimal
strings.

Payment methods are `CASH`, `UPI`, and `CARD`. Captured payment amounts must equal the sale total.
Only cash accepts `tenderedAmount`; the API records `changeAmount` as tender minus the cash payment.
A cash tender below its payment amount, a non-cash tender, a discount over the line, or a mismatched
payment total returns `400 VALIDATION_ERROR` with a stable detail code. Insufficient branch stock
returns `409 CONFLICT` with an `INSUFFICIENT_STOCK` detail.

Checkout runs in one transaction: it serializes retries of the same idempotency key, validates the
branch, customer, and active products, locks inventory rows in deterministic product order,
rechecks stock, allocates the invoice number, inserts the sale and snapshots, writes negative
`SALE` stock movements, and records an audit entry. The stock trigger applies those movements to
`inventory_levels` and fills `quantity_after`. A failed checkout leaves no sale, invoice, payment, or
stock ledger row behind. Concurrent checkouts for the same stock serialize; the loser gets `409`
instead of overselling.

Replaying the same `Idempotency-Key` with the same request returns the original sale with
`Idempotent-Replay: true` and status `200`. Reusing the key with a different request returns `409
CONFLICT`. Sale financial fields, sale items, payments, and invoices are append-only after commit,
and deferred database triggers validate line arithmetic, payment sums, amount paid, and cash change
at transaction commit.

`GET /sales` returns newest-first sales with optional `branchId`, `customerId`, `page`, and
`pageSize`. Sale detail and invoice endpoints include the original invoice snapshot. The web
register uses that snapshot for the 80 mm receipt, not current product or customer data.

### Errors

Expected and unexpected failures use one envelope, and every response carries an `X-Request-Id`
header:

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Route GET /api/v1/unknown was not found.",
    "requestId": "8d4b7c3e-2c4f-4a8f-9a5c-3f83e2a0e9c1"
  }
}
```

Validation errors include a `details` array. Internal error messages are never exposed to clients;
the full error and request ID are written to the structured server log.

## Database

Prisma 7 uses the `@prisma/adapter-pg` driver adapter and reads the datasource URL from
`apps/api/prisma7.config.ts`. Migrations live in `apps/api/prisma/migrations`. The identity and
tenancy migration includes permission reference data, check constraints, the membership/role
organization trigger, and the append-only audit-log trigger. The catalog migration adds tenant-safe
composite foreign keys and catalog constraints. The inventory-invariants migration adds level
provisioning, ledger application, negative-stock protection, and append-only enforcement. The POS
migration adds customers, tax settings, sales, sale items, captured payments, invoices, the sale
link on stock movements, customer permissions, GST backfill, invoice and payment checks, deferred
sale-total validation, financial immutability, and append-only sale/invoice triggers.

Schema changes should be made with `npm run db:migrate:dev`, reviewed with their SQL, and applied in
deployment with `npm run db:migrate:deploy`.

The development seed is idempotent and creates:

| Organization     | Slug               | Accounts                                                                   | Demo data                                 |
| ---------------- | ------------------ | -------------------------------------------------------------------------- | ----------------------------------------- |
| Riverside Market | `riverside-market` | `owner@riverside.test`, `manager@riverside.test`, `cashier@riverside.test` | Produce, Beverages, Bakery, two customers |
| Summit Outdoors  | `summit-outdoors`  | `owner@summit.test`, `manager@summit.test`, `cashier@summit.test`          | Camping, Drinkware, two customers         |

Each organization receives demonstration products, an opening stock movement on its `MAIN` branch,
and a default GST setting. Every seed account uses `SEED_PASSWORD`. The seed refuses to run in
production and never prints the password or password hash.

Money values use PostgreSQL `NUMERIC` with `decimal.js`, and the API transports decimals as strings.
Prices and monetary totals are stored as `DECIMAL(14,4)`, quantities as `DECIMAL(14,3)`, and tax
rates as integer basis points. Checkout uses shared calculation code on both sides, idempotency
keys, deterministic inventory row locks, atomic invoice allocation, and commit-time database
validation.

## Tests

API tests run against a real PostgreSQL database. The test suite refuses to truncate a database whose
name does not end in `_test`. Create the database once:

```bash
# Local PostgreSQL
createdb -U retailflow retailflow_test

# Docker Compose
docker compose exec postgres createdb -U retailflow retailflow_test
```

`npm test` applies committed migrations to `TEST_DATABASE_URL` (falling back to
`retailflow_test` on `localhost:5432`) before running. The integration suites verify:

- Registration, normalized emails, Argon2id hashes, and hashed session tokens.
- Login, uniform invalid-credential responses, logout revocation, idle expiry, and disabled accounts.
- Organization creation, system roles, default branch, duplicate-slug handling, and audit entries.
- Owner/admin/manager/cashier permission boundaries and owner protection.
- Cross-organization reads and writes returning `404` without leaking organization details.
- Database-level role/tenant integrity and immutable audit rows.
- Category and product CRUD, normalized identifiers, decimal formatting, filtering, barcode lookup,
  soft archiving, and catalog permission boundaries.
- Automatic inventory provisioning, transactional stock adjustments, concurrent adjustment
  serialization, low-stock filtering, movement history filters, and cross-tenant isolation.
- Stock ledger consistency, append-only history, and database rejection of negative stock.
- POS discount, inclusive/exclusive GST, rounding, split payment, cash tender, and mismatch
  calculations.
- Split-payment checkout, invoice snapshots, immutable sale rows, exact stock movements, duplicate
  idempotency replay, conflicting request reuse, insufficient stock, and concurrent no-oversell
  behavior.
- Atomic invoice numbering under concurrency, barcode search, customer CRUD, GST setting
  permissions, cashier boundaries, and POS tenant isolation.

## Quality gates

Run every check with:

```bash
npm run verify
```

The suite covers liveness, readiness success and failure, request ID propagation, error envelopes,
malformed JSON, authentication, RBAC, audit immutability, catalog, inventory, POS calculation,
checkout concurrency, invoice preservation, and cross-tenant isolation. The workspace also builds
cleanly with strict TypeScript and zero lint warnings.

## Current boundaries

Not implemented yet, by design:

- Invitations, email verification, password reset, MFA, and SSO.
- Custom roles beyond the fixed system role catalog.
- Branch-scoped membership assignments and per-branch authorization.
- Product images, variants, bundles, suppliers, purchase orders, transfers, and stock counts.
- Returns, refunds, sale voids, credit notes, exchanges, and offline checkout.
- Payment gateway or UPI provider integrations, cash-drawer hardware, and card terminal drivers.
- Catalog, inventory, customer, and GST settings management screens beyond the POS register.
- Reporting, exports, end-of-day reconciliation, and analytics dashboards.

Sales, payments, invoices, and stock movements are intentionally append-only. Returns and voids
should be added as reversal records with their own audit trail rather than by mutating completed
sales.
