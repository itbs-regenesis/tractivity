'use client';

import { ErrorPanel } from '@/components/states/error-panel';
import { id as t } from '@/lib/i18n/id';
import '@/styles/globals.css';

/** When even the root layout fails. It brings its own html and body. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id" data-theme="light">
      <head>
        <meta name="color-scheme" content="only light" />
        <meta name="darkreader-lock" />
      </head>
      <body>
        <ErrorPanel
          scene="error"
          title={t.errorPages.errorTitle}
          body={t.errorPages.errorBody}
          primary={{ href: '/', label: t.errorPages.home }}
          onRetry={reset}
          code={error.digest}
          contact
        />
      </body>
    </html>
  );
}
