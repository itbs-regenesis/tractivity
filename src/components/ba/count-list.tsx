'use client';

import { CircleDashed, PackageOpen } from 'lucide-react';
import type { CatalogueItemDto } from '@/lib/api-schemas';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { QtyStepper } from './qty-stepper';

export type Counts = Record<string, number | null>;

export function groupByRange(
  products: readonly CatalogueItemDto[],
): Array<{ range: string; items: CatalogueItemDto[] }> {
  const groups = new Map<string, CatalogueItemDto[]>();
  for (const product of products) {
    const list = groups.get(product.range) ?? [];
    list.push(product);
    groups.set(product.range, list);
  }
  return [...groups].map(([range, items]) => ({ range, items }));
}

/**
 * Says how a product stands: not counted yet, counted and empty (0 is a real answer: the counter
 * may simply not have been restocked), or counted. Word and icon, never color alone.
 */
function CountState({ value }: { value: number | null }) {
  if (value === null) {
    return (
      <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
        <CircleDashed className="size-3.5" aria-hidden="true" />
        {t.ba.count.empty}
      </span>
    );
  }
  if (value === 0) {
    return (
      <span
        className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-info"
        title={t.ba.count.zeroHint}
      >
        <PackageOpen className="size-3.5" aria-hidden="true" />
        {t.ba.count.zero}
      </span>
    );
  }
  return null;
}

/** The 31 products grouped by range, each with a stepper. Used for the opening and closing count. */
export function CountList({
  products,
  counts,
  onChange,
  max,
}: {
  products: readonly CatalogueItemDto[];
  counts: Counts;
  onChange: (productId: string, qty: number) => void;
  max: number;
}) {
  return (
    <div className="grid gap-6">
      {groupByRange(products).map((group) => {
        const done = group.items.filter(
          (p) => counts[p.id] !== null && counts[p.id] !== undefined,
        ).length;
        return (
          <section
            key={group.range}
            aria-labelledby={`range-${group.range}`}
            className="grid gap-2"
          >
            <div className="-mx-4 flex items-center justify-between bg-background px-4 py-2">
              <h2
                id={`range-${group.range}`}
                className="text-sm font-bold tracking-wide text-primary-text"
              >
                {group.range}
              </h2>
              <span className="num text-xs text-muted-foreground">
                {fill(t.ba.count.rangeCount, { done, total: group.items.length })}
              </span>
            </div>
            <ul className="grid gap-2">
              {group.items.map((product) => (
                <li
                  key={product.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-snug">{product.name}</span>
                    <CountState value={counts[product.id] ?? null} />
                  </span>
                  <QtyStepper
                    value={counts[product.id] ?? null}
                    onChange={(qty) => onChange(product.id, qty)}
                    max={max}
                    label={fill(t.ba.count.qty, { name: product.name })}
                    increaseLabel={fill(t.ba.count.increase, { name: product.name })}
                    decreaseLabel={fill(t.ba.count.decrease, { name: product.name })}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export const countedCount = (products: readonly CatalogueItemDto[], counts: Counts): number =>
  products.filter((p) => counts[p.id] !== null && counts[p.id] !== undefined).length;

export function toCountLines(products: readonly CatalogueItemDto[], counts: Counts) {
  return products.map((p) => ({ productId: p.id, qty: counts[p.id] ?? 0 }));
}
