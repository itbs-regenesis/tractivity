'use client';

import { EllipsisVertical } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { cn } from '@/lib/utils';

export type RowAction = {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  /** A change that is hard to take back (switching an account off) is drawn in the danger colour. */
  tone?: 'danger';
  icon?: ReactNode;
};

/**
 * The actions of one table row (D112): the main one as a button you can see, the others behind a
 * "more" button. A row with four buttons made the table wider than the screen and cut the last one
 * off; this keeps the column the same width in every row and every language.
 */
export function RowActions({
  primary,
  more,
  moreLabel,
  className,
}: {
  primary?: RowAction;
  more: readonly RowAction[];
  /** The accessible name of the "more" button, which names the row: "Aksi lain untuk Ani". */
  moreLabel: string;
  className?: string;
}) {
  const danger = more.filter((action) => action.tone === 'danger');
  const normal = more.filter((action) => action.tone !== 'danger');
  return (
    <span className={cn('flex items-center justify-end gap-1', className)}>
      {primary ? (
        <Button
          size="sm"
          variant="outline"
          disabled={primary.disabled ?? false}
          onClick={primary.onSelect}
        >
          {primary.icon}
          {primary.label}
        </Button>
      ) : null}
      {more.length > 0 ? (
        <Menu>
          <MenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={moreLabel}>
              <EllipsisVertical className="size-5" aria-hidden="true" />
            </Button>
          </MenuTrigger>
          <MenuContent>
            {normal.map((action) => (
              <MenuItem
                key={action.label}
                disabled={action.disabled ?? false}
                onSelect={action.onSelect}
              >
                {action.icon}
                {action.label}
              </MenuItem>
            ))}
            {danger.length > 0 && normal.length > 0 ? <MenuSeparator /> : null}
            {danger.map((action) => (
              <MenuItem
                key={action.label}
                disabled={action.disabled ?? false}
                onSelect={action.onSelect}
                className="text-danger data-[highlighted]:bg-danger-soft data-[highlighted]:text-danger"
              >
                {action.icon}
                {action.label}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      ) : null}
    </span>
  );
}
