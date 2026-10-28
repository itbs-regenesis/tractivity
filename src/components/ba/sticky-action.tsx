import type { ReactNode } from 'react';

/**
 * The main action of a BA screen: always at the bottom, above the navigation bar, big enough for a
 * thumb. One primary action per screen.
 */
export function StickyAction({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 rounded-t-[var(--radius-card)] bg-card px-4 py-3 [box-shadow:var(--bar-shadow-up)]">
      <div className="mx-auto grid max-w-xl gap-2">{children}</div>
    </div>
  );
}
