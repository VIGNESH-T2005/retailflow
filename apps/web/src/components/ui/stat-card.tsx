import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type StatTone = 'bronze' | 'sage' | 'gold' | 'neutral';

interface StatCardProps {
  label: string;
  value: string;
  hint?: ReactNode;
  icon: LucideIcon;
  tone?: StatTone;
  footer?: ReactNode;
  className?: string;
}

const toneIconStyles: Record<StatTone, string> = {
  bronze: 'bg-primary/10 text-primary',
  sage: 'bg-success/10 text-success',
  gold: 'bg-warning/10 text-warning',
  neutral: 'bg-muted text-muted-foreground',
};

const toneWashStyles: Record<StatTone, string> = {
  bronze: 'bg-primary/10',
  sage: 'bg-success/10',
  gold: 'bg-warning/10',
  neutral: 'bg-muted-foreground/10',
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'bronze',
  footer,
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        'relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-[var(--elevation-soft)]',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -top-10 -right-8 size-24 rounded-full blur-2xl',
          toneWashStyles[tone],
        )}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            {label}
          </p>
          <p className="mt-2 text-[1.7rem] leading-none font-bold tracking-tight tabular-nums">
            {value}
          </p>
        </div>
        <div
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-xl',
            toneIconStyles[tone],
          )}
        >
          <Icon className="size-[1.15rem]" aria-hidden="true" />
        </div>
      </div>
      {hint ? (
        <div className="relative mt-2 text-xs leading-5 text-muted-foreground">{hint}</div>
      ) : null}
      {footer ? (
        <div className="relative mt-auto border-t border-border/70 pt-2.5 text-xs">{footer}</div>
      ) : null}
    </div>
  );
}
