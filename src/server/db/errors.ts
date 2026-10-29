/** Reads PostgreSQL error fields. Drizzle wraps the driver error in `cause`. */
function source(error: unknown): { code?: string; constraint_name?: string } {
  const e = error as { code?: string; constraint_name?: string; cause?: unknown };
  return (e.cause as typeof e | undefined) ?? e;
}

export function pgCode(error: unknown): string | undefined {
  return source(error).code;
}

export function pgConstraint(error: unknown): string | undefined {
  return source(error).constraint_name;
}

export const PG_UNIQUE_VIOLATION = '23505';
export const PG_EXCLUSION_VIOLATION = '23P01';
export const PG_FOREIGN_KEY_VIOLATION = '23503';

/** Connection level failures: the database is down or unreachable, which is not a bug in a page. */
export function isDatabaseDown(error: unknown): boolean {
  const cause = error as { code?: string; cause?: { code?: string }; message?: string };
  const code = cause?.code ?? cause?.cause?.code ?? '';
  return (
    /^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|CONNECTION_|CONNECT_TIMEOUT|57P0|08)/.test(
      code,
    ) || /connect|terminating connection|the database system is/i.test(cause?.message ?? '')
  );
}
