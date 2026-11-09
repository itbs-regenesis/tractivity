'use client';

import type { ReactNode } from 'react';
import { useMemo } from 'react';

/** The axis text of every chart: the theme's axis colour, never smaller than 12 px. */
export const AXIS_TICK = { fill: 'var(--chart-axis)', fontSize: 12 } as const;

/** Chart colours come from the theme tokens, so light and dark are both right without a branch. */
export const CHART = {
  line: 'var(--chart-1)',
  quiet: 'var(--chart-2)',
  attention: 'var(--chart-3)',
  grid: 'var(--chart-grid)',
} as const;

/** The entry animation is skipped when the person asked for less motion. */
export function useChartMotion(): { animate: boolean } {
  return useMemo(
    () => ({
      animate:
        typeof window !== 'undefined' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    }),
    [],
  );
}

type TooltipRow = { name: string; value: number; isOpen?: boolean };

/**
 * The card that follows the pointer or the finger: the period, the value with its unit, and a note
 * when the period is still running. Built from the same tokens as every other floating panel.
 */
export function ChartTooltip({
  active,
  payload,
  valueLabel,
  format,
  openNote,
}: {
  active?: boolean | undefined;
  payload?: ReadonlyArray<{ payload?: unknown }> | undefined;
  valueLabel: string;
  format: (value: number) => string;
  openNote?: string;
}) {
  const row = active ? (payload?.[0]?.payload as TooltipRow | undefined) : undefined;
  if (!row) return null;
  return (
    <div className="rounded-2xl bg-popover px-3.5 py-2.5 text-popover-foreground shadow-lg ring-1 ring-border">
      <p className="text-xs font-bold text-muted-foreground">{row.name}</p>
      <p className="num text-base font-bold">
        {format(row.value)}{' '}
        <span className="text-xs font-semibold text-muted-foreground">{valueLabel}</span>
      </p>
      {row.isOpen && openNote ? (
        <p className="text-xs font-semibold text-muted-foreground">{openNote}</p>
      ) : null}
    </div>
  );
}

/**
 * The same numbers as a table for a screen reader, which cannot read a drawing. It is invisible and
 * sits beside the chart (a role="img" element hides what is inside it).
 */
export function ChartData({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: readonly [string, string];
  rows: ReadonlyArray<readonly [string, ReactNode]>;
}) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{head[0]}</th>
          <th scope="col">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
