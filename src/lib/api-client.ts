/**
 * Browser side wrapper for /api/v1. Sends the headers the CSRF guard requires, throws ApiError
 * with the server's Indonesian message, and returns decoded JSON. Imports no Zod, so it adds
 * almost nothing to the page weight.
 */
import { beginActivity } from './activity';
import { BACKGROUND_HEADER } from './background';
import { startCooldown } from './cooldown';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Query = Record<string, string | number | boolean | undefined>;

/** A 429 from "too many requests" (not a sign in lock): everyone's buttons rest for that long. */
function noteRateLimit(
  status: number,
  code: string | undefined,
  details?: Record<string, unknown>,
) {
  if (status !== 429 || code !== 'RATE_LIMITED') return;
  startCooldown(Number(details?.retryAfterSeconds ?? 10));
}

/** Sent on window when a request learns that the session has ended (the dialog listens). */
export const SESSION_EXPIRED_EVENT = 'tractivity:session-expired';

function announceSessionEnd(status: number, code: string | undefined): void {
  if (status === 401 && code === 'UNAUTHENTICATED' && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

export async function api<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  options: {
    body?: unknown;
    query?: Query;
    /** The page does this by itself (the sync of the offline queue): it never keeps a session alive. */
    background?: boolean;
  } = {},
): Promise<T> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const qs = params.size > 0 ? `?${params.toString()}` : '';

  let response: Response;
  const end = beginActivity();
  let text: string;
  try {
    response = await fetch(`/api/v1${path}${qs}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'x-requested-with': 'tractivity',
        ...(options.background && { [BACKGROUND_HEADER]: '1' }),
        ...(options.body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
    });
    text = await response.text();
  } catch {
    throw new ApiError(0, 'NETWORK', '', {});
  } finally {
    end();
  }

  const data: unknown = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const e = (data ?? {}) as {
      code?: string;
      message?: string;
      details?: Record<string, unknown>;
    };
    announceSessionEnd(response.status, e.code);
    noteRateLimit(response.status, e.code, e.details);
    throw new ApiError(
      response.status,
      e.code ?? 'INTERNAL_ERROR',
      e.message ?? '',
      e.details ?? {},
    );
  }
  return data as T;
}

/** Walks every page of a list endpoint. For small lists such as outlets. */
export async function apiAll<T>(path: string, query: Query = {}): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let guard = 0; guard < 100; guard++) {
    const page = await api<{ items: T[]; nextCursor: string | null }>('GET', path, {
      query: { limit: 100, ...query, cursor },
    });
    items.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return items;
}

/** Uploads a file as the raw request body (the Guardian report). The file name travels in a header. */
export async function apiUpload<T>(path: string, file: File, query: Query = {}): Promise<T> {
  const end = beginActivity();
  try {
    return await uploadFile<T>(path, file, query);
  } finally {
    end();
  }
}

async function uploadFile<T>(path: string, file: File, query: Query): Promise<T> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}?${params.toString()}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'x-requested-with': 'tractivity',
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent(file.name),
      },
      body: file,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', '', {});
  }
  const text = await response.text();
  const data: unknown = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const e = (data ?? {}) as {
      code?: string;
      message?: string;
      details?: Record<string, unknown>;
    };
    announceSessionEnd(response.status, e.code);
    noteRateLimit(response.status, e.code, e.details);
    throw new ApiError(
      response.status,
      e.code ?? 'INTERNAL_ERROR',
      e.message ?? '',
      e.details ?? {},
    );
  }
  return data as T;
}

/**
 * Sends a multipart form (answers and pictures together, the scorecard). The browser writes the
 * boundary, so no content type is set here. A network failure and every refusal come back as an
 * ApiError, like any other call.
 */
export async function apiForm<T>(path: string, form: FormData): Promise<T> {
  const end = beginActivity();
  try {
    let response: Response;
    try {
      response = await fetch(`/api/v1${path}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'x-requested-with': 'tractivity' },
        body: form,
      });
    } catch {
      throw new ApiError(0, 'NETWORK', '', {});
    }
    const text = await response.text();
    const data: unknown = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const e = (data ?? {}) as {
        code?: string;
        message?: string;
        details?: Record<string, unknown>;
      };
      announceSessionEnd(response.status, e.code);
      noteRateLimit(response.status, e.code, e.details);
      throw new ApiError(
        response.status,
        e.code ?? 'INTERNAL_ERROR',
        e.message ?? '',
        e.details ?? {},
      );
    }
    return data as T;
  } finally {
    end();
  }
}

/**
 * Downloads a file the API builds (an export) through fetch, so a refusal such as "too many
 * requests" arrives as a readable error instead of a page of JSON in a new tab. The browser then
 * saves the file under the name the server suggested.
 */
export async function apiDownload(path: string, query: Query = {}): Promise<void> {
  const end = beginActivity();
  try {
    await downloadFile(path, query);
  } finally {
    end();
  }
}

async function downloadFile(path: string, query: Query): Promise<void> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}?${params.toString()}`, {
      credentials: 'same-origin',
      headers: { 'x-requested-with': 'tractivity' },
    });
  } catch {
    throw new ApiError(0, 'NETWORK', '', {});
  }
  if (!response.ok) {
    const text = await response.text();
    const e = (text ? JSON.parse(text) : {}) as {
      code?: string;
      message?: string;
      details?: Record<string, unknown>;
    };
    announceSessionEnd(response.status, e.code);
    noteRateLimit(response.status, e.code, e.details);
    throw new ApiError(
      response.status,
      e.code ?? 'INTERNAL_ERROR',
      e.message ?? '',
      e.details ?? {},
    );
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1];
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name ?? 'unduhan';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
