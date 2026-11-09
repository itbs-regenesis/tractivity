import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A card with a real heading inside it (D113). It replaces a fieldset whose legend sat on the
 * card's edge: the title is the first line of the card, aligned with the content, and the card is
 * named by it for a screen reader.
 */
export function Section({
  id,
  title,
  description,
  actions,
  children,
  className,
}: {
  /** Needed only when something else points at the heading (aria-labelledby). */
  id: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn('grid gap-4 rounded-[var(--radius-card)] bg-card p-5 clay-flat', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="grid min-w-0 gap-0.5">
          <h2 id={id} className="text-base leading-snug">
            {title}
          </h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * One setting: the label and its help on the left, the control on the right (under it on a
 * phone). Rows of one section are separated by a hairline so a long group stays easy to scan.
 */
export function FieldRow({
  label,
  hint,
  children,
  htmlFor,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid gap-2 border-t pt-4 first:border-t-0 first:pt-0 sm:grid-cols-[1fr_12rem] sm:items-center sm:gap-6',
        className,
      )}
    >
      <div className="grid gap-0.5">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-sm font-bold">
            {label}
          </label>
        ) : (
          <span className="text-sm font-bold">{label}</span>
        )}
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}
