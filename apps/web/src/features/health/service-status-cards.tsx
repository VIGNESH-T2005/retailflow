import {
  AlertTriangle,
  CheckCircle2,
  Database,
  MinusCircle,
  MonitorSmartphone,
  RefreshCw,
  Server,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatClock, formatLatency, getErrorMessage } from '@/lib/format';
import { ServiceErrorNotice } from './service-error-notice';
import { toneIconClass, type StatusTone } from './status';
import { useHealth } from './use-health';

interface StatusCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  tone: StatusTone;
}

function StatusGlyph({ tone }: { tone: StatusTone }) {
  if (tone === 'ok') {
    return <CheckCircle2 className="size-3.5" aria-hidden="true" />;
  }

  if (tone === 'warn') {
    return <AlertTriangle className="size-3.5" aria-hidden="true" />;
  }

  if (tone === 'bad') {
    return <XCircle className="size-3.5" aria-hidden="true" />;
  }

  return <MinusCircle className="size-3.5" aria-hidden="true" />;
}

function StatusCard({ icon: Icon, label, value, detail, tone }: StatusCardProps) {
  return (
    <Card className="gap-0 py-4">
      <CardContent className="flex items-start gap-3 px-4">
        <div
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-lg border',
            toneIconClass[tone],
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              {label}
            </p>
            <span
              className={cn('grid size-5 place-items-center rounded-full', toneIconClass[tone])}
            >
              <StatusGlyph tone={tone} />
            </span>
          </div>
          <p className="mt-1 text-lg font-semibold tracking-tight">{value}</p>
          <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted-foreground">{detail}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export function ServiceStatusCards() {
  const health = useHealth();
  const database = health.data?.checks?.database;

  const apiTone: StatusTone = health.isPending
    ? 'neutral'
    : health.isError || health.data?.status === 'degraded'
      ? 'bad'
      : 'ok';
  const apiValue = health.isPending
    ? 'Checking'
    : health.isError
      ? 'Unreachable'
      : health.data?.status === 'ok'
        ? 'Online'
        : 'Degraded';
  const apiDetail = health.isError
    ? getErrorMessage(health.error)
    : health.data
      ? `v${health.data.version} · ${health.data.environment}`
      : 'Waiting for the readiness probe';

  const databaseTone: StatusTone = health.isPending
    ? 'neutral'
    : database?.status === 'up'
      ? 'ok'
      : database?.status === 'down'
        ? 'bad'
        : 'neutral';
  const databaseValue = health.isPending
    ? 'Checking'
    : database?.status === 'up'
      ? 'Connected'
      : database?.status === 'down'
        ? 'Unavailable'
        : 'Unknown';
  const databaseDetail = database
    ? `Readiness probe · ${formatLatency(database.latencyMs)}`
    : 'No database probe result yet';

  return (
    <div className="space-y-3">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatusCard
          icon={MonitorSmartphone}
          label="Web client"
          value="Running"
          detail="React 19 · Vite 8 · Tailwind CSS 4"
          tone="ok"
        />
        <StatusCard icon={Server} label="API" value={apiValue} detail={apiDetail} tone={apiTone} />
        <StatusCard
          icon={Database}
          label="PostgreSQL"
          value={databaseValue}
          detail={databaseDetail}
          tone={databaseTone}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs text-muted-foreground">
          Last checked{' '}
          {formatClock(health.dataUpdatedAt ? new Date(health.dataUpdatedAt) : undefined)} ·
          auto-refreshes every 30 seconds
        </p>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void health.refetch()}
          disabled={health.isFetching}
        >
          <RefreshCw className={cn('size-3.5', health.isFetching && 'animate-spin')} />
          {health.isFetching ? 'Checking…' : 'Recheck services'}
        </Button>
      </div>

      {health.isError ? <ServiceErrorNotice error={health.error} /> : null}
    </div>
  );
}
