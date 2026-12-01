export type StatusTone = 'ok' | 'warn' | 'bad' | 'neutral';

export const toneBadgeVariant = {
  ok: 'success',
  warn: 'warning',
  bad: 'destructive',
  neutral: 'muted',
} as const;

export const toneIconClass: Record<StatusTone, string> = {
  ok: 'border-success/20 bg-success/10 text-success',
  warn: 'border-warning/25 bg-warning/10 text-warning',
  bad: 'border-destructive/20 bg-destructive/10 text-destructive',
  neutral: 'border-border bg-muted/70 text-muted-foreground',
};

export const toneDotClass: Record<StatusTone, string> = {
  ok: 'bg-success',
  warn: 'bg-warning',
  bad: 'bg-destructive',
  neutral: 'bg-muted-foreground',
};
