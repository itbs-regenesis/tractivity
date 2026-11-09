'use client';

import { useSyncExternalStore } from 'react';

/**
 * True while a media query matches. The server and the first render say false, so the page the
 * server drew and the first client render agree; the real answer arrives right after.
 */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** A phone: dropdowns and date pickers open as a sheet from the bottom instead of a small popover. */
export const useNarrow = () => useMedia('(max-width: 639px)');
