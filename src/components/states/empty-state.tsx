import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { ClayScene, type SceneKind } from '@/components/illustrations/clay-scene';

type Props = {
  /** Kept for the callers that still pass one; the clay picture replaces it. */
  icon?: LucideIcon;
  title: string;
  body: string;
  /** Which picture: an open box unless the list is a search result or the thing is locked. */
  scene?: SceneKind;
  /** The next step the user can take. Every empty state should offer one when one exists. */
  action?: ReactNode;
};

export function EmptyState({ title, body, scene = 'empty', action }: Props) {
  return (
    <section className="clay-flat mx-auto flex max-w-md flex-col items-center gap-3 rounded-[var(--radius-card)] bg-card px-6 py-10 text-center">
      <ClayScene kind={scene} className="w-40" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{body}</p>
      {action ? <div className="pt-2">{action}</div> : null}
    </section>
  );
}
