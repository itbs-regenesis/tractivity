/**
 * Browser side wrapper for /api/v1. Sends the headers the CSRF guard requires, throws ApiError
 * with the server's Indonesian message, and returns decoded JSON. Imports no Zod, so it adds
 * almost nothing to the page weight.
 */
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

/** Sent on window when a request learns that the session has ended (the dialog listens). */
export const SESSION_EXPIRED_EVENT = 'uriage:session-expired';

function announceSessionEnd(status: number, code: string | undefined): void {
  if (status === 401 && code === 'UNAUTHENTICATED' && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

export async function api<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  options: { body?: unknown; query?: Query } = {},
): Promise<T> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const qs = params.size > 0 ? `?${params.toString()}` : '';

  let response: Response;
  try {
    response = await fetch(`/api/v1${path}${qs}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'x-requested-with': 'uriage-ba',
        ...(options.body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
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
        'x-requested-with': 'uriage-ba',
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
    throw new ApiError(
      response.status,
      e.code ?? 'INTERNAL_ERROR',
      e.message ?? '',
      e.details ?? {},
    );
  }
  return data as T;
}
