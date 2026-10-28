'use client';

import { useCallback, useEffect } from 'react';
import { id as t } from '@/lib/i18n/id';
import { useConfirm } from './feedback-provider';

/**
 * Closing a form that has unsaved changes asks first. Use the returned function for every way of
 * closing (the cancel button, the close button, Esc and a tap outside).
 */
export function useDiscardGuard(dirty: boolean, onClose: () => void): () => Promise<void> {
  const { confirm } = useConfirm();
  return useCallback(async () => {
    if (!dirty) {
      onClose();
      return;
    }
    const discard = await confirm({
      title: t.confirm.discard.title,
      body: t.confirm.discard.body,
      confirmLabel: t.confirm.discard.confirm,
      cancelLabel: t.confirm.discard.keep,
      tone: 'danger',
    });
    if (discard) onClose();
  }, [confirm, dirty, onClose]);
}

/**
 * For a form that is a page and not a dialog: while it holds unsaved changes, closing the tab or
 * reloading shows the browser's own warning, and following a link inside the app asks first. The
 * back button of the browser cannot be intercepted reliably, so it only gets the tab warning.
 */
export function useLeaveGuard(dirty: boolean, onLeave: (href: string) => void): void {
  const { confirm } = useConfirm();
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      const link = (event.target as HTMLElement | null)?.closest('a[href]');
      if (!link || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      const href = link.getAttribute('href') ?? '';
      if (!href.startsWith('/') || link.getAttribute('target') === '_blank') return;
      event.preventDefault();
      event.stopPropagation();
      void confirm({
        title: t.confirm.discard.title,
        body: t.confirm.discard.body,
        confirmLabel: t.confirm.discard.confirm,
        cancelLabel: t.confirm.discard.keep,
        tone: 'danger',
      }).then((leave) => {
        if (leave) onLeave(href);
      });
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, confirm, onLeave]);
}
