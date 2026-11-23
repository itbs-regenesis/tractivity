import type { z } from 'zod';
import type { UserRole } from '@/domain/enums';
import { AppError, type ErrorCode, isAppError } from '@/domain/errors';
import { BACKGROUND_HEADER } from '@/lib/background';
import { errorMessage } from '@/lib/i18n/errors';
import type { RequestContext } from '../audit/audit';
import { readSessionToken, resolveSession, type SessionUser } from '../auth/sessions';
import { getConfig } from '../config';
import { type Db, getDb } from '../db/client';
import { isDatabaseDown } from '../db/errors';
import { getLogger } from '../logger';
import { clientIp } from '../security/client-ip';
import { resolveRequestId } from '../security/csp';
import { requestStarted } from '../shutdown';
import { containsNul, readBounded, safeFileName, unknownKeys } from './body';
import { csrfOk, isStateChanging } from './csrf';
import { limiters, type NamedLimit } from './limits';

/**
 * Who may call an endpoint: anyone ('public'), any signed in user ('any'), or a list of roles.
 * The list is checked here, once, before any handler runs.
 */
export type Access = 'public' | 'any' | readonly UserRole[];
export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Everything the registry, the OpenAPI document and the authorization tests need to know. */
export type RouteSpec = {
  method: Method;
  /** OpenAPI style path below /api/v1, e.g. /products/{id} */
  path: string;
  access: Access;
  /** Allowed while the account still has to change its password. */
  allowSetup?: boolean;
  /** The body is a file, read raw up to this many bytes. Replaces `body`. */
  raw?: { maxBytes: number };
  tag: string;
  summary: string;
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
  response: z.ZodType;
  /** Success status, default 200. */
  successStatus?: number;
  /** An extra per user allowance for calls that cost a lot (see limits.ts). */
  limit?: NamedLimit;
};

export type ApiResult<T> = {
  data: T;
  status?: number;
  cookies?: string[];
  /** A ready made response (a file download). `data` is ignored when this is set. */
  response?: Response;
};

type Ctx<A extends Access, B, Q, P> = {
  request: Request;
  db: Db;
  now: Date;
  /** Signed in user. Always set unless access is 'public' (then null when anonymous). */
  user: A extends 'public' ? SessionUser | null : SessionUser;
  sessionId: A extends 'public' ? string | null : string;
  body: B;
  /** The raw upload when the route declares `raw`, else null. */
  file: { bytes: Uint8Array; name: string } | null;
  query: Q;
  params: P;
  context: RequestContext;
  /** True when the app is served over HTTPS (cookies get the Secure flag). */
  secure: boolean;
};

export const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  INVALID_CREDENTIALS: 401,
  PASSKEY_INVALID: 401,
  PASSKEY_UNAVAILABLE: 409,
  ACCOUNT_LOCKED: 429,
  PASSWORD_CHANGE_REQUIRED: 403,
  WEAK_PASSWORD: 400,
  VALIDATION_FAILED: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  CSRF_REJECTED: 403,
  NO_REGION: 409,
  OUTLET_NOT_ALLOWED: 403,
  OUTLET_TAKEN: 409,
  SHIFT_EXISTS: 409,
  SHIFT_NOT_OPEN: 409,
  SHIFT_CLOSED: 409,
  COUNT_INCOMPLETE: 400,
  OCCURRED_AT_INVALID: 400,
  PRODUCT_INACTIVE: 409,
  VOID_NOT_ALLOWED: 403,
  ALREADY_VOIDED: 409,
  ROLE_NOT_ALLOWED: 403,
  FILE_TOO_LARGE: 413,
  FILE_TYPE_UNSUPPORTED: 415,
  FILE_UNREADABLE: 422,
  GUARDIAN_NO_ROWS: 422,
  IMPORT_STATE: 409,
  NOTIFICATIONS_OFF: 409,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

const MAX_BODY_BYTES = 1_500_000;

function fieldsOf(error: z.ZodError): AppError {
  return new AppError('VALIDATION_FAILED', {
    fields: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  });
}

export function errorResponse(error: unknown, requestId: string): Response {
  // a database that cannot be reached is not a bug: say so plainly and ask to try again soon
  const app = isAppError(error)
    ? error
    : isDatabaseDown(error)
      ? new AppError('SERVICE_UNAVAILABLE', { retryAfterSeconds: 5 })
      : null;
  const code: ErrorCode = app ? app.code : 'INTERNAL_ERROR';
  const details = app ? { ...app.details } : {};
  const headers = new Headers({
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-request-id': requestId,
  });

  const retry = details.retryAfterSeconds;
  if (typeof retry === 'number') {
    headers.set('retry-after', String(retry));
    details.retryAfterMinutes = Math.ceil(retry / 60);
  }
  if (app?.code === 'SERVICE_UNAVAILABLE') {
    getLogger().warn({ requestId }, 'database unreachable');
  } else if (!app) {
    getLogger().error(
      { requestId, err: error instanceof Error ? error.message : String(error) },
      'unhandled error',
    );
  }
  return new Response(
    JSON.stringify({ code, message: errorMessage(code, details), details, requestId }),
    { status: STATUS[code], headers },
  );
}

type RouteParams = { params?: Promise<Record<string, string>> };

/**
 * Builds a Next.js route handler. This is the single place that, in order: assigns a request id,
 * checks the CSRF rules for state changing methods, resolves the session, enforces who may call
 * the endpoint (and the forced password change), applies rate limits, validates input with Zod,
 * runs the handler, maps errors to the standard body {code, message, details, requestId}, and
 * (outside production) checks the response against its declared schema. Handlers contain no
 * authorization logic of their own.
 */
type Out<T> = T extends z.ZodType ? z.output<T> : undefined;

/** Turns a refused allowance into the 429 answer with its Retry-After. */
function tooMany(verdict: { ok: boolean; retryAfterSeconds: number }): void {
  if (!verdict.ok)
    throw new AppError('RATE_LIMITED', { retryAfterSeconds: verdict.retryAfterSeconds });
}

export function route<
  A extends Access,
  B extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  P extends z.ZodType | undefined = undefined,
>(
  spec: Omit<RouteSpec, 'access' | 'body' | 'query' | 'params'> & {
    access: A;
    body?: B;
    query?: Q;
    params?: P;
  },
  handler: (ctx: Ctx<A, Out<B>, Out<Q>, Out<P>>) => Promise<ApiResult<unknown>>,
) {
  const run = async (request: Request, routeParams?: RouteParams): Promise<Response> => {
    const requestId = resolveRequestId(request.headers.get('x-request-id'));
    const started = Date.now();
    const finished = requestStarted(); // a stop waits for the requests that are being served
    try {
      const config = getConfig();
      const now = new Date();
      const ip = clientIp(request.headers, config.TRUSTED_PROXY);

      if (!csrfOk(request, config.APP_URL)) throw new AppError('CSRF_REJECTED');
      if (ip) tooMany(limiters.address.hit(`ip:${ip}`, now.getTime()));

      const db = getDb();
      let user: SessionUser | null = null;
      let sessionId: string | null = null;
      if (spec.access !== 'public') {
        const token = readSessionToken(request.headers.get('cookie'));
        // Only what the person did keeps a session alive (R3.4): a read is never activity (polls
        // are reads), and a request the page made by itself says so in a header (the sync of the
        // offline queue). The activity ping and every action of the person are writes.
        const background = request.headers.get(BACKGROUND_HEADER) === '1';
        const resolved = token
          ? await resolveSession(db, token, now, {
              touch: spec.method !== 'GET' && !background,
            })
          : null;
        if (!resolved) {
          tooMany(limiters.noSession.hit(`ip:${ip ?? 'unknown'}`, now.getTime()));
          throw new AppError('UNAUTHENTICATED');
        }
        user = resolved.user;
        sessionId = resolved.sessionId;

        if (user.mustChangePassword && !spec.allowSetup) {
          throw new AppError('PASSWORD_CHANGE_REQUIRED');
        }
        if (Array.isArray(spec.access) && !spec.access.includes(user.role)) {
          throw new AppError('FORBIDDEN');
        }
      }

      if (isStateChanging(spec.method)) {
        const limiter = user ? limiters.write : limiters.anonymousWrite;
        tooMany(limiter.hit(user ? user.id : `ip:${ip ?? 'unknown'}`, now.getTime()));
      }
      if (spec.limit && user) tooMany(limiters[spec.limit].hit(user.id, now.getTime()));

      const url = new URL(request.url);
      let body: unknown;
      let file: { bytes: Uint8Array; name: string } | null = null;
      if (spec.raw) {
        const bytes = await readBounded(request, spec.raw.maxBytes);
        if (!bytes) {
          throw new AppError('FILE_TOO_LARGE', {
            maxMb: Math.floor(spec.raw.maxBytes / 1_000_000),
          });
        }
        let name = 'unggahan';
        try {
          name = decodeURIComponent(request.headers.get('x-file-name') ?? name);
        } catch {
          // keep the default name for a malformed header
        }
        file = { bytes, name: safeFileName(name) };
      } else if (spec.body) {
        const raw = await readBounded(request, MAX_BODY_BYTES);
        if (!raw) {
          throw new AppError('VALIDATION_FAILED', {
            fields: [{ path: 'body', message: 'too_large' }],
          });
        }
        const text = new TextDecoder().decode(raw);
        let json: unknown;
        try {
          json = text ? JSON.parse(text) : {};
        } catch {
          throw new AppError('VALIDATION_FAILED', {
            fields: [{ path: 'body', message: 'invalid_json' }],
          });
        }
        if (containsNul(json)) {
          throw new AppError('VALIDATION_FAILED', {
            fields: [{ path: 'body', message: 'invalid_characters' }],
          });
        }
        const parsed = spec.body.safeParse(json);
        if (!parsed.success) throw fieldsOf(parsed.error);
        // a field the form does not have is refused, not silently dropped
        const extra = unknownKeys(json, parsed.data);
        if (extra.length > 0) {
          throw new AppError('VALIDATION_FAILED', {
            fields: extra.map((path) => ({ path, message: 'unknown_field' })),
          });
        }
        body = parsed.data;
      }
      let query: unknown;
      if (spec.query) {
        const sent = Object.fromEntries(url.searchParams);
        if (containsNul(sent)) {
          throw new AppError('VALIDATION_FAILED', {
            fields: [{ path: 'query', message: 'invalid_characters' }],
          });
        }
        const parsed = spec.query.safeParse(sent);
        if (!parsed.success) throw fieldsOf(parsed.error);
        query = parsed.data;
      }
      let params: unknown;
      if (spec.params) {
        const parsed = spec.params.safeParse((await routeParams?.params) ?? {});
        if (!parsed.success) throw new AppError('NOT_FOUND');
        params = parsed.data;
      }

      const context: RequestContext = { requestId, ip, actorUserId: user?.id ?? null };
      const result = await handler({
        request,
        db,
        now,
        user,
        sessionId,
        body,
        file,
        query,
        params,
        context,
        secure: config.APP_URL.startsWith('https://'),
      } as Ctx<A, Out<B>, Out<Q>, Out<P>>);

      if (result.response) {
        const download = new Response(result.response.body, result.response);
        download.headers.set('cache-control', 'no-store');
        download.headers.set('x-request-id', requestId);
        getLogger().info(
          {
            requestId,
            method: spec.method,
            path: url.pathname,
            status: download.status,
            ms: Date.now() - started,
          },
          'request',
        );
        return download;
      }

      const status = result.status ?? spec.successStatus ?? 200;
      const payload = JSON.stringify(result.data);
      if (process.env.NODE_ENV !== 'production') {
        const checked = spec.response.safeParse(JSON.parse(payload));
        if (!checked.success) {
          throw new Error(
            `response does not match its schema: ${JSON.stringify(checked.error.issues)}`,
          );
        }
      }

      const headers = new Headers({
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'x-request-id': requestId,
      });
      for (const cookie of result.cookies ?? []) headers.append('set-cookie', cookie);
      getLogger().info(
        { requestId, method: spec.method, path: url.pathname, status, ms: Date.now() - started },
        'request',
      );
      return new Response(status === 204 ? null : payload, { status, headers });
    } catch (error) {
      return errorResponse(error, requestId);
    } finally {
      finished();
    }
  };
  return Object.assign(run, { spec });
}
