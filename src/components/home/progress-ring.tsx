import type { PaceStatus } from '@/domain/targets';

/** Colors by pace status, all from the design tokens so light and dark both work. */
export function paceTone(status: PaceStatus): { stroke: string; badge: string; bar: string } {
  switch (status) {
    case 'on_track':
      return { stroke: 'stroke-success', badge: 'bg-success-soft text-success', bar: 'bg-success' };
    case 'watch':
      return { stroke: 'stroke-warning', badge: 'bg-warning-soft text-warning', bar: 'bg-warning' };
    case 'behind':
      return { stroke: 'stroke-danger', badge: 'bg-danger-soft text-danger', bar: 'bg-danger' };
    default:
      return {
        stroke: 'stroke-muted-foreground',
        badge: 'bg-muted text-muted-foreground',
        bar: 'bg-muted-foreground',
      };
  }
}

const SIZE = 104;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * A progress ring, drawn with SVG (no chart library on the home screen). `bps` is clamped to
 * 100 percent for the arc; the number inside can say more.
 */
export function ProgressRing({
  bps,
  status,
  label,
}: {
  bps: number;
  status: PaceStatus;
  label: string;
}) {
  const share = Math.min(10_000, Math.max(0, bps)) / 10_000;
  const tone = paceTone(status);
  return (
    <div className="relative" style={{ width: SIZE, height: SIZE }}>
      <svg
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={label}
        className="-rotate-90"
      >
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-muted"
        />
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - share)}
          className={tone.stroke}
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center text-xl font-bold tabular-nums"
      >
        {Math.floor(bps / 100)}%
      </span>
    </div>
  );
}
