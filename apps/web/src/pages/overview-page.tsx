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
import { webEnv } from '@/lib/env';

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
  'Organizations, branches, memberships, and branch assignments',
  'JWT access tokens with rotating refresh cookies',
  'Fixed RBAC roles with server-enforced permissions',
  'Invitations, onboarding, and the audit-log foundation',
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
            Phase 1 · Foundation
          </Badge>
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            RetailFlow is connected end to end.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            The React client, Express API, shared contracts, and PostgreSQL database are running as
            one workspace. Business modules start with identity and tenancy in Phase 2.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/system">
                View system status
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <a href={`${webEnv.apiBaseUrl}/health/live`} target="_blank" rel="noreferrer">
                Open live endpoint
                <ExternalLink aria-hidden="true" />
              </a>
            </Button>
          </div>
        </div>
      </section>

      <ServiceStatusCards />

      <div className="grid gap-6 xl:grid-cols-[1.45fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">What is in the foundation</CardTitle>
            <CardDescription>
              Infrastructure that later modules will build on, without placeholder business screens.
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
              <span className="text-xs text-muted-foreground">Milestone M1</span>
            </div>
            <CardTitle className="text-base">Identity and tenancy</CardTitle>
            <CardDescription>
              The next phase turns this foundation into a secure multi-tenant workspace.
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
          Tenant isolation, authentication, and authorization are intentionally not implemented yet.
          No business module is exposed until its permissions, audit coverage, and tests are in
          place.
        </p>
      </div>
    </div>
  );
}
