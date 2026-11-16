import { randomBytes } from 'node:crypto';
import { inject } from 'vitest';
import { generateVAPIDKeys } from 'web-push';
import { isStaffRole, type UserRole } from '../../src/domain/enums';
import { hashPassword } from '../../src/server/auth/passwords';
import { sealWith } from '../../src/server/auth/secrets';
import { createSession } from '../../src/server/auth/sessions';
import { generateSecret, totpAt } from '../../src/server/auth/totp';
import type { Db } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import { users } from '../../src/server/db/schema';
import { ROUTES } from '../../src/server/http/registry';

export const APP_URL = 'http://app.test';
export const PASSWORD = 'Kopi-Susu-2026';
export const TEST_APP_SECRET = 'a-test-secret-that-is-at-least-32-characters-long';

/** Points the app config at the test database. Call in beforeAll, before the first request. */
export function configureApi(): void {
  process.env.APP_URL = APP_URL;
  process.env.DATABASE_URL = inject('dbUrls').app;
  process.env.LOG_LEVEL = 'silent';
  // the tests play the proxy: they add the client address as the last X-Forwarded-For entry
  process.env.TRUSTED_PROXY = 'caddy';
  process.env.APP_SECRET = TEST_APP_SECRET;
  // Web Push needs a key pair; a real one is made here so nothing can reach a push service
  const vapid = generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
  process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
}

export type ApiResponse = {
  status: number;
  // biome-ignore lint/suspicious/noExplicitAny: tests read fields of decoded JSON of many shapes
  body: any;
  headers: Headers;
  /** The session cookie to send back ("tractivity_session=..."), set by sign in. */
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
    headers.set('x-requested-with', 'tractivity');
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
    (c) => c.startsWith('tractivity_session=') && !c.includes('Max-Age=0'),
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

export type TestUser = {
  id: string;
  username: string;
  password: string;
  role: UserRole;
  /** The base32 TOTP secret, for staff accounts that have two factor switched on. */
  totpSecret: string | null;
};

export async function makeUser(
  db: Db,
  options: {
    role?: UserRole;
    mustChangePassword?: boolean;
    isActive?: boolean;
    password?: string;
    /** 'on' (default for Manager and SPV) is a fully set up account; 'off' has not enrolled yet. */
    totp?: 'on' | 'off';
    username?: string;
    email?: string;
    isDummy?: boolean;
  } = {},
): Promise<TestUser> {
  const id = newId();
  const username = options.username ?? `t${randomBytes(5).toString('hex')}`;
  const password = options.password ?? PASSWORD;
  const role = options.role ?? 'BA';
  const totp = options.totp ?? (isStaffRole(role) ? 'on' : 'off');
  const totpSecret = totp === 'on' && isStaffRole(role) ? generateSecret() : null;
  process.env.APP_SECRET ??= TEST_APP_SECRET;
  await db.insert(users).values({
    id,
    username,
    email: options.email ?? null,
    fullName: `Uji ${username}`,
    role,
    passwordHash: await hashPassword(password),
    mustChangePassword: options.mustChangePassword ?? false,
    isActive: options.isActive ?? true,
    totpSecretEnc: totpSecret ? sealWith(TEST_APP_SECRET, totpSecret) : null,
    totpEnabledAt: totpSecret ? new Date() : null,
    isDummy: options.isDummy ?? false,
  });
  return { id, username, password, role, totpSecret };
}

/** A valid session cookie created directly: fast, and independent of the sign in rules. */
export async function sessionCookie(db: Db, user: Pick<TestUser, 'id'>): Promise<string> {
  const { token } = await createSession(db, {
    userId: user.id,
    userAgent: 'vitest',
    ip: null,
    now: new Date(),
  });
  return `tractivity_session=${token}`;
}

/**
 * Signs in through the real login route and returns the cookie to send afterwards. A Manager or
 * SPV with two factor needs a code: pass one, or let it compute the current one.
 */
export async function signIn(user: TestUser, ip?: string, code?: string): Promise<string> {
  const response = await call('POST', '/auth/login', {
    body: {
      username: user.username,
      password: user.password,
      ...((code ?? user.totpSecret) && {
        code: code ?? totpAt(user.totpSecret as string, Date.now()),
      }),
    },
    ...(ip && { ip }),
  });
  if (response.status !== 200 || !response.cookie) {
    throw new Error(
      `sign in failed for ${user.username}: ${response.status} ${JSON.stringify(response.body)}`,
    );
  }
  return response.cookie;
}
