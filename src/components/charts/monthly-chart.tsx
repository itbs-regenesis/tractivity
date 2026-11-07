'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MonthlyAverageDto } from '@/lib/api-schemas-dash';
import { formatDecimal, formatMonth } from '@/lib/format';

/** Units per active work day, one bar per month. */
export default function MonthlyChart({
  points,
  label,
}: {
  points: MonthlyAverageDto[];
  label: string;
}) {
  const data = points.map((p) => ({
    name: formatMonth(p.month).replace(/ \d{2}(\d{2})$/, ' $1'),
    perDay: Math.floor(p.unitsPerActiveDay * 10 + 1e-9) / 10,
  }));
  return (
    <div className="h-64 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            stroke="var(--border)"
            interval="preserveStartEnd"
          />
          <YAxis
            width={48}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            stroke="var(--border)"
            tickFormatter={(v: number) => formatDecimal(v)}
          />
          <Tooltip
            formatter={(value) => [formatDecimal(Number(value)), label]}
            contentStyle={{
              background: 'var(--card)',
              border: 'none',
              borderRadius: 16,
              boxShadow: 'var(--shadow-md)',
              color: 'var(--foreground)',
            }}
          />
          <Bar
            dataKey="perDay"
            fill="var(--primary-text)"
            radius={[10, 10, 4, 4]}
            isAnimationActive={!window.matchMedia('(prefers-reduced-motion: reduce)').matches}
            animationDuration={400}
            animationEasing="ease-out"
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
