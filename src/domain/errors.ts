/**
 * Typed error model. Codes are stable machine identifiers shared by services, the API and the
 * client; Indonesian messages are looked up from the dictionary (src/lib/i18n/errors.ts).
 * New codes are added in the phase that first throws them.
 */
export const ERROR_CODES = [
  /** A movement would take stock below zero. details: { available, requested } */
  'STOCK_INSUFFICIENT',
  /** A movement breaks a ledger rule (zero delta, wrong sign for its type, missing reason). */
  'INVALID_MOVEMENT',
  /** An amount or percentage is not a valid integer rupiah or basis point value. */
  'INVALID_AMOUNT',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ErrorDetails = Record<string, string | number | boolean | null>;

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
