'use client';

import { cn } from '@/lib/utils';

export type SegmentedOption<T extends string> = { value: T; label: string };

/**
 * A short row of exclusive choices shown as buttons (the period of a dashboard, the grain of a
 * chart). It is a group of toggle buttons (aria-pressed), so a screen reader hears which one is
 * on, and each one is a 44px or 36px target.
 *  - "chips": separate pills that wrap onto a second line on a phone (filters);
 *  - "track": one joined track with a raised thumb on the chosen option (small switches in a card).
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  variant = 'chips',
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  label: string;
  variant?: 'chips' | 'track';
  className?: string;
}) {
  const track = variant === 'track';
  return (
    <fieldset className={cn('m-0 min-w-0 border-0 p-0', track && 'inline-block max-w-full')}>
      <legend className="sr-only">{label}</legend>
      <div
        className={cn(
          track
            ? 'inline-flex max-w-full items-center gap-1 rounded-full bg-muted p-1 clay-inset'
            : 'flex flex-wrap gap-2',
          className,
        )}
      >
        {options.map((option) => {
          const on = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(option.value)}
              className={cn(
                'rounded-full text-sm font-bold whitespace-nowrap outline-none transition-[background-color,color,transform] duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.97]',
                track ? 'min-h-11 px-3.5' : 'min-h-11 border px-4',
                on
                  ? track
                    ? 'bg-card text-primary-text clay-flat'
                    : 'border-primary bg-primary text-primary-foreground clay-flat'
                  : track
                    ? 'text-muted-foreground hover:text-foreground'
                    : 'border-input bg-card text-foreground hover:bg-secondary',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
