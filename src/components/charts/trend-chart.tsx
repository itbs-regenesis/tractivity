'use client';

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TrendPointDto } from '@/lib/api-schemas-dash';
import { formatBusinessDate, formatMonth, formatNumber } from '@/lib/format';

/** A short entry animation, and none when the person asked for less motion. */
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function label(bucket: string, grain: 'day' | 'week' | 'month'): string {
  return grain === 'month' ? formatMonth(bucket.slice(0, 7)) : formatBusinessDate(bucket, 'short');
}

/** Units sold over time. Colours come from the theme tokens, so light and dark both work. */
export default function TrendChart({
  points,
  grain,
  unitsLabel,
}: {
  points: TrendPointDto[];
  grain: 'day' | 'week' | 'month';
  unitsLabel: string;
}) {
  const data = points.map((p) => ({ name: label(p.bucket, grain), units: p.units }));
  return (
    <div className="h-64 w-full" role="img" aria-label={unitsLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            stroke="var(--border)"
            minTickGap={24}
          />
          <YAxis
            allowDecimals={false}
            width={48}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            stroke="var(--border)"
            tickFormatter={(v: number) => formatNumber(v)}
          />
          <Tooltip
            formatter={(value) => [formatNumber(Number(value)), unitsLabel]}
            contentStyle={{
              background: 'var(--card)',
              border: 'none',
              borderRadius: 16,
              boxShadow: 'var(--shadow-md)',
              color: 'var(--foreground)',
            }}
          />
          <Line
            type="monotone"
            dataKey="units"
            stroke="var(--primary-text)"
            strokeWidth={2.5}
            dot={data.length <= 31}
            isAnimationActive={!reducedMotion()}
            animationDuration={400}
            animationEasing="ease-out"
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
