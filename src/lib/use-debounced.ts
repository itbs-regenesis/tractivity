'use client';

import { useEffect, useState } from 'react';

/**
 * A value that follows `value` after it has stopped changing for `ms` milliseconds. A search box
 * keeps its own state for typing and feeds this to the request, so one request goes out when the
 * person pauses, not one per key.
 */
export function useDebouncedValue<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
