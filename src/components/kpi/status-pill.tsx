import { Check, Minus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Status = 'red' | 'yellow' | 'green';

const STYLES: Record<Status, string> = {
  green: 'bg-success-soft text-success',
  yellow: 'bg-warning-soft text-warning',
  red: 'bg-danger-soft text-danger',
};
const ICONS = { green: Check, yellow: Minus, red: X } as const;

/** A status as colour AND icon AND words, so it never depends on colour alone. */
export function StatusPill({
  status,
  label,
  className,
}: {
  status: Status;
  label: string;
  className?: string;
}) {
  const Icon = ICONS[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
        STYLES[status],
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}

const BAR: Record<Status, string> = {
  green: 'bg-success',
  yellow: 'bg-warning',
  red: 'bg-danger',
};

/** A progress bar that stops at 100 percent; the real figure is always written next to it. */
export function ProgressBar({
  pct,
  status,
  label,
}: {
  pct: number;
  status: Status;
  label: string;
}) {
  const width = Math.max(0, Math.min(100, pct));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width)}
      className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-200 ease-out', BAR[status])}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}
