import { cn } from '@/lib/utils';

/**
 * Small, dependency free charts drawn with SVG and the design tokens (light and dark follow the
 * theme). Every chart has a text alternative and a data table or list next to it where it
 * matters, so nothing relies on color alone.
 */

export type BarPoint = { label: string; value: number; title?: string };

export function TrendChart({
  points,
  formatValue,
  ariaLabel,
}: {
  points: BarPoint[];
  formatValue: (value: number) => string;
  ariaLabel: string;
}) {
  const width = 640;
  const height = 180;
  const padLeft = 4;
  const padBottom = 22;
  const max = Math.max(1, ...points.map((p) => p.value));
  const slot = (width - padLeft) / Math.max(1, points.length);
  const barWidth = Math.max(2, slot * 0.7);
  const top = formatValue(max);
  return (
    <figure className="grid grid-cols-1 gap-1">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${ariaLabel}. ${top}`}
        className="h-44 w-full"
        preserveAspectRatio="none"
      >
        <line
          x1="0"
          x2={width}
          y1={height - padBottom}
          y2={height - padBottom}
          className="stroke-border"
        />
        {points.map((point, index) => {
          const h = Math.max(
            point.value > 0 ? 2 : 0,
            ((height - padBottom - 8) * Math.max(0, point.value)) / max,
          );
          const x = padLeft + index * slot + (slot - barWidth) / 2;
          return (
            <g key={point.title ?? point.label}>
              <title>{`${point.title ?? point.label}: ${formatValue(point.value)}`}</title>
              <rect
                x={x}
                y={height - padBottom - h}
                width={barWidth}
                height={h}
                rx="2"
                className="fill-primary"
              />
            </g>
          );
        })}
      </svg>
      <figcaption className="flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{points[0]?.label}</span>
        <span>{top}</span>
        <span>{points[points.length - 1]?.label}</span>
      </figcaption>
    </figure>
  );
}

export type HBarRow = {
  key: string;
  label: string;
  sublabel?: string | null;
  value: number;
  /** The text shown at the end of the bar. */
  display: string;
  tone?: string;
};

/** Horizontal bars with the value written out, longest first as given. */
export function HBars({ rows, max }: { rows: HBarRow[]; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid grid-cols-1 gap-3">
      {rows.map((row) => (
        <li key={row.key} className="grid grid-cols-1 gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium">
              {row.label}
              {row.sublabel ? (
                <span className="text-muted-foreground"> · {row.sublabel}</span>
              ) : null}
            </span>
            <span className="shrink-0 tabular-nums">{row.display}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className={cn('h-full rounded-full', row.tone ?? 'bg-primary')}
              style={{ width: `${Math.min(100, Math.max(0, (row.value * 100) / top))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
