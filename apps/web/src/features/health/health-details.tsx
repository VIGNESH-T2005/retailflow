import type { ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatClock, formatLatency, formatUptime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { webEnv } from '@/lib/env';
import { ServiceErrorNotice } from './service-error-notice';
import { toneBadgeVariant, type StatusTone } from './status';
import { useHealth } from './use-health';

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 pb-3 last:border-b-0 last:pb-0 sm:block sm:border-b-0 sm:pb-0">
      <dt className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="text-right text-sm font-medium sm:mt-1 sm:text-left">{value}</dd>
    </div>
  );
}

export function HealthDetails() {
  const health = useHealth();

  const overallTone: StatusTone = health.isPending
    ? 'neutral'
    : health.isError || health.data?.status === 'degraded'
      ? 'warn'
      : 'ok';
  const overallLabel = health.isPending
    ? 'Checking'
    : health.isError
      ? 'Unreachable'
      : health.data?.status === 'ok'
        ? 'Ready'
        : 'Degraded';

  const database = health.data?.checks?.database;
  const databaseTone: StatusTone =
    database?.status === 'up' ? 'ok' : database?.status === 'down' ? 'bad' : 'neutral';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Readiness probe</CardTitle>
        <CardDescription>
          <span className="font-mono text-xs">GET {webEnv.apiBaseUrl}/health/ready</span>
        </CardDescription>
        <CardAction>
          <Badge variant={toneBadgeVariant[overallTone]}>{overallLabel}</Badge>
        </CardAction>
      </CardHeader>

      <CardContent>
        {health.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2" aria-label="Loading service health">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </div>
        ) : null}

        {health.isError ? <ServiceErrorNotice error={health.error} /> : null}

        {health.data ? (
          <dl className="grid gap-5 sm:grid-cols-2">
            <DetailRow
              label="API status"
              value={
                <Badge variant={toneBadgeVariant[health.data.status === 'ok' ? 'ok' : 'warn']}>
                  {health.data.status === 'ok' ? 'Operational' : 'Degraded'}
                </Badge>
              }
            />
            <DetailRow
              label="Database"
              value={
                <Badge variant={toneBadgeVariant[databaseTone]}>
                  {database?.status === 'up'
                    ? 'Connected'
                    : database?.status === 'down'
                      ? 'Unavailable'
                      : 'Unknown'}
                </Badge>
              }
            />
            <DetailRow
              label="Database latency"
              value={database ? formatLatency(database.latencyMs) : 'Not reported'}
            />
            <DetailRow label="API version" value={health.data.version} />
            <DetailRow
              label="Environment"
              value={<span className="capitalize">{health.data.environment}</span>}
            />
            <DetailRow label="Uptime" value={formatUptime(health.data.uptimeSeconds)} />
            <DetailRow
              label="Last checked"
              value={formatClock(health.dataUpdatedAt ? new Date(health.dataUpdatedAt) : undefined)}
            />
            <DetailRow label="Refresh interval" value="30 seconds" />
          </dl>
        ) : null}
      </CardContent>

      <CardFooter className="justify-end border-t border-border/70">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void health.refetch()}
          disabled={health.isFetching}
        >
          <RefreshCw className={cn('size-3.5', health.isFetching && 'animate-spin')} />
          {health.isFetching ? 'Refreshing…' : 'Refresh status'}
        </Button>
      </CardFooter>
    </Card>
  );
}
