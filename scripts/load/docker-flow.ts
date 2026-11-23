// A whole working day through the PRODUCTION Docker stack, over HTTP only, the way the apps do it:
// the first Manager signs in, changes the password, switches on 2FA; makes a region, an outlet and a
// DA; the DA opens the day, sells, closes it; the Manager reads the dashboard, downloads the sales
// log and finds everything in the audit log. Run it against a stack started with
//   docker compose --env-file .env.docker-test -f docker/compose.yml up -d --build
// (see docs/TESTING.md). It prints one PASS or FAIL line per step.
//   pnpm tsx scripts/load/docker-flow.ts http://127.0.0.1:3000 <first-manager-username> <temporary-password>
import { totpAt } from '../../src/server/auth/totp';

const [base = 'http://127.0.0.1:3000', username = 'budi', temporary = ''] = process.argv.slice(2);
const NEW_PASSWORD = 'Kopi-Hangat-Docker-2026';
const results: Array<{ ok: boolean; step: string; detail: string }> = [];

// biome-ignore lint/suspicious/noExplicitAny: answers of many shapes, read field by field below
type Reply = { status: number; body: any; cookie: string | null; text: string };

async function call(
  method: string,
  path: string,
  options: { cookie?: string | null; body?: unknown; query?: Record<string, string> } = {},
): Promise<Reply> {
  const qs = options.query ? `?${new URLSearchParams(options.query)}` : '';
  const response = await fetch(`${base}/api/v1${path}${qs}`, {
    method,
    headers: {
      origin: base,
      'x-requested-with': 'tractivity',
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await response.text();
  // biome-ignore lint/suspicious/noExplicitAny: same as Reply
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    // a file, not JSON
  }
  const set = response.headers
    .getSetCookie()
    .find((c) => c.startsWith('tractivity_session=') && !c.includes('Max-Age=0'));
  return { status: response.status, body, cookie: set ? (set.split(';')[0] ?? null) : null, text };
}

function check(ok: boolean, step: string, detail = '') {
  results.push({ ok, step, detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? `  (${detail})` : ''}\n`);
  if (!ok) throw new Error(`step failed: ${step}`);
}

async function main() {
  const ready = await fetch(`${base}/api/ready`).then((r) => r.json());
  check(
    ready.status === 'ready',
    'the stack is ready (database and migrations)',
    JSON.stringify(ready.checks),
  );

  // ---- the first Manager -------------------------------------------------------------------------
  const login = await call('POST', '/auth/login', { body: { username, password: temporary } });
  check(
    login.status === 200 && login.body.mustChangePassword === true,
    'first sign in asks for a new password',
  );
  const changed = await call('POST', '/auth/change-password', {
    cookie: login.cookie,
    body: { currentPassword: temporary, newPassword: NEW_PASSWORD },
  });
  check(
    changed.status === 200 && Boolean(changed.cookie),
    'password changed, a new session is handed out',
  );
  let manager = changed.cookie as string;

  const setup = await call('POST', '/auth/2fa/setup', { cookie: manager });
  check(
    setup.status === 200 && Boolean(setup.body.secret),
    'two factor: the key and the QR code are made',
  );
  const confirm = await call('POST', '/auth/2fa/confirm', {
    cookie: manager,
    body: { code: totpAt(setup.body.secret, Date.now()) },
  });
  check(
    confirm.status === 200 && confirm.body.recoveryCodes.length === 8,
    'two factor on, eight recovery codes',
  );
  const secret = setup.body.secret as string;

  // sign in again the way a person does: password, then the code
  const again = await call('POST', '/auth/login', { body: { username, password: NEW_PASSWORD } });
  check(
    again.status === 401 && again.body.code === 'TOTP_REQUIRED',
    'sign in now asks for the code',
  );
  const withCode = await call('POST', '/auth/login', {
    body: { username, password: NEW_PASSWORD, code: totpAt(secret, Date.now() + 30_000) },
  });
  check(withCode.status === 200, 'sign in with password and code');
  manager = withCode.cookie as string;

  // ---- master data and a DA --------------------------------------------------------------------
  const region = await call('POST', '/regions', {
    cookie: manager,
    body: { name: 'Wilayah Docker' },
  });
  check(region.status === 201, 'region created');
  const outlet = await call('POST', '/outlets', {
    cookie: manager,
    body: { regionId: region.body.id, name: 'Guardian Docker Plaza', city: 'Jakarta' },
  });
  check(outlet.status === 201, 'outlet created');
  const products = await call('GET', '/products', { cookie: manager, query: { limit: '100' } });
  check(
    products.status === 200 && products.body.items.length >= 31,
    'the 31 products are there',
    `${products.body.items.length}`,
  );
  const created = await call('POST', '/users', {
    cookie: manager,
    body: { username: 'ba.docker', fullName: 'DA Docker', role: 'BA', regionId: region.body.id },
  });
  check(
    created.status === 201 && Boolean(created.body.temporaryPassword),
    'DA account created with a temporary password',
  );

  // ---- the DA's day ------------------------------------------------------------------------------
  const baLogin = await call('POST', '/auth/login', {
    body: { username: 'ba.docker', password: created.body.temporaryPassword },
  });
  check(
    baLogin.status === 200 && baLogin.body.mustChangePassword === true,
    'DA signs in and must change the password',
  );
  const baChanged = await call('POST', '/auth/change-password', {
    cookie: baLogin.cookie,
    body: { currentPassword: created.body.temporaryPassword, newPassword: NEW_PASSWORD },
  });
  const ba = baChanged.cookie as string;
  const today = await call('GET', '/today', { cookie: ba });
  check(
    today.status === 200 && today.body.outlets.length === 1,
    'the Today screen offers the one outlet',
  );
  const catalogue: Array<{ id: string }> = today.body.catalogue;
  const opened = await call('POST', '/shifts/open', {
    cookie: ba,
    body: {
      clientUuid: crypto.randomUUID(),
      outletId: today.body.outlets[0].id,
      counts: catalogue.map((p, i) => ({ productId: p.id, qty: i % 3 === 0 ? 0 : 10 })),
    },
  });
  check(
    opened.status === 201 || opened.status === 200,
    'work day opened (some products counted as 0)',
  );
  for (let i = 0; i < 3; i++) {
    const id = crypto.randomUUID();
    const body = { clientUuid: id, items: [{ productId: catalogue[1 + i]?.id, qty: 2 }] };
    const sale = await call('POST', '/sales', { cookie: ba, body });
    const resend = await call('POST', '/sales', { cookie: ba, body });
    check(
      sale.status === 201 && resend.body.id === sale.body.id,
      `sale ${i + 1} recorded, and sent twice only once`,
    );
  }
  const closed = await call('POST', '/shifts/close', {
    cookie: ba,
    body: {
      shiftId: opened.body.id,
      counts: catalogue.map((p, i) => ({ productId: p.id, qty: i % 3 === 0 ? 0 : 7 })),
    },
  });
  check(closed.status === 200 && closed.body.status === 'CLOSED', 'work day closed');

  // ---- the Manager reads it --------------------------------------------------------------------
  const day = new Date().toISOString().slice(0, 10);
  const overview = await call('GET', '/analytics/overview', {
    cookie: manager,
    query: { from: day, to: day },
  });
  check(
    overview.status === 200 && overview.body.transactions === 3 && overview.body.units === 6,
    'the dashboard shows 3 transactions, 6 units',
    JSON.stringify({ t: overview.body.transactions, u: overview.body.units }),
  );
  const csv = await call('GET', '/exports/log-penjualan', {
    cookie: manager,
    query: { from: day, to: day, format: 'csv' },
  });
  check(
    csv.status === 200 && csv.text.includes('DA Docker') && csv.text.split('\r\n').length >= 4,
    'the sales log downloads as CSV',
  );
  const xlsx = await fetch(
    `${base}/api/v1/exports/log-penjualan?from=${day}&to=${day}&format=xlsx`,
    { headers: { cookie: manager, origin: base } },
  );
  const bytes = new Uint8Array(await xlsx.arrayBuffer());
  check(
    xlsx.status === 200 && bytes[0] === 0x50 && bytes[1] === 0x4b,
    'and as an Excel file',
    `${bytes.length} bytes`,
  );
  const audit = await call('GET', '/audit', { cookie: manager, query: { limit: '100' } });
  const actions = new Set(audit.body.items.map((a: { action: string }) => a.action));
  for (const wanted of [
    'auth.password_changed',
    'auth.totp_enabled',
    'region.created',
    'user.created',
    'shift.opened',
    'sale.created',
    'shift.closed',
    'export.downloaded',
  ]) {
    check(actions.has(wanted), `the audit log has ${wanted}`);
  }
  const page = await fetch(`${base}/login`);
  const csp = page.headers.get('content-security-policy') ?? '';
  check(
    page.status === 200 && csp.includes("frame-ancestors 'none'") && /nonce-/.test(csp),
    'pages carry the strict CSP',
  );
  const forbidden = await call('GET', '/users', { cookie: ba });
  check(forbidden.status === 403, 'a DA is refused the account list');
}

try {
  await main();
} catch (error) {
  process.stdout.write(`STOP  ${error instanceof Error ? error.message : error}\n`);
  process.exitCode = 1;
}
process.stdout.write(`${results.filter((r) => r.ok).length} of ${results.length} steps passed\n`);
