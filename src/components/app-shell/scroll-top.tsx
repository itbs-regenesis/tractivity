'use client';

import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { id } from '@/lib/i18n/id';

/**
 * A round button that takes the page back to the top with a smooth scroll (D131). It appears once
 * the page has been scrolled a screen or so and is not in the page (nor the tab order) before that. It sits above
 * the bottom navigation on a phone or tablet.
 */
export function ScrollTop() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setShow(window.scrollY > 600));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
    };
  }, []);

  if (!show) return null;
  return (
    <button
      type="button"
      data-no-print
      data-scroll-top
      aria-label={id.common.backToTop}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="animate-in fade-in-0 slide-in-from-bottom-3 fixed right-4 bottom-[calc(var(--bottom-ui)+0.5rem)] z-30 grid size-12 place-items-center rounded-full bg-primary text-primary-foreground duration-300 ease-out [box-shadow:var(--clay-raised)] transition-[background-color,transform] hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none active:scale-95 print:hidden lg:right-8 lg:bottom-8"
    >
      <ArrowUp className="size-5" aria-hidden="true" />
    </button>
  );
}
