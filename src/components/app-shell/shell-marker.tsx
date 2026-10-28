'use client';

import { useEffect } from 'react';

/** Tells the stylesheet which shell is on screen (the toasts sit at a different height in each). */
export function ShellMarker({ kind }: { kind: 'ba' | 'dash' }) {
  useEffect(() => {
    document.documentElement.dataset.shell = kind;
    return () => {
      delete document.documentElement.dataset.shell;
    };
  }, [kind]);
  return null;
}
