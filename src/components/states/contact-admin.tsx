import { MessageCircle } from 'lucide-react';
import { ADMIN_CONTACT } from '@/lib/brand';
import { id as t } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';

/**
 * The way to reach the system administrator when something is broken (D132): a WhatsApp link that
 * opens in a new tab. "button" is a full width control for the error pages; "line" is a quiet
 * sentence with the link, for the small error box inside a screen that still works.
 */
export function ContactAdmin({
  variant = 'button',
  className,
}: {
  variant?: 'button' | 'line';
  className?: string;
}) {
  if (variant === 'line') {
    return (
      <p className={cn('text-xs text-muted-foreground', className)}>
        {t.errorPages.contactAdminHint}{' '}
        <a
          href={ADMIN_CONTACT.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-primary-text underline underline-offset-2"
        >
          {t.errorPages.contactAdmin}
          <span className="sr-only"> ({t.errorPages.contactAdminOpens})</span>
        </a>
      </p>
    );
  }
  return (
    <div className={cn('grid w-full gap-1.5', className)}>
      <a
        href={ADMIN_CONTACT.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-input bg-card px-5 text-sm font-bold text-foreground transition-[transform,background-color] duration-150 ease-out hover:bg-accent active:scale-[0.97] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        {t.errorPages.contactAdmin}
        <span className="sr-only"> ({t.errorPages.contactAdminOpens})</span>
      </a>
      <p className="text-xs text-muted-foreground">
        {t.errorPages.contactAdminHint} <span className="num">{ADMIN_CONTACT.display}</span>
      </p>
    </div>
  );
}
