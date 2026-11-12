'use client';

import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDecimal } from '@/lib/format';
import { AXIS_TICK, CHART, ChartData } from './chart-kit';

export type ScoreRow = { name: string; overall: number | null; compare: number | null };

type TipProps = {
  active?: boolean | undefined;
  payload?: ReadonlyArray<{ payload?: unknown }> | undefined;
};

/**
 * Scorecard score per month (Revision 6): the average of all stores in the brand colour and,
 * when the viewer picks a region, that region in the second tone and dashed, so the two lines
 * differ by more than colour. A month without scorecards leaves a gap, never a zero.
 */
export default function ScoreChart({
  rows,
  label,
  overallLabel,
  compareLabel,
}: {
  rows: ScoreRow[];
  label: string;
  overallLabel: string;
  compareLabel: string | null;
}) {
  const tip = ({ active, payload }: TipProps) => {
    const row = active ? (payload?.[0]?.payload as ScoreRow | undefined) : undefined;
    if (!row) return null;
    return (
      <div className="rounded-2xl bg-popover px-3.5 py-2.5 text-popover-foreground shadow-lg ring-1 ring-border">
        <p className="text-xs font-bold text-muted-foreground">{row.name}</p>
        <p className="num text-sm font-bold">
          {overallLabel}: {row.overall === null ? '-' : `${formatDecimal(row.overall)}%`}
        </p>
        {compareLabel ? (
          <p className="num text-sm font-bold">
            {compareLabel}: {row.compare === null ? '-' : `${formatDecimal(row.compare)}%`}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <div className="data-in h-64 w-full sm:h-72" role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="name"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: CHART.grid }}
              minTickGap={20}
              tickMargin={8}
            />
            <YAxis
              width={44}
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => `${v}%`}
            />
            <Tooltip content={(props) => tip(props)} />
            <Line
              type="linear"
              dataKey="overall"
              stroke={CHART.line}
              strokeWidth={3}
              dot={{ r: 4, fill: CHART.line, strokeWidth: 0 }}
              activeDot={{ r: 6 }}
              connectNulls
              isAnimationActive={false}
            />
            {compareLabel ? (
              <Line
                type="linear"
                dataKey="compare"
                stroke={CHART.attention}
                strokeWidth={2.5}
                strokeDasharray="6 4"
                dot={{ r: 3.5, fill: CHART.attention, strokeWidth: 0 }}
                connectNulls
                isAnimationActive={false}
              />
            ) : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ChartData
        caption={label}
        head={[overallLabel, compareLabel ?? '']}
        rows={rows.map(
          (r) =>
            [
              r.name,
              `${r.overall === null ? '-' : `${formatDecimal(r.overall)}%`}${
                compareLabel
                  ? ` / ${r.compare === null ? '-' : `${formatDecimal(r.compare)}%`}`
                  : ''
              }`,
            ] as const,
        )}
      />
    </>
  );
}
