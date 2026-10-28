import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

/** A page that fails on purpose, so the error screens can be tested. It only exists when E2E_ROUTES=on. */
export default function DeliberateFailure(): never {
  if (process.env.E2E_ROUTES !== 'on') notFound();
  throw new Error('deliberate failure for the error page tests');
}
