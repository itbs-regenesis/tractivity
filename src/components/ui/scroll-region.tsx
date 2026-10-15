import type { ReactNode } from 'react';
import { id } from '@/lib/i18n/id';

/**
 * A horizontally scrollable area (a wide table). It takes focus, so keyboard users can scroll it
 * with the arrow keys (WCAG 2.1.1, and axe's scrollable-region-focusable).
 */
export function ScrollRegion({ className, children }: { className?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be focusable
    // biome-ignore lint/a11y/useSemanticElements: a div is the scroll container; the role names it
    <div tabIndex={0} role="region" aria-label={id.common.scrollable} className={className}>
      {children}
    </div>
  );
}
