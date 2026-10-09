import type { ErrorCode, ErrorDetails } from '@/domain/errors';
import { id } from './id';

/** Indonesian message for an error code, with {placeholders} filled from the error details. */
export function errorMessage(code: ErrorCode, details: ErrorDetails = {}): string {
  return id.errors[code].replace(/\{(\w+)\}/g, (placeholder, key: string) => {
    const value = details[key];
    return value === undefined || value === null ? placeholder : String(value);
  });
}
