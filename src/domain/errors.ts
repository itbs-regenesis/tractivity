/**
 * Typed error model. Codes are stable machine identifiers shared by services, the API and the
 * client; Indonesian messages are looked up from the dictionary (src/lib/i18n/errors.ts).
 */
export const ERROR_CODES = [
  /** No valid session. */
  'UNAUTHENTICATED',
  /** Signed in, but the role (or ownership) does not allow this. */
  'FORBIDDEN',
  /** Wrong username or password. The text is deliberately the same for both. */
  'INVALID_CREDENTIALS',
  /** Too many failed sign ins. details: { retryAfterSeconds } */
  'ACCOUNT_LOCKED',
  /** The account must set a new password before doing anything else. */
  'PASSWORD_CHANGE_REQUIRED',
  /** The fingerprint or face check failed or the credential is not known. The text is the same for every cause. */
  'PASSKEY_INVALID',
  /** The server cannot use passkeys: the address of the app does not match the one it is configured for. */
  'PASSKEY_UNAVAILABLE',
  /** The new password breaks the policy. details: { reason } */
  'WEAK_PASSWORD',
  /** Request body, query or path failed validation. details: { fields } */
  'VALIDATION_FAILED',
  'NOT_FOUND',
  /** The change conflicts with existing data (duplicate, overlap, ...). details: { field? } */
  'CONFLICT',
  /** Too many requests. details: { retryAfterSeconds } */
  'RATE_LIMITED',
  /** The origin check or required header of a state changing request failed. */
  'CSRF_REJECTED',
  /** The DA has no region yet, so there are no outlets to choose from. */
  'NO_REGION',
  /** The outlet is not in the DA's region, or is inactive. */
  'OUTLET_NOT_ALLOWED',
  /** Another DA already works at this outlet on this day. */
  'OUTLET_TAKEN',
  /** The DA already opened a work day for this date (at another outlet). */
  'SHIFT_EXISTS',
  /** Sales need an open work day with opening stock. */
  'SHIFT_NOT_OPEN',
  /** The work day is closed; only a Manager may change it. */
  'SHIFT_CLOSED',
  /** The stock count misses some active products. details: { missing } */
  'COUNT_INCOMPLETE',
  /** The event time is outside the allowed window. */
  'OCCURRED_AT_INVALID',
  /** A product in the basket is inactive or unknown. details: { productIds } */
  'PRODUCT_INACTIVE',
  /** A DA tried to void after the allowed day, or a sale that is not theirs. */
  'VOID_NOT_ALLOWED',
  /** The sale is already voided. */
  'ALREADY_VOIDED',
  /** SPV tried to touch a Manager or SPV account, or to grant a higher role. */
  'ROLE_NOT_ALLOWED',
  /** Upload is larger than the limit. details: { maxMb } */
  'FILE_TOO_LARGE',
  /** Upload is not a CSV or XLSX file. */
  'FILE_TYPE_UNSUPPORTED',
  /** The file could not be read or has no usable rows. details: { reason } */
  'FILE_UNREADABLE',
  /** The columns are mapped but no line of the file counts for the chosen month. details say what was looked for. */
  'GUARDIAN_NO_ROWS',
  /** The import is not in a state that allows this step. details: { status } */
  'IMPORT_STATE',
  /** Push notifications are not set up on this server (no VAPID keys). */
  'NOTIFICATIONS_OFF',
  /** The database cannot be reached right now. The device keeps what it holds and tries again. */
  'SERVICE_UNAVAILABLE',
  /** Something unexpected failed on the server. Details stay in the log, never in the response. */
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type ErrorDetails = Record<string, Json>;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetails;

  constructor(code: ErrorCode, details: ErrorDetails = {}) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}

export function isAppError(error: unknown, code?: ErrorCode): error is AppError {
  return error instanceof AppError && (code === undefined || error.code === code);
}
