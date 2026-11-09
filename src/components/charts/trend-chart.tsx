'use client';

import { useId } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { addDays, type BusinessDate } from '@/domain/dates';
import type { TrendPointDto } from '@/lib/api-schemas-dash';
import { formatBusinessDate, formatMonth, formatNumber } from '@/lib/format';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { AXIS_TICK, CHART, ChartData, ChartTooltip, useChartMotion } from './chart-kit';

type Grain = 'day' | 'week' | 'month';

function label(bucket: string, grain: Grain): string {
  return grain === 'month' ? formatMonth(bucket.slice(0, 7)) : formatBusinessDate(bucket, 'short');
}

/** Whether the day, week or month that starts at `bucket` has not finished yet. */
function isRunning(bucket: string, grain: Grain, today: BusinessDate): boolean {
  if (grain === 'day') return bucket === today;
  if (grain === 'month') return bucket.slice(0, 7) === today.slice(0, 7);
  return bucket <= today && today < addDays(bucket as BusinessDate, 7);
}

/**
 * Units sold over time (D114). Straight lines between the points, because a day's count is a
 * count and a smoothed curve would invent values between days. The day, week or month that is
 * still running is drawn dashed with a hollow point, so a half finished day does not read as a
 * crash. The area under the line is a soft fade of the brand colour. Colours are theme tokens.
 */
export default function TrendChart({
  points,
  grain,
  unitsLabel,
  today,
}: {
  points: TrendPointDto[];
  grain: Grain;
  unitsLabel: string;
  today: BusinessDate;
}) {
  const gradientId = useId();
  const { animate } = useChartMotion();

  const rows = points.map((p) => ({
    name: label(p.bucket, grain),
    value: p.units,
    isOpen: isRunning(p.bucket, grain, today),
  }));
  const lastDone = rows.reduce((found, row, index) => (row.isOpen ? found : index), -1);
  const data = rows.map((row, index) => ({
    ...row,
    done: row.isOpen ? null : row.value,
    // the dashed piece starts at the last finished point so the two pieces touch
    running: row.isOpen || index === lastDone ? row.value : null,
  }));
  const dots = data.length <= 31;

  return (
    <>
      <div className="h-64 w-full sm:h-72" role="img" aria-label={unitsLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CHART.line} stopOpacity={0.24} />
                <stop offset="100%" stopColor={CHART.line} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={CHART.grid} strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="name"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: CHART.grid }}
              minTickGap={28}
              tickMargin={8}
            />
            <YAxis
              allowDecimals={false}
              width={44}
              domain={[0, 'auto']}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => formatNumber(v)}
            />
            <Tooltip
              cursor={{ stroke: CHART.quiet, strokeDasharray: '3 3' }}
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  payload={props.payload}
                  valueLabel={unitsLabel}
                  format={formatNumber}
                  openNote={t.dash.overview.running}
                />
              )}
            />
            <Area
              type="linear"
              dataKey="done"
              stroke={CHART.line}
              strokeWidth={2.5}
              fill={`url(#${gradientId})`}
              dot={
                dots ? { r: 3.5, strokeWidth: 2, fill: 'var(--card)', stroke: CHART.line } : false
              }
              activeDot={{ r: 5.5, strokeWidth: 2, fill: CHART.line, stroke: 'var(--card)' }}
              connectNulls={false}
              isAnimationActive={animate}
              animationDuration={450}
              animationEasing="ease-out"
            />
            <Line
              type="linear"
              dataKey="running"
              stroke={CHART.line}
              strokeWidth={2.5}
              strokeDasharray="6 5"
              dot={(props) => {
                const { cx, cy, index, payload } = props as {
                  cx: number;
                  cy: number;
                  index: number;
                  payload: { isOpen: boolean };
                };
                if (!payload.isOpen || cx === undefined) return <g key={index} />;
                return (
                  <circle
                    key={index}
                    cx={cx}
                    cy={cy}
                    r={4.5}
                    strokeWidth={2.5}
                    stroke={CHART.line}
                    fill="var(--card)"
                  />
                );
              }}
              activeDot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ChartData
        caption={unitsLabel}
        head={[t.dash.overview.period, unitsLabel]}
        rows={rows.slice(-60).map((r) => [r.name, formatNumber(r.value)] as const)}
      />
    </>
  );
}
