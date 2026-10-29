import { RateLimiter } from './rate-limit';

/**
 * Every rate limit of the API in one place. The counters live in this process's memory: correct for
 * the single app instance this system runs as. With more than one replica each would count on its
 * own and the allowance would multiply, so they would have to move to the database (docs/SCALING.md).
 * Sign in has its own durable lock in the database (auth/login.ts).
 *
 * Numbers are for a team of about 13 people: far above what anyone does by hand or what a dashboard
 * polls, far below what a script does.
 */
const MINUTE = 60_000;

/**
 * Only for attacking a throwaway test server with a scanner (docs/TESTING.md): without it the
 * limits answer 429 to most of the attack and hide what is behind them. Never set on a real
 * server; unset means 1. Clamped to 1..1000.
 */
const factor = Math.min(1000, Math.max(1, Number(process.env.RATE_LIMIT_FACTOR) || 1));
const allow = (count: number) => new RateLimiter(count * factor, MINUTE);

export const limiters = {
  /** Every call from one address, signed in or not. Skipped when the address is unknown. */
  address: allow(900),
  /** Calls from one address that carry no valid session (guessing, probing, a stale tab). */
  noSession: allow(60),
  /** Changes made by one signed in user. */
  write: allow(120),
  /** Changes without a session from one address: signing in. */
  anonymousWrite: allow(30),
  /** Downloads of a ranking or the sales log by one user. */
  export: allow(8),
  /** Dashboard queries that read a lot of rows, by one user. */
  heavy: allow(120),
  /** Guardian report uploads by one user. */
  upload: allow(6),
} as const;

export type NamedLimit = 'export' | 'heavy' | 'upload';
