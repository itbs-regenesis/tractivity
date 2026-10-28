'use client';

import { type ReactNode, useEffect, useRef } from 'react';

/**
 * The main action of a BA screen: always at the bottom, above the navigation bar, big enough for a
 * thumb. One primary action per screen. While it is on screen it raises --bottom-ui by its own
 * height, so toasts appear above it instead of covering the button.
 */
export function StickyAction({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty('--bottom-ui', `${node.offsetHeight + 80}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--bottom-ui');
    };
  }, []);
  return (
    <div
      ref={ref}
      className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 rounded-t-[var(--radius-card)] bg-card px-4 py-3 [box-shadow:var(--bar-shadow-up)]"
    >
      <div className="mx-auto grid max-w-xl gap-2">{children}</div>
    </div>
  );
}
