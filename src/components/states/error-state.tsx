'use client';

import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';

type Props = {
  title?: string;
  body?: string;
  onRetry?: () => void;
};

export function ErrorState({
  title = id.states.errorTitle,
  body = id.states.errorBody,
  onRetry,
}: Props) {
  return (
    <section
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-xl border bg-danger-soft px-6 py-12 text-center"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-card text-danger">
        <TriangleAlert className="size-7" aria-hidden="true" />
      </span>
      <h2 className="text-lg font-semibold text-danger">{title}</h2>
      <p className="text-sm text-foreground">{body}</p>
      {onRetry ? (
        <Button type="button" onClick={onRetry} className="mt-2">
          {id.common.retry}
        </Button>
      ) : null}
    </section>
  );
}
