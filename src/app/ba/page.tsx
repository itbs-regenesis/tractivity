import { Bell, ClipboardList, House, Store } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/states/empty-state';
import { id } from '@/lib/i18n/id';
import { requireActiveOutlet, requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.shell.ba.homeTitle };

export default async function BaHomePage() {
  const user = await requireUser('sales');
  const { outlet } = await requireActiveOutlet(user);
  const firstName = user.fullName.split(' ')[0] ?? user.fullName;

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-bold tracking-tight">
        {id.shell.ba.greeting.replace('{name}', firstName)}
      </h1>
      <section className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <Store className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{id.outlet.selected}</p>
          <p className="truncate font-semibold">{outlet.name}</p>
          <p className="truncate text-sm text-muted-foreground">
            {outlet.city} · {outlet.code}
          </p>
        </div>
      </section>
      <nav aria-label={id.requests.title} className="grid grid-cols-2 gap-2">
        <Link
          href="/ba/permintaan"
          className="flex min-h-14 items-center gap-2 rounded-xl border bg-card px-4 font-medium hover:bg-accent"
        >
          <ClipboardList className="size-5 text-primary" aria-hidden="true" />
          {id.requests.mine}
        </Link>
        <Link
          href="/ba/notifikasi"
          className="flex min-h-14 items-center gap-2 rounded-xl border bg-card px-4 font-medium hover:bg-accent"
        >
          <Bell className="size-5 text-primary" aria-hidden="true" />
          {id.inbox.title}
        </Link>
      </nav>
      <EmptyState icon={House} title={id.shell.ba.emptyTitle} body={id.shell.ba.emptyBody} />
    </div>
  );
}
