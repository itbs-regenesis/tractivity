import { ChevronDown } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { idHelp } from '@/lib/i18n/id-help';

/**
 * Questions and answers that open in place (D117). Each one is a native <details>: it works
 * without script, a keyboard opens it with Enter or Space, a screen reader hears whether it is
 * open, and the open state is remembered by the browser for the visit. The chevron turns with it.
 * Server rendered: nothing here needs the client.
 */
export function HelpView({ audience }: { audience: 'ba' | 'staff' }) {
  const items = audience === 'ba' ? idHelp.ba : idHelp.staff;
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader
        title={idHelp.title}
        description={audience === 'ba' ? idHelp.hintBa : idHelp.hintStaff}
      />
      <div className="grid gap-3">
        {items.map((item) => (
          <details
            key={item.q}
            className="group rounded-[var(--radius-card)] bg-card clay-flat open:clay"
          >
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-card)] px-5 py-3 text-base font-bold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">{item.q}</span>
              <ChevronDown
                className="size-5 shrink-0 text-primary-text transition-transform duration-200 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <p className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
          </details>
        ))}
      </div>
      <p className="text-center text-sm text-muted-foreground">
        {audience === 'ba' ? idHelp.contact : idHelp.contactStaff}
      </p>
    </div>
  );
}
