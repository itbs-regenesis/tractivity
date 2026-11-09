'use client';

import { useEffect, useState } from 'react';
import { BrandLockup } from '@/components/brand/brand-lockup';
import { formatDateTime } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id } from '@/lib/i18n/id';

/**
 * The head of a printed dashboard page (D112, D119): the logo and name on the left, who printed
 * it and when on the right. It is invisible on screen. The time is taken again when the print
 * dialog opens, so a page that stayed open all morning does not print the time it was loaded.
 */
export function PrintHeader({ person }: { person: string }) {
  const [time, setTime] = useState('');
  useEffect(() => {
    const update = () => setTime(formatDateTime(new Date()));
    update();
    window.addEventListener('beforeprint', update);
    return () => window.removeEventListener('beforeprint', update);
  }, []);
  return (
    <div className="mb-4 hidden items-end justify-between gap-6 border-b border-black pb-3 print:flex">
      <BrandLockup size="md" subtitle />
      <p className="num text-right text-xs">{fill(id.print.printedBy, { name: person, time })}</p>
    </div>
  );
}
