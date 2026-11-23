'use client';

import { CloudCheck, CloudOff, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { useSync } from './sync-provider';

/** The small indicator in the top bar: everything saved, sending, waiting for signal, or refused. */
export function SyncBadge() {
  const { items, foreign, online, flushing, discard, retry, flushNow } = useSync();
  const [open, setOpen] = useState(false);
  const pending = items.filter((i) => i.status === 'pending');
  const failed = items.filter((i) => i.status === 'failed');

  let Icon = CloudCheck;
  let text: string = t.ba.sync.synced;
  let tone = 'text-muted-foreground';
  if (failed.length > 0) {
    Icon = TriangleAlert;
    text = fill(t.ba.sync.failed, { n: failed.length });
    tone = 'text-danger';
  } else if (pending.length > 0 && (!online || !flushing)) {
    Icon = CloudOff;
    text = fill(t.ba.sync.waiting, { n: pending.length });
    tone = 'text-warning';
  } else if (flushing || pending.length > 0) {
    Icon = LoaderCircle;
    text = t.ba.sync.syncing;
    tone = 'text-info';
  }

  const interactive = items.length > 0 || foreign > 0;
  const content = (
    <>
      <Icon
        className={`size-4 ${Icon === LoaderCircle ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span className="hidden text-xs font-medium sm:inline">{text}</span>
    </>
  );

  return (
    <>
      {interactive ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={text}
          className={`flex min-h-12 items-center gap-1.5 rounded-lg px-2 ${tone}`}
        >
          {content}
        </button>
      ) : (
        <span
          role="status"
          aria-label={text}
          className={`flex min-h-12 items-center gap-1.5 px-2 ${tone}`}
        >
          {content}
        </span>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{t.ba.sync.title}</SheetTitle>
            <SheetDescription>{t.ba.sync.body}</SheetDescription>
          </SheetHeader>
          <ul className="grid gap-2 px-4 pb-4">
            {items.map((item) => (
              <li key={item.id} className="grid gap-2 rounded-2xl bg-card clay-flat px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{t.ba.sync.kind[item.kind]}</span>
                  <span
                    className={
                      item.status === 'failed' ? 'text-sm text-danger' : 'text-sm text-warning'
                    }
                  >
                    {item.status === 'failed' ? t.ba.sync.failedItem : t.ba.sync.pending}
                  </span>
                </div>
                {item.error ? <p className="text-sm text-danger">{item.error}</p> : null}
                <div className="flex flex-wrap gap-2">
                  {item.status === 'failed' ? (
                    <Button variant="outline" onClick={() => void retry(item.id)}>
                      {t.ba.sync.retry}
                    </Button>
                  ) : null}
                  <Button variant="ghost" onClick={() => void discard(item.id)}>
                    {t.ba.sync.discard}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {foreign > 0 ? (
            <p role="status" className="px-4 pb-3 text-sm text-muted-foreground">
              {fill(t.ba.sync.foreign, { n: foreign })}
            </p>
          ) : null}
          <div className="px-4 pb-4">
            <Button className="w-full" onClick={() => void flushNow()}>
              {t.common.refresh}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
