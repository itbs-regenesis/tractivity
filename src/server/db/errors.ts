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
