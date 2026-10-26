import { id } from '@/lib/i18n/id';
import { ApiError } from './api-client';

/**
 * The text to show a person for a failed call. The server already sends an Indonesian message;
 * this adds the more specific wording for password rules and for conflicts, and covers the case
 * where the network was unreachable.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) return id.states.errorBody;
  if (error.status === 0) return id.common.networkError;

  if (error.code === 'WEAK_PASSWORD') {
    const reason = String(error.details.reason ?? '') as keyof typeof id.auth.weak;
    return id.auth.weak[reason] ?? error.message;
  }
  if (error.code === 'CONFLICT') {
    const key = String(error.details.field ?? '') as keyof typeof id.dash.conflict;
    return id.dash.conflict[key] ?? error.message;
  }
  if (error.code === 'VALIDATION_FAILED') {
    const fields = error.details.fields;
    const first = Array.isArray(fields)
      ? (fields[0] as { message?: string } | undefined)
      : undefined;
    const text = first?.message
      ? id.dash.validation[first.message as keyof typeof id.dash.validation]
      : undefined;
    if (text) return text;
  }
  return error.message || id.states.errorBody;
}
