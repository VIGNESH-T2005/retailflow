import {
  ArrowRight,
  Boxes,
  Braces,
  Database,
  ExternalLink,
  Layers3,
  ServerCog,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ServiceStatusCards } from '@/features/health/service-status-cards';

const foundationItems = [
  {
    icon: Boxes,
    title: 'Monorepo workspace',
    description:
      'npm workspaces keep the web app, API, shared contracts, and TypeScript presets in one versioned repository.',
  },
  {
    icon: ServerCog,
    title: 'API foundation',
    description:
      'Express 5 with request IDs, structured logs, Helmet, an explicit CORS allowlist, and one error envelope.',
  },
  {
    icon: Database,
    title: 'Data foundation',
    description:
      'Prisma 7 with the node-postgres adapter, a baseline migration, and a readiness probe against PostgreSQL.',
  },
  {
    icon: Layers3,
    title: 'UI foundation',
    description:
      'React 19, Vite 8, Tailwind CSS 4, and shadcn/ui primitives in a responsive, dark-first application shell.',
  },
] as const;

const nextMilestoneItems = [
  'Sales returns, refunds, and voids as append-only reversal records',
  'End-of-day reconciliation and sales reporting',
  'Catalog, inventory, customer, GST, and supplier management screens',
  'Offline checkout and payment terminal integrations',
] as const;

const commands = [
  {
    command: 'npm run dev',
    description: 'Start the contract watcher, API, and web client together.',
  },
  {
    command: 'npm run verify',
    description: 'Run formatting, linting, type checks, tests, and production builds.',
  },
  {
    command: 'npm run db:migrate:dev',
    description: 'Create and apply a Prisma migration in local development.',
  },
] as const;

export function OverviewPage() {
  return (
    <div className="space-y-6">
      <section className="app-aurora relative overflow-hidden rounded-2xl border border-border/80 bg-card px-5 py-7 shadow-sm sm:px-8 sm:py-9">
        <div className="relative max-w-3xl">
          <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary">
            <Sparkles aria-hidden="true" />
            Phase 5 · Purchasing
          </Badge>
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            RetailFlow now closes the stock loop.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            Suppliers, purchase orders, idempotent goods receipts, supplier invoices, and purchase
            returns now feed the same tenant-safe, append-only inventory ledger as checkout.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/purchases">
                Open purchasing
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/suppliers">
                Manage suppliers
                <ExternalLink aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <ServiceStatusCards />

      <div className="grid gap-6 xl:grid-cols-[1.45fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">What is in the workspace</CardTitle>
            <CardDescription>
              A working foundation plus catalog, inventory, POS checkout, and purchasing.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-5 sm:grid-cols-2">
              {foundationItems.map((item) => (
                <div key={item.title} className="space-y-2">
                  <div className="grid size-9 place-items-center rounded-lg border border-primary/15 bg-primary/10 text-primary">
                    <item.icon className="size-4" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="text-xs leading-5 text-muted-foreground">{item.description}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Badge variant="muted">Next</Badge>
              <span className="text-xs text-muted-foreground">Phase 6</span>
            </div>
            <CardTitle className="text-base">Lifecycle and reporting</CardTitle>
            <CardDescription>
              Extend the immutable ledgers with reversals, reconciliation, and operations views.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3">
              {nextMilestoneItems.map((item, index) => (
                <li key={item} className="flex gap-3 text-sm">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-muted/60 text-[0.6875rem] font-semibold text-muted-foreground">
                    {index + 1}
                  </span>
                  <span className="leading-6 text-muted-foreground">{item}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Development commands</CardTitle>
          <CardDescription>Run these from the repository root.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-border/70">
            {commands.map((item) => (
              <div
                key={item.command}
                className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
              >
                <div className="flex items-center gap-2">
                  <Braces className="size-4 text-muted-foreground" aria-hidden="true" />
                  <code className="rounded-md border border-border bg-muted/60 px-2 py-1 font-mono text-xs">
                    {item.command}
                  </code>
                </div>
                <p className="text-xs leading-5 text-muted-foreground sm:text-right">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-4 text-xs leading-5 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          Tenant isolation, cookie sessions, permission checks, and audit logging are enforced by
          the API and database. Checkout re-prices on the server, locks stock, and validates totals
          again at commit before an invoice is issued.
        </p>
      </div>
    </div>
  );
}
