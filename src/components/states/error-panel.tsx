'use client';

import { Check, Copy } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { BrandLockup } from '@/components/brand/brand-lockup';
import { ClayScene, type SceneKind } from '@/components/illustrations/clay-scene';
import { ContactAdmin } from '@/components/states/contact-admin';
import { Button } from '@/components/ui/button';
import { id as t } from '@/lib/i18n/id';

type Props = {
  scene: SceneKind;
  title: string;
  body: string;
  /** The code a person can read out when reporting the problem. Never a stack trace. */
  code?: string | null | undefined;
  primary?: { href: string; label: string };
  onRetry?: () => void;
  /** Extra content (a countdown, for example). */
  children?: ReactNode;
  /** True when the panel fills a page, false when it sits inside a screen that stays usable. */
  page?: boolean;
  /** Offers the WhatsApp link to the system administrator (for breakdowns, not for a wrong address). */
  contact?: boolean;
};

/**
 * The friendly page for 404, 403, errors, outages and maintenance: a clay picture, what happened
 * in plain Indonesian, a main button that suits the person, and a copyable code for reporting.
 */
export function ErrorPanel({
  scene,
  title,
  body,
  code,
  primary,
  onRetry,
  children,
  page = true,
  contact = false,
}: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // no clipboard (an old browser or a blocked page): the code stays selectable on screen
    }
  }

  const card = (
    <section className="clay mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-[var(--radius-card)] bg-card px-6 py-10 text-center">
      <ClayScene kind={scene} className="w-44" />
      <h1 className="text-xl font-bold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{body}</p>
      {children}
      <div className="mt-2 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        {primary ? (
          <Button asChild size="lg">
            <Link href={primary.href}>{primary.label}</Link>
          </Button>
        ) : null}
        {onRetry ? (
          <Button
            type="button"
            size="lg"
            variant={primary ? 'outline' : 'default'}
            onClick={onRetry}
          >
            {t.errorPages.retry}
          </Button>
        ) : null}
      </div>
      {contact ? <ContactAdmin className="mt-1" /> : null}
      {code ? (
        <div className="mt-3 grid w-full gap-1.5 rounded-2xl bg-muted px-4 py-3 text-left [box-shadow:var(--clay-inset)]">
          <p className="text-xs font-medium text-muted-foreground">{t.errorPages.code}</p>
          <div className="flex items-center justify-between gap-2">
            <code className="num min-w-0 break-all text-sm select-all">{code}</code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={copy}
              className="min-h-11 shrink-0"
            >
              {copied ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
              {copied ? t.errorPages.copied : t.errorPages.copy}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t.errorPages.reportHint}</p>
        </div>
      ) : null}
    </section>
  );

  return page ? (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10"
    >
      <BrandLockup size="md" align="center" />
      {card}
    </main>
  ) : (
    card
  );
}
