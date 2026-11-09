'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MonthlyAverageDto } from '@/lib/api-schemas-dash';
import { formatDecimal, formatMonth } from '@/lib/format';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { AXIS_TICK, CHART, ChartData, ChartTooltip } from './chart-kit';

/**
 * Units per active work day, one bar per month (D114). The latest month is the full brand colour
 * and the earlier ones a quiet tone of the same hue, so the eye lands on "now" and the rest reads
 * as the comparison. Each bar carries its value (a person should not have to hover to read it).
 */
export default function MonthlyChart({
  points,
  label,
}: {
  points: MonthlyAverageDto[];
  label: string;
}) {
  const all = points.map((p) => ({
    name: formatMonth(p.month).replace(/ \d{2}(\d{2})$/, ' $1'),
    value: Math.floor(p.unitsPerActiveDay * 10 + 1e-9) / 10,
  }));
  // The API gives a full year. Months before the first sale are only empty room, so the chart
  // starts one month before the first month that has data (a new install shows one or two bars,
  // not thirteen slots with a single bar at the right edge).
  const first = all.findIndex((row) => row.value > 0);
  const data = first > 0 ? all.slice(first - 1) : all;
  const labelled = data.length <= 13;
  const latest = data.length - 1;

  return (
    <>
      <div className="data-in h-64 w-full sm:h-72" role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 22, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="name"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: CHART.grid }}
              interval="preserveStartEnd"
              minTickGap={20}
              tickMargin={8}
            />
            <YAxis
              width={44}
              domain={[0, 'auto']}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => formatDecimal(v)}
            />
            <Tooltip
              cursor={{ fill: 'var(--secondary)', opacity: 0.6 }}
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  payload={props.payload}
                  valueLabel={label}
                  format={formatDecimal}
                />
              )}
            />
            <Bar dataKey="value" radius={[10, 10, 4, 4]} maxBarSize={44} isAnimationActive={false}>
              {data.map((row, index) => (
                <Cell key={row.name} fill={index === latest ? CHART.line : CHART.quiet} />
              ))}
              {labelled ? (
                <LabelList
                  dataKey="value"
                  position="top"
                  offset={6}
                  formatter={(v: unknown) => formatDecimal(Number(v))}
                  style={{ fill: 'var(--foreground)', fontSize: 12, fontWeight: 700 }}
                />
              ) : null}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartData
        caption={label}
        head={[t.dash.overview.period, label]}
        rows={data.map((r) => [r.name, formatDecimal(r.value)] as const)}
      />
    </>
  );
}
