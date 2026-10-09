'use client';

import { setNonce } from 'get-nonce';
import { useEffect } from 'react';

/**
 * Radix dialogs, sheets and selects lock page scroll through react-remove-scroll, which injects
 * a <style> tag at runtime. Under the strict nonce CSP that tag is blocked unless it carries the
 * nonce, so the per request nonce is handed to the library here. Runs in the browser only (the
 * style is injected on interaction, long after hydration).
 */
export function NonceBridge({ nonce }: { nonce: string }) {
  useEffect(() => {
    if (nonce) setNonce(nonce);
  }, [nonce]);
  return null;
}
