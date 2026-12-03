import {
  ArrowDown,
  Database,
  ExternalLink,
  Monitor,
  Network,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Mandala, PageOrnament } from '@/components/ui/mandala';
import { PageHeader } from '@/components/ui/page-header';
import { HealthDetails } from '@/features/health/health-details';
import { webEnv } from '@/lib/env';

const connectionSteps = [
  {
    icon: Monitor,
    title: 'Browser',
    detail: 'React client with TanStack Query',
  },
  {
    icon: Network,
    title: 'Vite proxy',
    detail: 'Routes /api requests to the Express server',
  },
  {
    icon: Server,
    title: 'Express API',
    detail: `${webEnv.apiBaseUrl}/health/ready`,
  },
  {
    icon: Database,
    title: 'PostgreSQL',
    detail: 'Prisma adapter · SELECT 1 readiness query',
  },
] as const;

const endpoints = [
  {
    path: '/api/v1/health/live',
    hrefPath: '/health/live',
    description: 'Process liveness. Never touches the database.',
    success: '200 OK',
  },
  {
    path: '/api/v1/health/ready',
    hrefPath: '/health/ready',
    description: 'Readiness plus a PostgreSQL probe. Returns 503 when the database is down.',
    success: '200 OK or 503 degraded',
  },
] as const;

export function SystemPage() {
  return (
    <div className="relative isolate space-y-6">
      <PageOrnament />

      <PageHeader
        eyebrow="System"
        title="System status"
        description="Live readiness from the API and database, plus the connection details for this workspace."
      />

      <HealthDetails />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="relative isolate overflow-hidden">
          <Mandala className="pointer-events-none absolute -top-24 -right-20 size-64 text-gold opacity-[0.05]" />
          <CardHeader>
            <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
              From tap to table
            </p>
            <CardTitle className="font-display text-xl">Request path</CardTitle>
            <CardDescription>How a browser request reaches PostgreSQL.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-0">
              {connectionSteps.map((step, index) => (
                <div key={step.title}>
                  <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/50 p-3">
                    <div className="grid size-8 shrink-0 place-items-center rounded-lg border border-primary/15 bg-primary/10 text-primary">
                      <step.icon className="size-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{step.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{step.detail}</p>
                    </div>
                  </div>
                  {index < connectionSteps.length - 1 ? (
                    <div className="ml-7 flex h-6 items-center">
                      <ArrowDown className="size-3.5 text-muted-foreground/70" aria-hidden="true" />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="relative isolate overflow-hidden">
          <Mandala className="pointer-events-none absolute -bottom-24 -left-20 size-64 text-primary opacity-[0.04]" />
          <CardHeader>
            <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
              This workspace
            </p>
            <CardTitle className="font-display text-xl">Configuration</CardTitle>
            <CardDescription>Runtime values used by this client.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
                <dt className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  API base URL
                </dt>
                <dd className="truncate font-mono text-xs">{webEnv.apiBaseUrl}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
                <dt className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  Vite mode
                </dt>
                <dd className="text-xs capitalize">{webEnv.mode}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
                <dt className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  Health interval
                </dt>
                <dd className="text-xs">30 seconds</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
                <dt className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  Contract validation
                </dt>
                <dd className="text-xs">Zod · shared package</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  Request tracing
                </dt>
                <dd className="font-mono text-xs">X-Request-Id</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="relative isolate overflow-hidden">
        <Mandala className="pointer-events-none absolute -right-24 -bottom-24 size-64 text-success opacity-[0.04]" />
        <CardHeader>
          <p className="text-[0.625rem] font-bold tracking-[0.16em] text-primary uppercase">
            Public probes
          </p>
          <CardTitle className="font-display text-xl">Health endpoints</CardTitle>
          <CardDescription>
            Public endpoints used by uptime checks, deployment platforms, and this dashboard.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {endpoints.map((endpoint) => (
              <div
                key={endpoint.path}
                className="flex flex-col gap-3 rounded-xl border border-border/70 bg-background/40 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="muted" className="font-mono text-[0.6875rem]">
                      GET
                    </Badge>
                    <code className="font-mono text-xs break-all">{endpoint.path}</code>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {endpoint.description}
                  </p>
                  <p className="mt-1 text-[0.6875rem] text-muted-foreground/80">
                    Expected: {endpoint.success}
                  </p>
                </div>
                <Button variant="outline" size="sm" asChild className="shrink-0">
                  <a
                    href={`${webEnv.apiBaseUrl}${endpoint.hrefPath}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open
                    <ExternalLink aria-hidden="true" />
                  </a>
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-4 text-xs leading-5 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          The API applies Helmet security headers, a strict origin allowlist, JSON body limits,
          request IDs, redacted structured logs, and a single error envelope. Secrets are loaded
          from the environment and never committed.
        </p>
      </div>
    </div>
  );
}
