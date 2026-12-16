# RetailFlow

RetailFlow is a multi-tenant retail operations platform for point of sale, inventory, purchasing,
customers, staff, and reporting.

This repository is currently at **Phase 18: GST returns and HSN classification**.
The workspace, web client, API, shared contracts, database, authentication, organizations,
memberships, branches, RBAC, audit logging, product catalog, branch inventory, stock ledger,
inter-branch stock transfers, physical stock counts, customers, GST settings, checkout, split
payments, invoices, thermal receipts, suppliers, purchase orders, goods receipts, supplier invoices,
purchase returns, supplier payments, payables, operating expenses, sale returns, refunds, credit
notes, store credit, HSN classification, monthly GST summaries, append-only GST return filing,
same-day sale voids, exchanges,
the business settings screen, the overview dashboard, the day report, tender and GST reconciliation,
the `/gst` returns workspace, CSV exports, team administration, the audit activity log, branch
administration, branch profiles and operating hours, catalog and inventory administration, the
customer directory, and their tests are implemented.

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
- A `/team` screen for membership administration: summary counts, name/email search, role filters,
  an add-member dialog for existing accounts, protected inline role changes, removal confirmation,
  and a role/permissions reference. Reading requires `member:read`; changes require `member:manage`;
  only owners can assign or alter administrators.
- A `/activity` screen over the tenant audit trail: newest-first paginated events, search, action,
  outcome, and business-date filters, actor and target context, and a details dialog with metadata,
  request ID, IP address, and user agent. The endpoint requires `audit:read`; owners and
  administrators hold it, while managers and cashiers are denied.
- A `/branches` screen for the store directory: summary counts, name/code/contact search, active and
  inactive filters, branch creation, profile editing, and guarded deactivation or reactivation.
  Profiles hold an optional address, phone, email, and operating hours, shown in the directory and
  validated before saving. Reading requires `branch:read`; changes require `branch:manage`, and the
  last active branch cannot be deactivated. Every change is recorded in the audit trail.
- Categories and products with normalized unique SKUs and barcodes, optional 4, 6, or 8 digit HSN
  codes, soft archiving, decimal prices, and validated tax and unit metadata.
- Branch inventory provisioned automatically, an append-only stock ledger, transactional stock
  adjustments with row locking, and low-stock queries.
- Customer records and per-organization GST settings with inclusive or exclusive pricing, an
  invoice prefix, and an atomic invoice counter.
- Indian retail defaults everywhere: `INR` with the rupee symbol and Indian digit grouping,
  `en-IN` copy, `Asia/Kolkata` business dates, `DD/MM/YYYY` dates, and a 24-hour clock. Database
  timestamps stay in UTC and money stays decimal.
- A `GstScheme` per invoice: `INTRA_STATE` receipts split tax into CGST and SGST, while
  `INTER_STATE` receipts show IGST. Historical invoices without a saved scheme keep a generic
  `GST` label instead of being relabelled.
- Barcode-first POS checkout with fast product search, cart editing, absolute line discounts,
  split cash/UPI/card/store-credit payments, cash tender and change, customer selection with a live
  credit balance, notes, and idempotent retries.
- Transactional sales that snapshot monetary values and tax rates, lock inventory before writing
  `SALE` stock movements, allocate invoice numbers without `MAX()+1`, and validate every total
  again at commit.
- An 80 mm thermal receipt view backed by the immutable invoice snapshot, with browser print styles.
- Partial and full sale returns against original invoice lines. Return prices, discounts, and GST come
  from the sale-line snapshot, and the final remaining quantity refunds the exact remainder.
- Return dispositions per line: `RESTOCK` writes `RETURN` / `CUSTOMER_RETURN` movements, while
  `WRITE_OFF` records the damage without increasing branch stock.
- Refunds allocated back to the original captured tenders in payment order, capped by each tender's
  unrefunded balance, with `CASH`, `UPI`, and `CARD` recorded as separate refund rows. A return can
  instead issue the whole refund to the sale customer's store credit, and refunds of store-credit
  tenders always return to store credit rather than cash.
- Customer store credit with an append-only ledger of `ISSUE`, `REDEEM`, and `RESTORE` entries.
  Balances are derived from the ledger, checkout validates a redemption under a customer row lock,
  and voiding a store-credit sale restores the exact amount. Insufficient credit returns
  `409 CONFLICT` with an `INSUFFICIENT_STORE_CREDIT` detail.
- Approval workflow: cashiers create `PENDING_APPROVAL` requests, while owners, admins, and managers
  with `sale:refund` auto-approve and complete their own returns. Managers can approve or reject
  pending requests with a reason.
- `RET-000001` return numbers and `CN-000001` GST credit notes issued from configurable atomic
  sequences. Credit notes snapshot the seller, customer, invoice, return lines, tax split, refunds,
  and timestamp for reprinting.
- Same-day sale voids that reverse a completed sale in full. A `VOID-000001` document transitions the
  sale and its invoice to `VOIDED`, refunds every original tender, writes positive `RETURN` stock
  movements for all lines, and keeps the sale, invoice, refunds, stock ledger, and audit trail
  immutable. Owners, administrators, and managers hold `sale:void`; a sale with completed returns
  cannot be voided.
- Exchanges that settle a completed return and a replacement sale in one transaction. The return is
  refunded in full with a GST credit note and restocks first, then the replacement sale is priced from
  current tax settings and paid in full. An `EXC-000001` document records the net settlement as
  `CUSTOMER_PAYS`, `STORE_REFUNDS`, or `EVEN` and links the return, credit note, and replacement
  invoice.
- A `/returns` screen with completed-sale selection, return/exchange mode toggle, per-line quantity
  and disposition controls, a refund-destination choice between the original tender and store credit,
  live refund estimates, approval/rejection actions, return history, printable credit notes, a void
  confirmation dialog, an exchange builder with a replacement cart and settlement summary, and
  exchange history. The POS receipt dialog links straight to the selected sale's return flow.
- A server-computed day report for any business date and optional branch: gross and net sales, bill
  and item counts, GST grouped by rate and `INTRA_STATE`/`INTER_STATE` scheme, captured versus
  refunded tenders, returns, voids, exchanges, and pending return approvals. Business dates use the
  organization time zone, so the report rolls over at local midnight.
- Append-only `DC-000001` day closes that snapshot the complete day report together with the counted
  cash and variance. A branch and business date can be closed once, retries replay the original
  close, and a closed snapshot cannot be edited or reopened. Owners, administrators, and managers
  hold `report:read`; cashiers do not.
- Authenticated CSV exports for the line-level sales register and the GST summary, scoped by date
  range, branch, and tenant.
- A `/catalog` screen for the full product and category catalog: debounced search, category and
  status filters, pagination, create and edit dialogs with gross-margin feedback and optional HSN
  code entry, HSN display in the product table, archive confirmation, and an inline category manager.
  Manage actions require `product:manage`; other roles see a read-only catalog.
- A `/inventory` screen with branch stock levels, search, a low-stock filter, and a paginated
  append-only movement ledger. The adjustment dialog supports signed deltas or a physical counted
  quantity, previews the projected stock, and posts through the existing transactional adjustment
  API. Posting requires `inventory:adjust`.
- A `/transfers` screen for inter-branch stock movements: filterable history, a draft builder sourced
  from branch stock, and dispatch, receive, and cancel actions. Stock is deducted on dispatch, added
  on receipt, and never moved by drafts or cancellations.
- A `/stock-counts` screen for physical counts: pick a branch and products to snapshot expected
  quantities, enter counted quantities in a per-line grid, and save, post, or cancel the count.
  Drafts and cancellations never move stock; posting writes one `STOCK_COUNT` adjustment per variance
  line.
- A `/customers` searchable directory with name, phone, email, GSTIN, billing address, and current
  store-credit balance. Create and edit dialogs validate against the shared customer contracts, an
  append-only credit-history dialog lists every issue, redemption, and restoration with branch and
  running balance, and every role with `customer:read` can browse while `customer:manage` controls
  writes.
- An overview dashboard with today's takings and bill metrics compared with yesterday, a seven-day
  sales trend, payment-method split, low-stock watch, open purchase orders, and recent sales.
- A `/settings` screen for business identity, GSTIN, address, invoice prefix, standard and reduced
  GST rates, tax-inclusive pricing, and the default GST scheme. The dashboard shows the active
  treatment, and each new invoice snapshots it.
- Supplier registration with normalized tenant-unique names, contact details, payment terms, and
  active/inactive/archived status.
- Draft-first purchase orders with immutable ordered totals, explicit order/cancel transitions, and
  outstanding-quantity tracking per line.
- Idempotent goods receipts that lock stock, insert `RECEIPT` movements, and roll orders through
  partially received to fully received.
- Supplier invoice recording matched to received quantities, with due dates, duplicate-number
  protection, and commit-time over-invoice validation.
- Idempotent purchase returns that reduce stock through `RETURN` movements, enforce returnable
  quantities, and reject returns that would drive stock negative.
- Supplier payments allocated against one or more invoices, derived payable balances with `OPEN`,
  `PARTIALLY_PAID`, `OVERDUE`, and `PAID` statuses, overdue ageing in the organization timezone, and
  append-only voids that restore invoice balances without editing history.
- A `/payables` screen with outstanding and overdue summary tiles, invoice search, status and supplier
  filters, per-invoice payment allocation, recent payment history, and permission-aware record and
  void actions.
- Organization-scoped operating-expense categories seeded with Rent, Salaries, Utilities, Transport,
  Packaging, Store Maintenance, Marketing, and Miscellaneous. Categories can be created, renamed, and
  deactivated, and each expense keeps the category name it was recorded under.
- Append-only operating expenses with `EXP-000001` numbering, a branch, business date, payment method,
  optional reference and notes, and an organization-currency amount snapshot. Recording and voiding
  are idempotent, future dates are rejected, and void records preserve the reason, actor, and time.
- A `/expenses` screen with spend, cash-paid, category, and voided summary tiles, search and
  branch/category/method/status/date filters, a record dialog, a category manager, and permission-aware
  void actions. Reading requires `expense:read`; changes require `expense:manage`.
- Day reports include recorded expense count, total, and cash total. New day closes snapshot those
  figures and subtract cash expenses from expected drawer cash, while older day-close snapshots remain
  readable without the optional expense fields.
- Product HSN codes are snapshotted onto sale items, invoice snapshots, and credit-note snapshots at
  sale and return time. Historical documents without an HSN stay readable and group under an
  `Unclassified` HSN bucket in GST reporting.
- Monthly GST summaries computed from issued invoices and issued credit notes in the organization
  time zone, with net taxable value, CGST/SGST/IGST, invoice value, B2B/B2C party splits, rate-wise
  breakdowns, HSN-wise breakdowns, and explicit negative credit-note adjustments. Voided invoices and
  non-completed returns are excluded, and the month can be filtered by branch or viewed for all
  branches.
- Append-only `GST-000001` GST returns filed from the monthly summary. Filing is idempotent,
  serialized with advisory locks, numbered per organization, unique per period and branch (or per
  period for all-branch returns), rejects future GST periods, records a `gst.return_filed` audit
  entry, and stores an immutable snapshot protected by a database trigger.
- A `/gst` screen for monthly GST returns and HSN classification: month and branch filters, net
  liability summary cards, B2B/B2C, credit-note adjustment, rate-wise and HSN-wise tables, filing
  status, an append-only filing history, a confirmation dialog to file the selected period, and an
  authenticated CSV summary export. Reading requires `gst:read`; filing requires `gst:file`, held by
  owners, administrators, and managers, while cashiers have neither permission.
- GST summary CSV downloads for a period and optional branch, with `Summary`, `B2B`, `B2C`,
  `Credit notes`, `Rate`, and `HSN` sections, UTF-8 BOM, CRLF line endings, and a
  `gst-summary-<period>-<branchCode|all-branches>.csv` filename.
- Supplier, purchase-order, invoice-history, and return-history web screens with role-aware actions.
- Runtime-validated API contracts shared by the client and server with Zod.
- A warm Indian retail visual system: deep banana-leaf green, terracotta, marigold, ivory and
  pistachio surfaces, serif display headings, and subtle kolam and mandala motifs. All screens,
  including login, the dashboard, POS, purchasing, settings, and the 404 page, share the same
  responsive design tokens with light and dark modes.
- A session-gated login, a live POS register, recent-sale invoice replay, and real
  web/API/PostgreSQL status. There is no mock business data or placeholder feature UI.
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

Set `SEED_PASSWORD` in `.env` before seeding. The seed creates two isolated Tamil Nadu demonstration
organizations — Kaveri Fresh Market in Chennai and Nilgiri Outdoor Co. in Coimbatore — with owner,
manager, and cashier accounts, catalog products, opening stock, customers, suppliers, a demo purchase
order, and India-ready GST settings. It refuses to run when `NODE_ENV=production`.

Open http://localhost:5173, sign in with a seeded account such as `owner@riverside.test`, and choose
**Point of sale**, **Returns & refunds**, **Reports & reconciliation**, **Suppliers**, **Purchase
orders**, **Payables**, or **Expenses**. The password is the `SEED_PASSWORD` value you configured.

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
| `npm test`                  | Run API integration, web unit, and PostgreSQL tests                                     |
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
| `PATCH`  | `/api/v1/orgs/:orgId/branches/:branchId`  | `branch:manage`     |
| `GET`    | `/api/v1/orgs/:orgId/roles`               | `role:read`         |
| `GET`    | `/api/v1/orgs/:orgId/audit-logs`          | `audit:read`        |

Organizations are created with four system roles, an owner membership, and a `MAIN` branch. Members
must already have a RetailFlow account. Owners manage every role; administrators can manage managers
and cashiers but cannot create administrators, change administrators, or alter the owner. No member
can change or remove their own membership through these endpoints.

| Role      | Summary                                                                       |
| --------- | ----------------------------------------------------------------------------- |
| `owner`   | Full organization control, including membership and settings                  |
| `admin`   | Manages people, branches, catalog, purchasing, sales, and operational reports |
| `manager` | Runs day-to-day store operations and can view the team                        |
| `cashier` | Creates sales, manages customers, and views catalog and branches              |

Every tenant route resolves `/api/v1/orgs/:orgId` through the authenticated user's active membership.
A missing, suspended, or foreign membership returns `404` so the API never reveals whether another
organization exists. Authenticated users who lack a permission on their own organization receive
`403`. PostgreSQL triggers additionally enforce that a membership role belongs to the same
organization and that audit rows cannot be updated or deleted.

### Audit log

`GET /api/v1/orgs/:orgId/audit-logs` is a read-only, tenant-scoped view of the append-only audit
trail. It returns newest-first `data` plus `page`/`pageSize`/`total`/`totalPages` metadata. Supported
filters are `q` (case-insensitive action, target type, target ID, actor name, or actor email),
`action`, `actorUserId`, `targetType`, `outcome` (`SUCCESS` or `FAILURE`), and inclusive `from`/`to`
dates in `YYYY-MM-DD` form. Dates are interpreted as business days in the organization timezone and
are validated so the start cannot follow the end. There is no write endpoint; audit entries are
created inside the transactions they describe and remain immutable.

### Branch administration

`POST /api/v1/orgs/:orgId/branches` creates a branch with a normalized, organization-unique code and
provisions its inventory levels for every product. Branches can also carry an optional address,
phone, email, opening time, and closing time. `PATCH /api/v1/orgs/:orgId/branches/:branchId` updates
the name, contact profile, operating hours, or active status; codes are permanent because transfers,
counts, sales, and reports reference them. Branches are never deleted, so history stays intact.

Profiles accept a 500-character address, a 6–32 character phone, a valid email, and a 24-hour
`HH:MM` opening and closing time. Hours must be provided together, must differ, and may cross
midnight. PostgreSQL enforces the same time format and pairing constraints. Changes are recorded as
`branch.updated` entries with the changed field names and new values.

Deactivation blocks new sales, transfers, counts, purchase orders, and report selections at the
branch, while existing documents remain readable. The API rejects deactivating the last active
branch and serializes concurrent deactivations, so an organization always keeps at least one usable
branch. Renames, contact profile and operating-hours edits, and status changes write
`branch.updated`, `branch.deactivated`, or `branch.reactivated` audit entries inside the same
transaction. Reads require `branch:read`; mutations require `branch:manage`, and foreign-tenant
branch IDs return `404`.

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

Products carry a name, SKU, optional barcode, optional HSN code, category, cost price, selling price,
tax category, unit, status, and reorder point. HSN codes are optional and, when present, must be 4, 6,
or 8 digits; they are snapshotted on invoice and credit-note lines at sale and return time so later
catalog edits never rewrite issued documents. Prices accept up to four decimal places and quantities
up to three; the API returns both as fixed-scale decimal strings (`"1.9900"` and `"12.500"`). SKUs
and barcodes are trimmed, uppercased, and unique per organization, and category names are
case-insensitively unique. `GET /products` supports `page`, `pageSize`, `q`, `categoryId`, and
`status` filters.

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

### Stock transfers

| Method | Endpoint                                             | Required permission |
| ------ | ---------------------------------------------------- | ------------------- |
| `GET`  | `/api/v1/orgs/:orgId/transfers`                      | `product:read`      |
| `POST` | `/api/v1/orgs/:orgId/transfers`                      | `inventory:adjust`  |
| `GET`  | `/api/v1/orgs/:orgId/transfers/:transferId`          | `product:read`      |
| `POST` | `/api/v1/orgs/:orgId/transfers/:transferId/dispatch` | `inventory:adjust`  |
| `POST` | `/api/v1/orgs/:orgId/transfers/:transferId/receive`  | `inventory:adjust`  |
| `POST` | `/api/v1/orgs/:orgId/transfers/:transferId/cancel`   | `inventory:adjust`  |

Transfers move stock between two active branches of the same organization. A transfer starts as a
`DRAFT` and snapshots each item's name, SKU, unit, and quantity, so later catalog edits never rewrite
the document. Creation requires an `Idempotency-Key`: a matching replay returns the original transfer
with `Idempotent-Replay: true`, while reusing the key with a different payload returns
`409 CONFLICT`. Transfers number as `TR-000001` per organization.

Dispatching a draft locks the transfer row, validates source stock, writes `TRANSFER_OUT` movements,
and deducts the source branch level; receiving writes `TRANSFER_IN` movements and adds the stock at
the destination. Cancelling is allowed only from `DRAFT`, and neither a draft nor a cancellation moves
stock. `RECEIVED` and `CANCELLED` are final. The list supports `page`, `pageSize`, `status`,
`branchId` (either side of the route), and `q` (transfer number, note, or product). Archived products
can still be transferred so legacy stock can be consolidated. Database triggers enforce distinct
branches, positive quantities, one line per product, legal status transitions, append-only items, and
at most one stock-movement source document.

### Stock counts

| Method  | Endpoint                                           | Required permission |
| ------- | -------------------------------------------------- | ------------------- |
| `GET`   | `/api/v1/orgs/:orgId/stock-counts`                 | `product:read`      |
| `POST`  | `/api/v1/orgs/:orgId/stock-counts`                 | `inventory:adjust`  |
| `GET`   | `/api/v1/orgs/:orgId/stock-counts/:countId`        | `product:read`      |
| `PATCH` | `/api/v1/orgs/:orgId/stock-counts/:countId/counts` | `inventory:adjust`  |
| `POST`  | `/api/v1/orgs/:orgId/stock-counts/:countId/post`   | `inventory:adjust`  |
| `POST`  | `/api/v1/orgs/:orgId/stock-counts/:countId/cancel` | `inventory:adjust`  |

A stock count is a physical inventory session for one active branch. Creating a `DRAFT` count
snapshots each selected product's name, SKU, unit, and current branch quantity as the expected
quantity, so later catalog edits or stock movements never rewrite the snapshot. Creation requires an
`Idempotency-Key`: a matching replay returns the original count with `Idempotent-Replay: true`, while
reusing the key with a different payload returns `409 CONFLICT`. Counts number as `SC-000001` per
organization.

Counted quantities can be saved or cleared only while the count is a `DRAFT`; saving never moves
stock. Posting requires every line to be counted and re-checks current stock against the snapshot.
If any product moved after the count started, posting fails with `409 CONFLICT` and
`STALE_COUNT` details instead of overwriting newer movements. A successful post locks the counted
products in a stable order, writes one `ADJUSTMENT` / `STOCK_COUNT` movement per nonzero variance,
and leaves zero-variance lines untouched, so the ledger always explains the difference. Cancelling
is allowed only from `DRAFT`, and neither drafts nor cancellations move stock. `POSTED` and
`CANCELLED` are final. The list supports `page`, `pageSize`, `status`, `branchId`, and `q` (count
number, note, or branch). Database triggers enforce positive sequences, state/actor consistency,
item writes only while the parent is a draft, legal status transitions, append-only items, and at
most one stock-movement source document.

### Customers and GST settings

| Method  | Endpoint                                           | Required permission   |
| ------- | -------------------------------------------------- | --------------------- |
| `GET`   | `/api/v1/orgs/:orgId/customers`                    | `customer:read`       |
| `POST`  | `/api/v1/orgs/:orgId/customers`                    | `customer:manage`     |
| `GET`   | `/api/v1/orgs/:orgId/customers/:customerId`        | `customer:read`       |
| `PATCH` | `/api/v1/orgs/:orgId/customers/:customerId`        | `customer:manage`     |
| `GET`   | `/api/v1/orgs/:orgId/customers/:customerId/credit` | `customer:read`       |
| `GET`   | `/api/v1/orgs/:orgId/tax-settings`                 | `organization:read`   |
| `PATCH` | `/api/v1/orgs/:orgId/tax-settings`                 | `organization:manage` |

Customers support a name, optional phone, email, GSTIN, and address. The customer list accepts `q`
(name, phone, email, or GSTIN) and `limit`. GSTIN values are trimmed and uppercased. Invoices copy
the customer details they were issued with, so later customer edits never rewrite old invoices.
Customer responses include a derived `creditBalance`; the credit endpoint returns the current balance
and newest-first ledger history with the branch, running balance, linked sale, return, and payment,
and the acting user. Credit entries are tenant-wide and append-only, so they can never be edited or
deleted.

Each organization is provisioned with one `TaxSetting`. Defaults are an 1800 bps standard GST rate,
a 500 bps reduced rate, tax-exclusive pricing, invoice prefix `INV`, invoice sequence `0`, and the
`INTRA_STATE` GST scheme. Owners and administrators can change the rates, switch to tax-inclusive
pricing, update the seller legal name, GSTIN, address, and invoice prefix, and set the default GST
scheme from `/settings`. Invoice numbers are allocated with an atomic `UPDATE ... RETURNING` on the
counter row in the checkout transaction; the API never uses `MAX(...) + 1`.

Each invoice snapshots the GST scheme in force at checkout. Receipts for `INTRA_STATE` sales split
the tax into CGST and SGST; `INTER_STATE` sales print a single IGST line. Invoices issued before the
scheme was recorded keep the generic `GST` label, so a historical receipt is never restated under a
tax treatment it did not use. These settings support ordinary GST billing but are not a substitute
for professional tax advice or statutory filing software.

### Suppliers

| Method  | Endpoint                                    | Required permission |
| ------- | ------------------------------------------- | ------------------- |
| `GET`   | `/api/v1/orgs/:orgId/suppliers`             | `supplier:read`     |
| `POST`  | `/api/v1/orgs/:orgId/suppliers`             | `supplier:manage`   |
| `GET`   | `/api/v1/orgs/:orgId/suppliers/:supplierId` | `supplier:read`     |
| `PATCH` | `/api/v1/orgs/:orgId/suppliers/:supplierId` | `supplier:manage`   |

Suppliers store a name, contact name, phone, email, GSTIN, address, payment terms in days, notes,
and an `ACTIVE`, `INACTIVE`, or `ARCHIVED` status. Names are trimmed, collapsed, case-insensitively
unique per organization, and duplicate registration returns `409 CONFLICT`. The list supports
`page`, `pageSize`, `q` (name, contact, phone, email, or GSTIN), and `status`. Only active suppliers
can be added to new purchase orders, but historical documents keep their supplier snapshot. Owners,
administrators, and managers receive the supplier permissions by default; cashiers do not.

### Purchasing

| Method  | Endpoint                                                   | Required permission |
| ------- | ---------------------------------------------------------- | ------------------- |
| `GET`   | `/api/v1/orgs/:orgId/purchases`                            | `purchase:read`     |
| `POST`  | `/api/v1/orgs/:orgId/purchases`                            | `purchase:manage`   |
| `GET`   | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId`           | `purchase:read`     |
| `PATCH` | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId`           | `purchase:manage`   |
| `POST`  | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId/order`     | `purchase:manage`   |
| `POST`  | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId/cancel`    | `purchase:manage`   |
| `GET`   | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId/receipts`  | `purchase:read`     |
| `POST`  | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId/receipts`  | `purchase:manage`   |
| `GET`   | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId/invoices`  | `purchase:read`     |
| `POST`  | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId/invoices`  | `purchase:manage`   |
| `GET`   | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId/returns`   | `purchase:read`     |
| `POST`  | `/api/v1/orgs/:orgId/purchases/:purchaseOrderId/returns`   | `purchase:return`   |
| `GET`   | `/api/v1/orgs/:orgId/purchase-invoices`                    | `purchase:read`     |
| `GET`   | `/api/v1/orgs/:orgId/purchase-invoices/:supplierInvoiceId` | `purchase:read`     |
| `GET`   | `/api/v1/orgs/:orgId/purchase-returns`                     | `purchase:read`     |
| `GET`   | `/api/v1/orgs/:orgId/purchase-returns/:purchaseReturnId`   | `purchase:read`     |

Purchase orders are created as `DRAFT` with a `PO-000001` number, a branch, an active supplier, and
one or more product lines. Unit costs default to the product cost price when omitted. Draft orders
may be edited; once ordered, financial fields, supplier, branch, and items become immutable while
received and returned counters keep advancing. Voiding a draft or cancelling an ordered document
before its first receipt is explicit, and closed documents reject further receiving. The list accepts
`page`, `pageSize`, `q`, `supplierId`, `branchId`, `status`, `from`, and `to`.

Goods receipts require a unique `Idempotency-Key` header. A receipt locks the purchase order,
validates that each item belongs to it and does not exceed its outstanding quantity, locks inventory
rows in product order, writes `RECEIPT` stock movements with reason `RECEIPT`, updates received
counters, and moves the order to `PARTIALLY_RECEIVED` or `RECEIVED`. Replaying the same key returns
the original receipt with `Idempotent-Replay: true`; reusing the key with a different payload returns
`409 CONFLICT`. Receipts use the `GRN-000001` sequence.

Supplier invoices reference received quantities per line. The API rejects duplicate supplier invoice
numbers per organization, revalidates that invoiced quantity does not exceed received quantity, and
recomputes subtotal, tax, and total from the purchase order snapshots. A deferred constraint trigger
repeats the over-invoice check at commit.

Purchase returns require an `Idempotency-Key` header and a reason of `DAMAGED`, `EXPIRED`,
`WRONG_ITEM`, `EXCESS`, `QUALITY`, or `OTHER`. A return validates both the unreturned received
quantity and the current branch stock, locks inventory, writes negative `RETURN` movements with
reason `PURCHASE_RETURN`, and updates returned counters. Returns that would drive stock negative
fail with `409 CONFLICT` and an `INSUFFICIENT_STOCK` detail. Purchase documents and all stock
movements are append-only; mutable status transitions are the only updates.

### Supplier payments and payables

| Method | Endpoint                                                        | Required permission |
| ------ | --------------------------------------------------------------- | ------------------- |
| `GET`  | `/api/v1/orgs/:orgId/payables`                                  | `purchase:read`     |
| `GET`  | `/api/v1/orgs/:orgId/supplier-payments`                         | `purchase:read`     |
| `GET`  | `/api/v1/orgs/:orgId/supplier-payments/:supplierPaymentId`      | `purchase:read`     |
| `POST` | `/api/v1/orgs/:orgId/supplier-payments`                         | `supplier:pay`      |
| `POST` | `/api/v1/orgs/:orgId/supplier-payments/:supplierPaymentId/void` | `supplier:pay`      |

Payables are derived from supplier invoices: `amountPaid` is the sum of non-voided allocations and
`balanceDue` is the invoice total minus that amount, clamped at zero. Payables and their summary are
scoped to the organization currency so totals never mix currencies. Statuses are `PAID` when the
balance is zero, `OVERDUE` when a due date has passed in the organization timezone, `PARTIALLY_PAID`
when some money has been allocated, and `OPEN` otherwise. The list accepts `page`, `pageSize`,
`status` (`OUTSTANDING`, `OVERDUE`, or `PAID`), `supplierId`, and `q` (invoice number or supplier
name), and returns summary totals for the filtered set.

Recording a payment requires a unique `Idempotency-Key` header and a payment date, method (`CASH`,
`UPI`, `BANK_TRANSFER`, `CHEQUE`, or `CARD`), optional reference and notes, and one or more
allocations to invoices for the same supplier. The payment total is derived from the allocations.
Invoices are locked in id order, and the API rejects allocations that exceed the outstanding balance
with `409 CONFLICT` and an `EXCEEDS_INVOICE_BALANCE` detail, future payment dates with `422`, and
mixed currencies. Payments use the `PAY-000001` sequence; replaying the same key returns the original
payment with `Idempotent-Replay: true`, while a changed payload returns `409 CONFLICT`.

Payments, allocations, and voids are append-only financial history enforced by database triggers.
Voiding requires an `Idempotency-Key`, a reason of 3–500 characters, and records a separate
`SupplierPaymentVoid` row; the original payment and allocations remain, the payable balance is
restored, and the payment list reports status `VOIDED`. Owners, administrators, and managers receive
`supplier:pay` by default; cashiers can neither read payables nor record payments.

### Operating expenses

| Method  | Endpoint                                              | Required permission |
| ------- | ----------------------------------------------------- | ------------------- |
| `GET`   | `/api/v1/orgs/:orgId/expenses`                        | `expense:read`      |
| `GET`   | `/api/v1/orgs/:orgId/expenses/:expenseId`             | `expense:read`      |
| `POST`  | `/api/v1/orgs/:orgId/expenses`                        | `expense:manage`    |
| `POST`  | `/api/v1/orgs/:orgId/expenses/:expenseId/void`        | `expense:manage`    |
| `GET`   | `/api/v1/orgs/:orgId/expenses/categories`             | `expense:read`      |
| `POST`  | `/api/v1/orgs/:orgId/expenses/categories`             | `expense:manage`    |
| `PATCH` | `/api/v1/orgs/:orgId/expenses/categories/:categoryId` | `expense:manage`    |

Expenses are non-supplier operating costs recorded against a branch, an active organization category,
and a business date. Each entry snapshots the category name, organization currency, description,
amount, method (`CASH`, `UPI`, `CARD`, `BANK_TRANSFER`, or `CHEQUE`), optional reference and notes, and
the creating user. Amounts must be greater than zero, and future business dates return `422` with a
`FUTURE_EXPENSE_DATE` detail. Recording requires a unique `Idempotency-Key` header; replaying the same
key and payload returns the original expense with `Idempotent-Replay: true`, while a changed payload
returns `409 CONFLICT`. Expenses use the `EXP-000001` sequence.

The list accepts `page`, `pageSize`, `branchId`, `categoryId`, `method`, `status` (`RECORDED` or
`VOIDED`), `from`, `to`, and `q` (number, description, category name, or reference). Its summary counts
and totals only the filtered set, separately reporting non-voided spend, cash paid out, and voided
amounts. Categories are organization-scoped. New organizations receive the eight default categories;
administrators can add, rename, or deactivate categories, but cannot delete them. Deactivated
categories stay visible in history and are rejected for new expenses with a `CATEGORY_INACTIVE`
detail. Renaming a category does not rewrite earlier expense snapshots.

Voiding requires an `Idempotency-Key` and a reason of 3–500 characters. A separate `ExpenseVoid` row
records the reason, actor, and timestamp; the original expense stays in place, is excluded from spend
summaries and reports, and is reported with status `VOIDED`. Expenses and voids are append-only
financial history enforced by database triggers. Owners, administrators, and managers receive
`expense:read` and `expense:manage` by default; cashiers receive neither.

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

Payment methods are `CASH`, `UPI`, `CARD`, and `STORE_CREDIT`. Captured payment amounts must equal
the sale total. Only cash accepts `tenderedAmount`; the API records `changeAmount` as tender minus the
cash payment. A store-credit payment requires `customerId`, locks the customer row, and is rejected
with `409 CONFLICT` and an `INSUFFICIENT_STORE_CREDIT` detail when the available balance is lower
than the payment. A cash tender below its payment amount, a non-cash tender, a discount over the
line, or a mismatched payment total returns `400 VALIDATION_ERROR` with a stable detail code.
Insufficient branch stock returns `409 CONFLICT` with an `INSUFFICIENT_STOCK` detail.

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

### Sale returns, refunds, and credit notes

| Method | Endpoint                                                | Required permission |
| ------ | ------------------------------------------------------- | ------------------- |
| `GET`  | `/api/v1/orgs/:orgId/sales/:saleId/returnable`          | `sale:create`       |
| `GET`  | `/api/v1/orgs/:orgId/sales/:saleId/returns`             | `sale:create`       |
| `POST` | `/api/v1/orgs/:orgId/sales/:saleId/returns`             | `sale:create`       |
| `GET`  | `/api/v1/orgs/:orgId/returns`                           | `sale:create`       |
| `GET`  | `/api/v1/orgs/:orgId/returns/:saleReturnId`             | `sale:create`       |
| `POST` | `/api/v1/orgs/:orgId/returns/:saleReturnId/approve`     | `sale:refund`       |
| `POST` | `/api/v1/orgs/:orgId/returns/:saleReturnId/reject`      | `sale:refund`       |
| `GET`  | `/api/v1/orgs/:orgId/returns/:saleReturnId/credit-note` | `sale:create`       |

A return targets a completed sale and references the original `saleItemId` values. The API
recomputes every line from the sale-line snapshot, so partial quantities receive a proportional
share of the original gross, discount, net, and GST; the final remaining quantity refunds the exact
remainder. `RESTOCK` writes a positive `RETURN` movement with reason `CUSTOMER_RETURN`, while
`WRITE_OFF` records the disposition without changing stock. Returns that exceed the unreturned
quantity, or overlap another pending request, fail with `409 CONFLICT`.

Refunds follow the original captured payments in payment order and are capped by each tender's
unrefunded balance. The return total is split back across `CASH`, `UPI`, and `CARD` as separate
refund rows, and the original payment reference is carried onto the refund. A sale with a customer
can instead pass `refundDestination: "STORE_CREDIT"` so every allocation is issued to the customer's
store credit; returns of store-credit tenders always issue store credit, even with the default
`ORIGINAL` destination, so cash reconciliation never includes credit. Each issued refund writes an
`ISSUE` ledger entry linked to its return and refund rows. A return request is created as
`PENDING_APPROVAL`; callers with `sale:refund` auto-approve and complete it in the same transaction.
Pending requests reserve their quantities until a manager approves or rejects them, so they can never
be refunded twice.

Creating, approving, and rejecting require a unique `Idempotency-Key` header. Replaying the same key
returns the original result with `Idempotent-Replay: true`; reusing it with a different payload
returns `409 CONFLICT`. Completed returns lock the parent sale, revalidate remaining quantities,
allocate the next `RET-000001` number, write refunds and stock movements, issue a `CN-000001` credit
note from the configurable credit-note prefix, and record `sale.return_requested`,
`sale.return_completed`, or `sale.return_rejected` audit entries. Return rows, refunds, credit notes,
and return lines are append-only; only the explicit pending-to-decided status transition is allowed.
Credit notes snapshot the seller and customer GST details, invoice number and date, returned lines,
disposition, CGST/SGST or IGST split, refunds, and issuance time so a historical note reprints
exactly as issued.

### Sale voids and exchanges

| Method | Endpoint                                      | Required permission           |
| ------ | --------------------------------------------- | ----------------------------- |
| `GET`  | `/api/v1/orgs/:orgId/sales/:saleId/void`      | `sale:create`                 |
| `POST` | `/api/v1/orgs/:orgId/sales/:saleId/void`      | `sale:void`                   |
| `GET`  | `/api/v1/orgs/:orgId/sales/:saleId/exchanges` | `sale:create`                 |
| `POST` | `/api/v1/orgs/:orgId/sales/:saleId/exchanges` | `sale:create` + `sale:refund` |

A void reverses a completed sale from the same business day in full. The API locks the sale, rejects
sales that already have completed or pending returns, allocates a `VOID-000001` number, refunds every
original tender up to its captured amount, restores any store-credit tenders to the customer's
ledger with a `RESTORE` entry, writes positive `RETURN` movements for all lines, and only then
transitions the sale and its invoice to `VOIDED`. The void document snapshots totals, line
quantities, refunds, the reason (`CUSTOMER_REQUEST`, `PRICING_ERROR`, `PAYMENT_ERROR`, `DUPLICATE`, or
`OTHER`), notes, and the acting user. Voids require an `Idempotency-Key` header and record a
`sale.voided` audit entry. A sale with returns can never be voided, because its refunds and credit
notes already form an irreversible reversal trail.

An exchange accepts `returnItems`, replacement `items`, `payments`, a reason, and optional notes. In
one transaction the API creates and immediately completes a return exactly like the returns flow
(full refund of the returned lines, GST credit note, restock or write-off per line), restocks before
the replacement is priced, then checks out the replacement sale and pays it in full from current tax
settings. The `EXC-000001` document stores the return total, replacement total, and net settlement:
`CUSTOMER_PAYS`, `STORE_REFUNDS`, or `EVEN`, with the exact amounts. Payment totals must equal the
replacement sale total. Exchanges require `sale:create` and `sale:refund`, so cashiers cannot execute
them, and they require an `Idempotency-Key` header; replaying a key with the same request returns the
original exchange, while a different payload returns `409 CONFLICT`.

Void and exchange documents, their refunds, and their stock movements are append-only. Deferred
triggers validate void and exchange totals at commit, and a refund must reference exactly one of a
return or a void.

### Reporting and end-of-day reconciliation

| Method | Endpoint                                             | Required permission |
| ------ | ---------------------------------------------------- | ------------------- |
| `GET`  | `/api/v1/orgs/:orgId/reports/day`                    | `report:read`       |
| `GET`  | `/api/v1/orgs/:orgId/reports/day-closes`             | `report:read`       |
| `GET`  | `/api/v1/orgs/:orgId/reports/day-closes/:dayCloseId` | `report:read`       |
| `POST` | `/api/v1/orgs/:orgId/reports/day-closes`             | `report:read`       |
| `GET`  | `/api/v1/orgs/:orgId/reports/exports/sales.csv`      | `report:read`       |
| `GET`  | `/api/v1/orgs/:orgId/reports/exports/gst.csv`        | `report:read`       |

`GET /reports/day?date=YYYY-MM-DD` accepts a business date in the organization time zone and an
optional `branchId`. The server aggregates completed sales, approved returns, voids, and exchanges
that fall inside that local trading day. Gross sales include voided bills; net sales subtract returns
and voids. The GST table groups taxable value and tax by rate and by the invoice or credit-note
snapshot scheme, splitting intra-state tax evenly into CGST and SGST and reporting inter-state tax as
IGST. Tender rows report captured payments on sales and refunds on returns and voids, so the cash net
is the expected drawer amount. Recorded operating expenses for the branch and business date are
reported with their count, total, and cash total; cash expenses reduce the expected drawer cash.
Returns, voids, exchanges, and pending return approvals are reported separately instead of being
silently netted away.

`POST /reports/day-closes` accepts `branchId`, `businessDate`, `countedCash`, and optional `notes`,
recomputes the day report inside a transaction, and stores the full report as a JSON snapshot with the
expected cash, counted cash, variance, and closing user. Expected cash subtracts cash operating
expenses from the cash tender net. The snapshot includes the day's expense totals; older snapshots
remain readable because expense reporting is optional on the day report. It requires an
`Idempotency-Key` header and returns the original close when the same key and payload are replayed. A
`DC-000001` document is
unique per branch and business date, future dates are rejected, and comparing the counted cash from a
concurrent request serializes on the unique key. Day closes are append-only: no update or reopen path
exists, and the database trigger rejects modifications. Every close records a `report.day_closed`
audit entry.

The CSV exports accept `from`, `to`, and optional `branchId`. The sales register is line-level, with
invoice, completion time, branch, cashier, customer, sale status, SKU, product, quantity, unit, gross,
discount, net, GST rate, GST amount, and line total. The GST summary mirrors the report table with one
row per branch, rate, and scheme. Both respond with `text/csv` and a dated download filename.

### GST returns and HSN classification

| Method | Endpoint                                      | Required permission |
| ------ | --------------------------------------------- | ------------------- |
| `GET`  | `/api/v1/orgs/:orgId/gst/summary`             | `gst:read`          |
| `GET`  | `/api/v1/orgs/:orgId/gst/returns`             | `gst:read`          |
| `POST` | `/api/v1/orgs/:orgId/gst/returns`             | `gst:file`          |
| `GET`  | `/api/v1/orgs/:orgId/gst/returns/:returnId`   | `gst:read`          |
| `GET`  | `/api/v1/orgs/:orgId/gst/exports/summary.csv` | `gst:read`          |

`GET /gst/summary?period=YYYY-MM` accepts an optional `branchId` and computes the monthly GST preview
for the organization's time zone (`Asia/Kolkata` by default). Period bounds are resolved to UTC
instants for the local month. The preview aggregates issued invoices (`status = ISSUED`) by their
`issuedAt` and subtracts issued credit notes (`status = ISSUED`) whose return is `COMPLETED`; voided
invoices are excluded. Credit notes reduce totals and every B2B/B2C, rate, and HSN bucket, and the
`creditNotes` adjustment summary carries negative amounts plus a count. Taxable value comes from
snapshotted line net amounts, with CGST/SGST or IGST snapshotted per document. Party classification
uses the customer GSTIN snapshot (B2B when present, B2C otherwise), rates group by snapshotted tax-rate
basis points, and HSN rows group by the snapshotted HSN code, with missing historical HSN codes in an
unclassified bucket (`hsnCode: null`). The response includes `filedReturn` when the selected period and
branch scope already has a filed return, so the UI can prevent duplicate filing. Previews are computed
live and remain available for any valid month, including future periods.

`POST /gst/returns` accepts `period` and an optional `branchId`, requires an `Idempotency-Key` header,
and freezes the preview into an append-only `GST-000001` return snapshot numbered per organization from
`TaxSetting.lastGstReturnNumber`. A matching idempotent replay returns the original return with status
`200` and `Idempotent-Replay: true`; reusing a key with a different payload returns `409 CONFLICT`.
Each period can be filed once per branch and once for all branches (`branchId` omitted) — a partial
unique index enforces the all-branch scope alongside the branch/period composite unique — while a
different branch remains independently fileable. Concurrent filings are serialized with advisory locks.
Filing a period later than the current local month is rejected with `400 VALIDATION_ERROR`; the stored
snapshot keeps the original totals if later invoices, credit notes, or product edits occur. Every
filing records a `gst.return_filed` audit entry and requires `gst:file`; owners, administrators, and
managers have both GST permissions, while cashiers do not. `GET /gst/returns` lists filings newest-first
with an optional `branchId` filter and `limit`, and `GET /gst/returns/:returnId` returns the full
snapshot. Returns are append-only, and a database trigger rejects updates or deletes.

`GET /gst/exports/summary.csv?period=YYYY-MM` exports the live period preview (not a filed snapshot) for
an optional branch. The UTF-8 BOM file uses CRLF endings, is named
`gst-summary-<period>-<branchCode|all-branches>.csv`, and contains `Summary`, `B2B`, `B2C`,
`Credit notes`, `Rate`, and `HSN` sections; unclassified historical lines appear as `Unclassified`.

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
sale-total validation, financial immutability, and append-only sale/invoice triggers. The purchasing
migration adds suppliers, purchase orders and items, goods receipts, supplier invoices, purchase
returns, document sequences, purchasing permissions, tenant-safe composite foreign keys,
draft-edit guards, document immutability triggers, and the deferred over-invoice constraint. A
follow-up migration allows draft orders to change branch, supplier, and financial fields. The
localization migration adds the `GstScheme` enum and the organization default scheme so checkout can
snapshot CGST/SGST or IGST per invoice. The sale-returns migration adds return and credit-note
sequences, sale returns and lines, refunds, credit notes, disposition and reason enums, tenant-safe
composite foreign keys, deferred total and quantity checks, refund-to-payment validation, financial
immutability, and append-only triggers for returns, refunds, credit notes, and return lines. The
payment-sequence migration backfills the original tender order and enforces it with a unique
`sale_id, sequence` key so split-payment refunds are deterministic. The sale-voids-and-exchanges
migration adds void and exchange sequences, sale void and sale exchange documents, void-linked refunds
and stock movements, the exactly-one-source refund constraint, same-day void and append-only guards,
deferred total validation, and tenant-safe composite foreign keys. The day-closes migration adds the
`DayClose` table, an atomic `last_day_close_number` sequence on tax settings, per-organization/branch
business-date uniqueness, cash and arithmetic checks, the stored report snapshot, and an append-only
trigger. The stock-transfers migration adds transfer sequences, source and destination branch links,
append-only transfer documents, and transfer-linked stock movements. The stock-counts migration adds
count sequences, draft snapshots and counted quantities, legal status transitions, draft-only item
writes, count-linked stock movements, and the extended single-source ledger constraint. The
branch-profiles migration adds optional branch contact details and operating hours with validation
checks. The customer-store-credit migration adds the `STORE_CREDIT` payment method, the refund
destination enum and column, the store-credit ledger with tenant-safe composite keys, and the derived
balance indexes; follow-up migrations allow store-credit refunds beside the original tender and make
credit entries append-only. The supplier-payments migration adds the payment method enum, the
`PAY-000001` sequence, supplier payments, invoice allocations, void records, tenant-safe composite
foreign keys, positive-amount checks, payable due-date indexes, and append-only triggers; a follow-up
data migration grants `supplier:pay` to owner, admin, and manager roles in existing organizations. The
operating-expenses migration adds the expense payment-method enum, organization-scoped categories with
case-insensitive name keys, the `EXP-000001` sequence, expenses, void records, tenant-safe composite
foreign keys, positive-amount checks, and append-only triggers; follow-up migrations grant
`expense:read` and `expense:manage` to owner, admin, and manager roles and backfill the eight default
categories for existing organizations. The GST-returns migration adds optional HSN code columns with
digit-length checks on products and sale items, the `GST-000001` `last_gst_return_number` sequence on
tax settings, the `gst_returns` table with tenant-safe composite keys, period/total/count invariants,
per-branch and all-branch uniqueness (including a partial unique index for all-branch filings), and an
append-only trigger; it also grants `gst:read` and `gst:file` to owner, admin, and manager roles in
existing organizations.

Schema changes should be made with `npm run db:migrate:dev`, reviewed with their SQL, and applied in
deployment with `npm run db:migrate:deploy`.

The development seed is idempotent and creates:

| Organization        | Slug               | Accounts                                                                   | Demo data                                                           |
| ------------------- | ------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Kaveri Fresh Market | `riverside-market` | `owner@riverside.test`, `manager@riverside.test`, `cashier@riverside.test` | Produce, Beverages, Bakery, two customers, three Tamil Nadu vendors |
| Nilgiri Outdoor Co. | `summit-outdoors`  | `owner@summit.test`, `manager@summit.test`, `cashier@summit.test`          | Camping, Drinkware, two customers, two Coimbatore suppliers         |

Each organization receives demonstration products with HSN codes, an opening stock movement on its
`MAIN` branch, a default GST setting, supplier records, one ordered demo purchase order, an opening
store-credit balance for its non-walk-in customer, and the eight default operating-expense categories.
Every seed account uses `SEED_PASSWORD`. The seed refuses to run in production and never prints the
password or password hash.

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
`retailflow_test` on `localhost:5432`) before running. The web workspace also runs fast Vitest unit
tests for INR and date formatting, GST receipt splitting, dashboard day and total helpers, report
business-date, variance, and total helpers, GST period/HSN/adjustment helpers, HSN product-form
validation, stock transfer item validation, stock count product and quantity validation, team
role/assignability helpers, membership filtering and initials, branch search, code normalization,
form validation, and audit action labels, categories, outcomes, and metadata formatting. Those tests
need no database or browser. The integration suites verify:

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
- Supplier registration, normalized duplicates, updates, cashier restrictions, and cross-tenant
  isolation.
- Purchase draft editing, order/cancel transitions, status guards, partial and full receiving,
  receipt idempotency, over-receive rejection, and concurrent receipts against one order.
- Supplier invoice totals, due dates, duplicate numbers, over-invoice rejection, and filtered
  invoice history.
- Purchase returns, returnable and stock guards, idempotent retries, ledger link integrity, and
  purchase audit actions.
- Full and partial sale returns, snapshot repricing, restock versus write-off movements, split-tender
  refund allocation, sequential returns, over-return rejection, and returnable balances.
- Cashier pending requests, manager approval and rejection, approval idempotency replay, and
  role-boundary enforcement for refunds.
- Credit-note snapshots, tenant isolation, immutable return/refund/credit-note rows, append-only
  database triggers, and concurrent returns that refund remaining stock exactly once.
- Same-day sale voids, full refund and stock reversal, `VOIDED` sale and invoice transitions,
  blocking on completed or pending returns, permission boundaries, idempotent replay, and concurrent
  void serialization.
- Exchange refund, charge, and even settlements, same-item exchanges, replacement invoice issuance,
  credit-note linking, over-return rejection, append-only exchange guards, and tenant isolation.
- Day report aggregation over mixed sales, returns, voids, and exchanges; GST rate and scheme
  snapshot splits; tender capture and refund nets; IST business-date boundaries; and CSV export
  contents.
- Day close idempotent replay and conflicting payloads, one close per branch and date, sequence
  allocation across branches, future-date rejection, append-only database guards, audit entries,
  `report:read` boundaries, tenant isolation, and concurrent closes.
- Inter-branch transfer drafts, idempotent replay and conflicting payloads, dispatch stock
  deduction, insufficient-stock rejection, receipt stock addition, cancel-only-from-draft guards,
  inactive branch validation, list filters, tenant isolation, and permission boundaries.
- Stock count draft snapshots, idempotent replay and conflicting payloads, saved and cleared counted
  quantities, variance posting and zero-variance skips, stale-snapshot rejection, incomplete-count
  rejection, cancel-only-from-draft guards, list filters, tenant isolation, permission boundaries,
  and append-only database guards.
- Audit-log ordering and pagination metadata, action/actor/outcome/search filters, business-date
  ranges and invalid-range rejection, owner access, manager and cashier denial, and cross-tenant
  isolation.
- Branch renaming and activation, last-active-branch protection, serialized concurrent
  deactivations, branch audit entries, normalized create codes, permission boundaries, and
  cross-tenant isolation.
- Branch contact profiles and operating hours: creation and clearing of optional fields, profile and
  hours filtering, incomplete or identical hours rejection, invalid phone and email rejection,
  audit metadata, and database hour constraints.
- Store-credit issuance from returns, redemption at checkout with balance locking and insufficient
  credit rejection, void restoration, derived customer balances, ledger history, append-only ledger
  guards, and cross-tenant isolation.
- Supplier payment recording against partial and full invoice balances, multi-invoice allocation,
  overpayment rejection, payable summary and overdue ageing, payment idempotent replay, void
  restoration, append-only payment guards, concurrent payment serialization, permission boundaries,
  and cross-tenant isolation.
- Operating-expense category provisioning and management, duplicate-name normalization, category
  deactivation, snapshot preservation after renames, expense numbering under concurrency, idempotent
  record and void replay, key conflicts, future-date and zero-amount rejection, filtered summaries,
  append-only expense guards, permission boundaries, and cross-tenant isolation.
- Day-report expense totals and cash-expense reconciliation into expected cash, plus expense fields in
  new day-close snapshots that remain readable after a void.
- HSN snapshot propagation through products, sales, invoices, returns, and credit notes, including
  historical documents without HSN and database HSN format checks.
- Monthly GST snapshot aggregation over issued invoices and issued credit notes, B2B/B2C classification
  from GSTIN snapshots, rate and HSN buckets with unclassified historical lines, negative credit-note
  adjustments, branch filtering, timezone local-month boundaries, and exclusion of voided invoices and
  non-completed returns.
- GST return filing with idempotent replay and conflicting payloads, one filing per period and branch
  or all-branch scope, sequence allocation, future-period rejection, append-only database guards,
  audit entries, `gst:read`/`gst:file` boundaries, tenant isolation, concurrent filing serialization,
  and CSV summary export contents, BOM/CRLF formatting, and filenames.

## Quality gates

Run every check with:

```bash
npm run verify
```

The suite covers liveness, readiness success and failure, request ID propagation, error envelopes,
malformed JSON, authentication, RBAC, audit immutability, catalog, inventory, inter-branch stock
transfers, physical stock counts, POS calculation, checkout concurrency, invoice preservation,
purchasing, receiving, supplier invoices, purchase returns, supplier payments, payables, operating
expenses, expense categories, expense reconciliation into expected cash, sale returns,
refund allocation,
approvals, credit notes, return concurrency, sale voids, exchanges, day reports, tender and GST
reconciliation, GST return summaries and HSN classification, append-only GST return filing, GST CSV
exports, day closes, CSV exports, team administration, branch administration, branch profiles and
operating hours, store credit issuance and redemption, audit-log filtering, cross-tenant isolation,
Indian formatting, GST receipt splits, and dashboard helpers. The workspace also builds cleanly with
strict TypeScript and zero lint warnings.

## Current boundaries

Not implemented yet, by design:

- Invitations, email verification, password reset, MFA, and SSO. Adding a team member still requires
  an existing RetailFlow account.
- Custom roles beyond the fixed system role catalog.
- Audit-log export and configurable retention. The activity screen is read-only and paginated.
- Branch-scoped membership assignments and per-branch authorization.
- Permanent branch deletion. Branches can be renamed, profiled, and deactivated, but not deleted.
- Product images, variants, bundles, partial transfer receipts, and cycle-count scheduling.
- Direct GST portal filing, GSTR-1/GSTR-3B form generation, return amendments or revised returns,
  e-invoicing/e-way bill integrations, and an HSN master or rate lookup beyond the 4/6/8 digit format
  validation. Filed GST returns are final append-only snapshots.
- Offline checkout.
- Payment gateway or UPI provider integrations, cash-drawer hardware, and card terminal drivers.
- Scheduled report delivery, custom report builders, and analytics beyond the day report, GST and
  tender reconciliation, CSV exports, and the overview dashboard.
- Partial supplier payment voids or payment editing. A payment is voided in full with a reason and
  re-entered if needed.
- Expense receipts, approval workflows, reimbursements, recurring expense schedules, and supplier
  invoice linking. Operating expenses are recorded directly as append-only ledger entries.

Sales, payments, invoices, refunds, credit notes, void and exchange documents, stock transfers, stock
counts, stock movements, customer credit entries, supplier payments, allocations, voids, operating
expenses, expense voids, and filed GST returns are intentionally append-only. Purchase documents are
also append-only apart from their explicit status
and received/returned counters. Completed sales
are never edited by a return or a void: the return, refunds, credit notes, void, replacement sale,
stock movements, customer credit entries, and audit entries form linked reversal and exchange trails.
