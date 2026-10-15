import { randomBytes } from 'node:crypto';
import { inject } from 'vitest';
import { hashPassword } from '../../src/server/auth/passwords';
import type { Db } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import { users } from '../../src/server/db/schema';
import { ROUTES } from '../../src/server/http/registry';

export const APP_URL = 'http://app.test';
export const PASSWORD = 'Kopi-Susu-2026';

/** Points the app config at the test database. Call in beforeAll, before the first request. */
export function configureApi(): void {
  process.env.APP_URL = APP_URL;
  process.env.DATABASE_URL = inject('dbUrls').app;
  process.env.LOG_LEVEL = 'silent';
}

export type ApiResponse = {
  status: number;
  // biome-ignore lint/suspicious/noExplicitAny: tests read fields of decoded JSON of many shapes
  body: any;
  headers: Headers;
  /** The session cookie to send back ("uriage_session=..."), set by sign in. */
  cookie: string | null;
  setCookies: string[];
};

type CallOptions = {
  cookie?: string | null;
  body?: unknown;
  /** Replaces the source address the proxy would add. Sign in throttling is per address. */
  ip?: string;
  headers?: Record<string, string>;
  /** Omit Origin and the custom header, as a cross site form would. */
  csrf?: boolean;
  params?: Record<string, string>;
  query?: Record<string, string>;
};

export function findRoute(method: string, path: string) {
  const found = ROUTES.find((r) => r.spec.method === method && r.spec.path === path);
  if (!found) throw new Error(`no route ${method} ${path}`);
  return found;
}

let ipCounter = 0;
export const freshIp = () =>
  `10.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}.${Math.floor(Math.random() * 250)}`;

/** Calls a registered route exactly as Next.js would, through its real handler. */
export async function call(
  method: string,
  path: string,
  options: CallOptions = {},
): Promise<ApiResponse> {
  const { handler } = findRoute(method, path);
  let url = `${APP_URL}/api/v1${path}`;
  for (const [key, value] of Object.entries(options.params ?? {})) {
    url = url.replace(`{${key}}`, value);
  }
  if (options.query) url += `?${new URLSearchParams(options.query).toString()}`;

  const headers = new Headers({
    'x-forwarded-for': options.ip ?? freshIp(),
    'user-agent': 'vitest-agent',
  });
  if (options.csrf !== false) {
    headers.set('origin', APP_URL);
    headers.set('host', 'app.test');
    headers.set('x-requested-with', 'uriage-sales');
  }
  // caller supplied headers win, so a test can forge an Origin or Host
  for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);
  if (options.cookie) headers.set('cookie', options.cookie);
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }

  const response = await handler(
    new Request(url, { method, headers, ...(body !== undefined && { body }) }),
    {
      params: Promise.resolve(options.params ?? {}),
    },
  );
  const text = await response.text();
  const setCookies = response.headers.getSetCookie();
  const session = setCookies.find(
    (c) => c.startsWith('uriage_session=') && !c.includes('Max-Age=0'),
  );
  return {
    status: response.status,
    body: text
      ? response.headers.get('content-type')?.includes('json')
        ? JSON.parse(text)
        : text
      : null,
    headers: response.headers,
    cookie: session ? (session.split(';')[0] ?? null) : null,
    setCookies,
  };
}

export type TestUser = { id: string; username: string; password: string };

export async function makeUser(
  db: Db,
  options: {
    role?: 'sales' | 'spv';
    mustChangePassword?: boolean;
    isActive?: boolean;
    password?: string;
  } = {},
): Promise<TestUser> {
  const id = newId();
  const username = `t${randomBytes(5).toString('hex')}`;
  const password = options.password ?? PASSWORD;
  await db.insert(users).values({
    id,
    username,
    fullName: `Uji ${username}`,
    role: options.role ?? 'sales',
    passwordHash: await hashPassword(password),
    mustChangePassword: options.mustChangePassword ?? false,
    isActive: options.isActive ?? true,
  });
  return { id, username, password };
}

/** Signs in through the real login route and returns the cookie to send afterwards. */
export async function signIn(user: TestUser, ip?: string): Promise<string> {
  const response = await call('POST', '/auth/login', {
    body: { username: user.username, password: user.password },
    ...(ip && { ip }),
  });
  if (response.status !== 200 || !response.cookie) {
    throw new Error(
      `sign in failed for ${user.username}: ${response.status} ${JSON.stringify(response.body)}`,
    );
  }
  return response.cookie;
}
