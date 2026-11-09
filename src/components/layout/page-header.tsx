import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The title block at the top of every page (D113): the title, one line of help, an optional note
 * and the page's main actions on the right (they wrap under the text on a phone). Every screen
 * uses it, so titles have one size, one weight and one place, on a phone and on a laptop.
 */
export function PageHeader({
  title,
  description,
  note,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** A second, quieter line: for example "you can only view this page". */
  note?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'flex flex-wrap items-start justify-between gap-x-4 gap-y-3 print:mb-4',
        className,
      )}
    >
      <div className="grid min-w-0 flex-1 basis-56 gap-1">
        <h1 className="text-2xl leading-tight tracking-tight">{title}</h1>
        {description ? (
          <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        ) : null}
        {note ? <p className="max-w-2xl text-sm text-muted-foreground">{note}</p> : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2" data-no-print>
          {actions}
        </div>
      ) : null}
    </header>
  );
}
