'use client';

import { ErrorState } from '@/components/states/error-state';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
      <ErrorState onRetry={reset} />
    </main>
  );
}
