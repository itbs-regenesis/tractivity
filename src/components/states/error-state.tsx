'use client';

import { ClayScene } from '@/components/illustrations/clay-scene';
import { ContactAdmin } from '@/components/states/contact-admin';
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
      className="clay-flat mx-auto flex max-w-md flex-col items-center gap-3 rounded-[var(--radius-card)] bg-card px-6 py-10 text-center"
    >
      <ClayScene kind="error" className="w-36" />
      <h2 className="text-lg font-semibold text-danger">{title}</h2>
      <p className="text-sm text-foreground">{body}</p>
      {onRetry ? (
        <Button type="button" onClick={onRetry} className="mt-2">
          {id.common.retry}
        </Button>
      ) : null}
      <ContactAdmin variant="line" className="mt-1" />
    </section>
  );
}
