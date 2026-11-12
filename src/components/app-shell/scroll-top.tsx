'use client';

import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { id } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';

/**
 * A round button that takes the page back to the top with a smooth scroll (D131). It appears once
 * the page has been scrolled a screen or so and is out of the tab order while hidden. It sits above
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

  return (
    <button
      type="button"
      data-no-print
      aria-label={id.common.backToTop}
      aria-hidden={!show}
      tabIndex={show ? 0 : -1}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className={cn(
        'fixed right-4 bottom-[calc(var(--bottom-ui)+0.5rem)] z-30 grid size-12 place-items-center rounded-full bg-primary text-primary-foreground transition-[opacity,transform,background-color] duration-300 ease-out [box-shadow:var(--clay-raised)] hover:bg-primary/90 active:scale-95 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none print:hidden lg:right-8 lg:bottom-8',
        show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
      )}
    >
      <ArrowUp className="size-5" aria-hidden="true" />
    </button>
  );
}
