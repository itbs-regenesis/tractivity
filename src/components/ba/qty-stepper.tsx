'use client';

import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';
import { cn } from '@/lib/utils';

type Props = {
  /** Null shows an empty box: nothing counted yet. */
  value: number | null;
  onChange: (value: number) => void;
  max: number;
  /** Accessible names, already filled with the product name. */
  label: string;
  increaseLabel: string;
  decreaseLabel: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
};

/** A quantity control with thumb sized buttons and a number box for typing. */
export function QtyStepper({
  value,
  onChange,
  max,
  label,
  increaseLabel,
  decreaseLabel,
  placeholder = '-',
  disabled,
  className,
}: Props) {
  const inputId = useId();
  const clamp = (n: number) => Math.min(max, Math.max(0, Math.trunc(n)));
  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <button
        type="button"
        aria-label={decreaseLabel}
        disabled={disabled || (value !== null && value <= 0)}
        onClick={() => onChange(clamp((value ?? 0) - 1))}
        className="flex size-12 shrink-0 items-center justify-center rounded-lg border bg-card text-foreground transition-colors duration-150 active:bg-accent disabled:opacity-40"
      >
        <Minus className="size-5" aria-hidden="true" />
      </button>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <input
        id={inputId}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        pattern="[0-9]*"
        placeholder={placeholder}
        disabled={disabled}
        value={value === null ? '' : String(value)}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
          if (digits !== '') onChange(clamp(Number(digits)));
        }}
        onFocus={(event) => event.target.select()}
        className="num h-12 w-16 min-w-0 rounded-lg border border-input bg-background text-center text-lg font-semibold outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
      />
      <button
        type="button"
        aria-label={increaseLabel}
        disabled={disabled || (value !== null && value >= max)}
        onClick={() => onChange(clamp((value ?? 0) + 1))}
        className="flex size-12 shrink-0 items-center justify-center rounded-lg border bg-primary text-primary-foreground transition-colors duration-150 active:opacity-80 disabled:opacity-40"
      >
        <Plus className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
