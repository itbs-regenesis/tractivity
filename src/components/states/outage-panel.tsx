'use client';

import { useEffect, useState } from 'react';
import { ErrorPanel } from '@/components/states/error-panel';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';

const EVERY = 8;

/**
 * Shown while the database cannot be reached. It asks /api/ready every few seconds and takes the
 * person back to the entry page on its own as soon as the answer is "ready".
 */
export function OutagePanel() {
  const [left, setLeft] = useState(EVERY);

  useEffect(() => {
    let active = true;
    const timer = window.setInterval(async () => {
      if (!active) return;
      setLeft((s) => {
        if (s > 1) return s - 1;
        fetch('/api/ready', { cache: 'no-store' })
          .then((response) => {
            if (response.ok && active) window.location.replace('/');
          })
          .catch(() => undefined);
        return EVERY;
      });
    }, 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <ErrorPanel
      scene="service"
      title={t.errorPages.unavailableTitle}
      body={t.errorPages.unavailableBody}
      primary={{ href: '/', label: t.errorPages.home }}
      contact
    >
      <p role="status" className="num text-sm font-medium text-info">
        {fill(t.errorPages.unavailableChecking, { s: left })}
      </p>
    </ErrorPanel>
  );
}
