import { Store } from 'lucide-react';
import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm',
        className,
      )}
    >
      <Store className="size-[1.15rem]" strokeWidth={2.25} />
    </div>
  );
}
