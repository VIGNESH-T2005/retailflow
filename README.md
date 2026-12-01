# RetailFlow

RetailFlow is a multi-tenant retail operations platform for point of sale, inventory, purchasing,
customers, staff, and reporting.

This repository is currently at **Phase 2: identity, tenancy, and authorization**. The workspace,
web client, API, shared contracts, database, authentication, organizations, memberships, branches,
RBAC, audit logging, and tenant isolation tests are implemented.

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
- Runtime-validated API contracts shared by the client and server with Zod.
- A dark-first UI that reports real web, API, and PostgreSQL status. There is no mock business data
  or placeholder feature UI.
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
organizations with owner, manager, and cashier accounts. It refuses to run when
`NODE_ENV=production`.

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

| Command                     | Description                                                        |
| --------------------------- | ------------------------------------------------------------------ |
| `npm run dev`               | Generate Prisma, build contracts, then run contracts, API, and web |
| `npm run dev:web`           | Start only the Vite client                                         |
| `npm run dev:api`           | Start only the API in watch mode                                   |
| `npm run build`             | Build contracts, API, and web for production                       |
| `npm run typecheck`         | Generate Prisma and type-check every workspace                     |
| `npm run lint`              | Run ESLint with zero warnings allowed                              |
| `npm run format`            | Format the repository with Prettier                                |
| `npm run format:check`      | Verify formatting without changing files                           |
| `npm test`                  | Run API unit, HTTP, and PostgreSQL integration tests               |
| `npm run verify`            | Run formatting, lint, type checks, tests, and builds               |
| `npm run db:migrate:dev`    | Create and apply a development migration                           |
| `npm run db:migrate:deploy` | Apply committed migrations                                         |
| `npm run db:seed`           | Upsert the development organizations, users, roles, and branches   |
| `npm run db:studio`         | Open Prisma Studio                                                 |
| `npm run db:generate`       | Regenerate the Prisma client                                       |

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
| `cashier` | Creates sales and views the catalog, branches, and organization   |

Every tenant route resolves `/api/v1/orgs/:orgId` through the authenticated user's active membership.
A missing, suspended, or foreign membership returns `404` so the API never reveals whether another
organization exists. Authenticated users who lack a permission on their own organization receive
`403`. PostgreSQL triggers additionally enforce that a membership role belongs to the same
organization and that audit rows cannot be updated or deleted.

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
`apps/api/prisma7.config.ts`. Migrations live in `apps/api/prisma/migrations`; the identity and
tenancy migration includes permission reference data, check constraints, the membership/role
organization trigger, and the append-only audit-log trigger. Schema changes should be made with
`npm run db:migrate:dev`, reviewed with their SQL, and applied in deployment with
`npm run db:migrate:deploy`.

The development seed is idempotent and creates:

| Organization     | Slug               | Accounts                                                                   |
| ---------------- | ------------------ | -------------------------------------------------------------------------- |
| Riverside Market | `riverside-market` | `owner@riverside.test`, `manager@riverside.test`, `cashier@riverside.test` |
| Summit Outdoors  | `summit-outdoors`  | `owner@summit.test`, `manager@summit.test`, `cashier@summit.test`          |

Every seed account uses `SEED_PASSWORD`. The seed refuses to run in production and never prints the
password or password hash.

Money values will use PostgreSQL `NUMERIC` with `decimal.js`, and the API will transport decimals as
strings. Quantities and tax rates use fixed precision. Checkout will use idempotency keys,
Serializable transactions, server-side recalculation, stale-quote conflict handling, and
deterministic row locks.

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
`retailflow_test` on `localhost:5432`) before running. The tenant isolation suite verifies:

- Registration, normalized emails, Argon2id hashes, and hashed session tokens.
- Login, uniform invalid-credential responses, logout revocation, idle expiry, and disabled accounts.
- Organization creation, system roles, default branch, duplicate-slug handling, and audit entries.
- Owner/admin/manager/cashier permission boundaries and owner protection.
- Cross-organization reads and writes returning `404` without leaking organization details.
- Database-level role/tenant integrity and immutable audit rows.

## Quality gates

Run every check with:

```bash
npm run verify
```

The suite covers liveness, readiness success and failure, request ID propagation, error envelopes,
malformed JSON, authentication, RBAC, audit immutability, and cross-tenant isolation. The workspace
also builds cleanly with strict TypeScript and zero lint warnings.

## Phase 2 boundaries

Not implemented yet, by design:

- Invitations, email verification, password reset, MFA, and SSO.
- Custom roles beyond the fixed system role catalog.
- Branch-scoped membership assignments and per-branch authorization.
- Any point-of-sale, inventory, purchasing, customer, or reporting module.
- Web authentication screens and organization management UI.

Phase 3 begins with the product catalog, inventory, and the point-of-sale checkout foundation.
