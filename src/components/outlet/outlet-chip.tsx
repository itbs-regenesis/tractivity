'use client';

import { ChevronDown, Store } from 'lucide-react';
import { useState } from 'react';
import { OutletPicker } from '@/components/outlet/outlet-picker';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { id as t } from '@/lib/i18n/id';

/** Header chip "Outlet: X". It opens the same picker as a bottom sheet (section 8.3). */
export function OutletChip({ current }: { current: { id: string; name: string } | null }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="flex min-h-12 max-w-[55vw] items-center gap-2 rounded-full border bg-card px-3 text-sm font-medium">
        <Store className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="truncate">
          {current ? `${t.outlet.chipPrefix}: ${current.name}` : t.outlet.chipNone}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[88dvh]">
        <SheetHeader>
          <SheetTitle>{t.outlet.chooseTitle}</SheetTitle>
          <SheetDescription>{t.outlet.chooseHint}</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          <OutletPicker currentId={current?.id ?? null} onChosen={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
