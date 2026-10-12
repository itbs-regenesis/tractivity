'use client';

import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';

/** Quantity stepper with 48px targets. The label names the product for screen readers. */
export function Stepper({
  value,
  max,
  name,
  onChange,
}: {
  value: number;
  max: number;
  name: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={t.sell.decrease.replace('{name}', name)}
        onClick={() => onChange(value - 1)}
      >
        <Minus aria-hidden="true" />
      </Button>
      <span className="w-9 text-center text-lg font-semibold tabular-nums" aria-live="polite">
        {formatNumber(value)}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={t.sell.increase.replace('{name}', name)}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus aria-hidden="true" />
      </Button>
    </div>
  );
}
