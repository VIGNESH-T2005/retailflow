import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { toneBadgeVariant, toneDotClass, type StatusTone } from './status';
import { useHealth } from './use-health';

export function HealthStatusPill() {
  const health = useHealth();

  let tone: StatusTone = 'neutral';
  let label = 'Checking API';

  if (health.isError) {
    tone = 'bad';
    label = 'API offline';
  } else if (health.data?.status === 'degraded') {
    tone = 'warn';
    label = 'API degraded';
  } else if (health.data?.status === 'ok') {
    tone = 'ok';
    label = 'API online';
  }

  return (
    <Badge
      variant={toneBadgeVariant[tone]}
      className="h-7 gap-1.5 px-2.5 py-1"
      role="status"
      aria-live="polite"
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-1.5 rounded-full',
          toneDotClass[tone],
          health.isPending && 'animate-pulse',
        )}
      />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </Badge>
  );
}
