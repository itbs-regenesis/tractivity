import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/utils';

/**
 * The company logo, green on light and white on dark (both files are in public/icons). Both images
 * are in the page and the stylesheet shows the right one for the theme (see .brand-logo in
 * globals.css), so there is no flash and no script. The logo is 356 x 138.
 */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <>
      {/* biome-ignore lint/performance/noImgElement: a fixed local file; next/image would add a loader and a CSP exception */}
      <img
        src="/icons/logo-green.png"
        alt=""
        width={356}
        height={138}
        decoding="async"
        className={cn('brand-logo brand-logo-light h-auto w-auto', className)}
      />
      {/* biome-ignore lint/performance/noImgElement: same as above */}
      <img
        src="/icons/logo-white.png"
        alt=""
        width={356}
        height={138}
        decoding="async"
        className={cn('brand-logo brand-logo-dark h-auto w-auto', className)}
      />
    </>
  );
}

const SIZES = {
  /** Login and setup pages: logo and name side by side, level with each other, centred. */
  lg: { logo: 'h-14', name: 'text-3xl', gap: 'gap-4', sub: 'text-xs' },
  /** Top bar and sidebar. */
  md: { logo: 'h-9', name: 'text-xl', gap: 'gap-2.5', sub: 'text-xs' },
} as const;

/**
 * Logo and product name on one row, centred on each other, with the subtitle under them when
 * asked. The name is always written from BRAND.name so every page spells it the same way.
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
      className={cn('grid gap-1', align === 'center' ? 'justify-items-center' : '', className)}
      data-brand-lockup
    >
      <div className={cn('flex items-center', s.gap, align === 'center' && 'justify-center')}>
        <BrandLogo className={s.logo} />
        <span className={cn('font-bold leading-none tracking-tight text-primary-text', s.name)}>
          {BRAND.name}
        </span>
      </div>
      {subtitle ? (
        <span className={cn('text-muted-foreground', s.sub, align === 'center' && 'text-center')}>
          {BRAND.subtitle}
        </span>
      ) : null}
    </div>
  );
}
