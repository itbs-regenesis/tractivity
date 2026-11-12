import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/utils';

/**
 * The company mark: the phoenix of the Regenesis logo, without its lettering (D111). It is drawn as
 * a mask (globals.css, .brand-mark) from one file, so it takes the colour of its place and always
 * matches the name next to it: brand green on light, the lighter green on dark.
 */
export function BrandMark({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('brand-mark', className)} />;
}

const SIZES = {
  /** Login and setup pages: mark and name on one row, centred on each other. */
  lg: { mark: 'h-14', name: 'text-[2.125rem]', gap: 'gap-3.5', sub: 'text-sm' },
  /** Top bar and sidebar. */
  md: { mark: 'h-9', name: 'text-[1.375rem]', gap: 'gap-2.5', sub: 'text-xs' },
} as const;

/**
 * The phoenix and the name "Tractivity" side by side, level with each other, with the subtitle
 * under them when asked. The name always comes from BRAND.name, so every page spells it the same
 * way. The mark is 1.6 times as tall as the name's letters, on every screen.
 */
export function BrandLockup({
  size = 'md',
  subtitle = false,
  align = 'start',
  className,
}: {
  size?: keyof typeof SIZES;
  subtitle?: boolean;
  align?: 'start' | 'center';
  className?: string;
}) {
  const s = SIZES[size];
  return (
    <div
      className={cn('grid gap-1.5', align === 'center' ? 'justify-items-center' : '', className)}
      data-brand-lockup
    >
      <div className={cn('flex items-center', s.gap, align === 'center' && 'justify-center')}>
        <BrandMark className={s.mark} />
        <span
          data-brand-wordmark
          className={cn(
            'font-display font-semibold leading-none tracking-tight text-[color:var(--brand-wordmark)]',
            s.name,
          )}
        >
          {BRAND.name}
        </span>
      </div>
      {subtitle ? (
        <span
          className={cn(
            'leading-snug text-muted-foreground',
            s.sub,
            align === 'center' && 'text-center',
          )}
        >
          {BRAND.subtitle}
        </span>
      ) : null}
    </div>
  );
}
