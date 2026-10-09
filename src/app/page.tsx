import { ShoppingBag, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';

// Phase 0 only: the real entry point is the login page, added with authentication in Phase 2.
export default function EntryPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 py-12">
      <div className="grid gap-2">
        <p className="text-2xl font-bold tracking-tight text-primary">{id.app.name}</p>
        <h1 className="text-xl font-semibold">{id.shell.entry.title}</h1>
        <p className="text-sm text-muted-foreground">{id.shell.entry.body}</p>
      </div>
      <div className="grid gap-3">
        <Button asChild size="lg">
          <Link href="/ba">
            <ShoppingBag aria-hidden="true" />
            {id.shell.entry.ba}
          </Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/spv">
            <UsersRound aria-hidden="true" />
            {id.shell.entry.spv}
          </Link>
        </Button>
      </div>
    </main>
  );
}
