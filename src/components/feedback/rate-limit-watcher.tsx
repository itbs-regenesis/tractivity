'use client';

import { useEffect, useRef } from 'react';
import { RATE_LIMITED_EVENT } from '@/lib/cooldown';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { useToast } from './feedback-provider';

/** Tells the person once, not for every refused call, that the server asked everyone to wait. */
export function RateLimitWatcher() {
  const { toast } = useToast();
  const lastShown = useRef(0);

  useEffect(() => {
    const onLimited = (event: Event) => {
      if (Date.now() - lastShown.current < 5000) return;
      lastShown.current = Date.now();
      const seconds = Number((event as CustomEvent<{ seconds: number }>).detail?.seconds ?? 10);
      toast({
        title: t.confirm.rateLimit.title,
        body: fill(t.confirm.rateLimit.body, { n: seconds }),
        tone: 'info',
        durationMs: Math.min(15_000, Math.max(4_000, seconds * 1000)),
      });
    };
    window.addEventListener(RATE_LIMITED_EVENT, onLimited);
    return () => window.removeEventListener(RATE_LIMITED_EVENT, onLimited);
  }, [toast]);

  return null;
}
