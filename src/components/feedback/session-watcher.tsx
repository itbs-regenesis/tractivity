'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { SESSION_EXPIRED_EVENT } from '@/lib/api-client';
import { id as t } from '@/lib/i18n/id';
import { consumeLeaving, markLeaving } from '@/lib/session-flag';
import { useConfirm } from './feedback-provider';

const signedInArea = (path: string) => path.startsWith('/ba') || path.startsWith('/dasbor');

/**
 * When the session is over, a dialog explains it instead of the screen just changing.
 *  - A request that finds the session over (a 401) shows the dialog on the page the person is on,
 *    and "Masuk lagi" takes them to the sign in page.
 *  - Following a link after the session ended makes the server send the person to the sign in
 *    page; the dialog then explains why they landed there.
 * Nothing that waits in the DA's queue is touched: it stays on the device and is sent after the
 * next sign in with the same account.
 */
export function SessionWatcher() {
  const { decide } = useConfirm();
  const router = useRouter();
  const pathname = usePathname();
  const showing = useRef(false);
  const previous = useRef(pathname);

  // a request found out the session is over
  useEffect(() => {
    const onExpired = async () => {
      if (showing.current || pathname === '/login') return;
      showing.current = true;
      const decision = await decide({
        title: t.confirm.session.title,
        body: t.confirm.session.body,
        confirmLabel: t.confirm.session.confirm,
        cancelLabel: t.confirm.session.later,
      });
      if (decision === 'confirm') {
        markLeaving(); // the trip to the sign in page is wanted: no second explanation there
        router.replace('/login');
      }
      // asked again only after a while, so polling does not bring the dialog back at once
      window.setTimeout(() => {
        showing.current = false;
      }, 30_000);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [decide, pathname, router]);

  // landed on the sign in page from inside the app without having asked for it
  useEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (pathname !== '/login' || !signedInArea(from)) return;
    if (consumeLeaving()) return;
    void decide({
      title: t.confirm.session.title,
      body: t.confirm.session.landedBody,
      confirmLabel: t.confirm.session.landedConfirm,
      cancelLabel: t.confirm.session.later,
    });
  }, [pathname, decide]);

  return null;
}
