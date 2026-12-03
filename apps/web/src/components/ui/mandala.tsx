import { cn } from '@/lib/utils';

export function Mandala({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 200"
      className={className}
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="100" cy="100" r="76" strokeWidth="1" strokeDasharray="2 6" />
      <circle cx="100" cy="100" r="54" strokeWidth="1" />
      {Array.from({ length: 16 }, (_, index) => (
        <ellipse
          key={index}
          cx="100"
          cy="48"
          rx="8"
          ry="21"
          strokeWidth="1"
          transform={`rotate(${index * 22.5} 100 100)`}
        />
      ))}
      <circle cx="100" cy="100" r="8" strokeWidth="1" />
    </svg>
  );
}

export function PageOrnament({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden', className)}
    >
      <Mandala className="absolute -top-40 -right-44 size-[32rem] text-primary opacity-[0.05] sm:-top-52 sm:-right-32 sm:size-[38rem]" />
      <Mandala className="absolute top-[38rem] -left-48 size-[28rem] text-gold opacity-[0.05]" />
      <Mandala className="absolute right-[-9rem] bottom-20 size-[24rem] text-success opacity-[0.04] dark:opacity-[0.06]" />
      <div className="kolam-field absolute inset-x-0 top-0 h-[30rem] text-primary opacity-[0.07]" />
    </div>
  );
}
