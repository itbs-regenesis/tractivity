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
  /** The new password breaks the policy. details: { reason } */
  'WEAK_PASSWORD',
  /** Request body, query or path failed validation. details: { fields } */
  'VALIDATION_FAILED',
  'NOT_FOUND',
  /** The change conflicts with existing data (duplicate, overlapping price range, ...). */
  'CONFLICT',
  /** Too many requests. details: { retryAfterSeconds } */
  'RATE_LIMITED',
  /** The origin check or required header of a state changing request failed. */
  'CSRF_REJECTED',
  /** The outlet is inactive or not the user's active outlet. */
  'OUTLET_NOT_ACTIVE',
  /** The client's totals differ from the server's. details: { pricing } holds the new pricing. */
  'PRICE_CHANGED',
  /** The outlet has not had its opening stock counted yet. */
  'OUTLET_NOT_INITIALIZED',
  /** Opening stock for the outlet (or SKU) was already recorded. */
  'ALREADY_INITIALIZED',
  /** A product in the cart is inactive or unknown. details: { productIds } */
  'PRODUCT_INACTIVE',
  /** The sale time is outside the allowed window. */
  'OCCURRED_AT_INVALID',
  /** A BA tried to void after the window or on another day. */
  'VOID_NOT_ALLOWED',
  /** The sale is already voided. */
  'ALREADY_VOIDED',
  /** The request is not in a state that allows this action. details: { status } */
  'REQUEST_STATE',
  /** A return asks for more units than were sold and not yet returned. details: { available } */
  'RETURN_EXCEEDS_SOLD',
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
