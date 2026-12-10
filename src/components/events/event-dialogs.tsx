'use client';

import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { EventDto } from '@/lib/api-schemas-events';
import { formatBusinessDate } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { idEvents as e } from '@/lib/i18n/id-events';

/** Stores named in the popup before the rest are folded away. */
const STORES_SHOWN = 6;

export const rangeText = (event: EventDto) =>
  event.startDate === event.endDate
    ? formatBusinessDate(event.startDate, 'short')
    : fill(e.range, {
        from: formatBusinessDate(event.startDate, 'short'),
        to: formatBusinessDate(event.endDate, 'short'),
      });

const Mark = () => <span aria-hidden="true" className="size-3.5 shrink-0 rounded bg-primary" />;

/** The events of one date, for a day that has more than a finger can pick out of its square. */
export function DayEventsDialog({
  date,
  events,
  onOpen,
  onAdd,
  onClose,
}: {
  date: string;
  events: EventDto[];
  onOpen: (event: EventDto) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-10 leading-snug">{formatBusinessDate(date)}</DialogTitle>
          <DialogDescription>{fill(e.dayCount, { n: events.length })}</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {events.map((event) => (
            <li key={event.id}>
              <button
                type="button"
                onClick={() => onOpen(event)}
                className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-muted/40 px-3 py-2 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Mark />
                <span className="grid min-w-0 gap-0.5">
                  <span className="text-sm font-semibold break-words">{event.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {rangeText(event)} · {fill(e.stores, { n: event.outlets.length })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <Button type="button" className="min-h-12 w-full" onClick={onAdd}>
          <Plus className="size-4" aria-hidden="true" />
          {e.form.addTitle}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

/** Everything about one event, with change and remove for the people who may (D173). */
export function EventDetailDialog({
  event,
  onEdit,
  onRemove,
  onClose,
}: {
  event: EventDto;
  onEdit: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const discounted = event.discounts.filter((d) => d.percent > 0);
  const names = event.outlets.map((o) => o.name);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <div className="-mt-3 -mr-3 flex justify-end gap-1">
          {event.canEdit ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-12"
                onClick={onEdit}
                aria-label={`${e.edit}: ${event.name}`}
                title={e.edit}
              >
                <Pencil className="size-5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-12"
                onClick={onRemove}
                aria-label={`${e.remove}: ${event.name}`}
                title={e.remove}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-12"
            onClick={onClose}
            aria-label={t.common.close}
            title={t.common.close}
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>
        <DialogHeader className="text-left">
          <div className="flex items-start gap-3">
            <span className="flex h-6 items-center">
              <Mark />
            </span>
            <div className="grid min-w-0 gap-1">
              <DialogTitle className="leading-snug break-words">{event.name}</DialogTitle>
              <DialogDescription>{rangeText(event)}</DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <ul className="flex flex-wrap gap-1.5">
          {event.promoTypes.map((type) => (
            <li
              key={type}
              className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground"
            >
              {type === 'LAINNYA' && event.otherPromo ? event.otherPromo : e.types[type]}
            </li>
          ))}
        </ul>
        <div className="grid gap-1">
          <p className="text-xs font-medium text-muted-foreground">
            {fill(e.form.stores, { n: names.length })}
          </p>
          <p className="text-sm">{names.slice(0, STORES_SHOWN).join(', ')}</p>
          {names.length > STORES_SHOWN ? (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary-text">
                {fill(e.moreStores, { n: names.length - STORES_SHOWN })}
              </summary>
              <p className="text-sm">{names.slice(STORES_SHOWN).join(', ')}</p>
            </details>
          ) : null}
        </div>
        {event.note ? (
          <div className="grid gap-1">
            <p className="text-xs font-medium text-muted-foreground">{e.form.note}</p>
            <p className="text-sm break-words whitespace-pre-line">{event.note}</p>
          </div>
        ) : null}
        {event.promoTypes.includes('DISKON') ? (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary-text">
              {discounted.length > 0
                ? fill(e.discountSummary, { n: discounted.length })
                : e.discountNone}
            </summary>
            <ul className="grid gap-1 text-sm">
              {discounted.map((d) => (
                <li key={d.productId} className="flex justify-between gap-3">
                  <span className="min-w-0">{d.productName}</span>
                  <span className="num font-semibold">{d.percent}%</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <p className="text-xs text-muted-foreground">{fill(e.by, { name: event.createdByName })}</p>
      </DialogContent>
    </Dialog>
  );
}
