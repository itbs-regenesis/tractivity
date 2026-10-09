import { AppError } from '@/domain/errors';

/**
 * Opaque keyset pagination cursor: the sort values of the last row returned, plus its id as a
 * tiebreaker. Clients treat it as a string and send it back unchanged.
 */
export function encodeCursor(values: ReadonlyArray<string | number>): string {
  return Buffer.from(JSON.stringify(values)).toString('base64url');
}

export function decodeCursor(cursor: string, arity: number): Array<string | number> {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === arity &&
      parsed.every((v) => typeof v === 'string' || typeof v === 'number')
    ) {
      return parsed as Array<string | number>;
    }
  } catch {
    // fall through to the error below
  }
  throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'cursor', message: 'invalid' }] });
}

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;
