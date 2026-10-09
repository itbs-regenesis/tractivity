/**
 * Fixed window rate limiter, in memory. Correct for the single app instance this system runs as
 * (ASSUMPTIONS A44); sign in has its own durable throttle in the database (login.ts).
 */
export class RateLimiter {
  private readonly hits = new Map<string, { windowStart: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Counts one request. `ok` is false once the key has used its allowance in this window. */
  hit(key: string, now: number): { ok: boolean; retryAfterSeconds: number } {
    if (this.hits.size > 10_000) this.prune(now);
    const entry = this.hits.get(key);
    if (!entry || now - entry.windowStart >= this.windowMs) {
      this.hits.set(key, { windowStart: now, count: 1 });
      return { ok: true, retryAfterSeconds: 0 };
    }
    entry.count += 1;
    if (entry.count <= this.limit) return { ok: true, retryAfterSeconds: 0 };
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.windowStart + this.windowMs - now) / 1000)),
    };
  }

  private prune(now: number): void {
    for (const [key, entry] of this.hits) {
      if (now - entry.windowStart >= this.windowMs) this.hits.delete(key);
    }
  }
}
