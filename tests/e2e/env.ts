/**
 * Where the end to end run lives. It uses its own database ("tractivity_e2e") on the development
 * PostgreSQL, rebuilt from the migrations at the start of every run, so it never touches the
 * demo data in the development database. The credentials are the development ones from
 * docker/compose.dev.yml; CI can override each URL.
 */
export const E2E_PORT = 3100;
export const ORIGIN = `http://127.0.0.1:${E2E_PORT}`;
export const E2E_DB = 'tractivity_e2e';

const host = process.env.E2E_DB_HOST ?? '127.0.0.1:5432';
export const ADMIN_URL =
  process.env.E2E_ADMIN_URL ?? `postgres://postgres:postgres_dev@${host}/postgres`;
export const ADMIN_URL_IN_E2E_DB = ADMIN_URL.replace(/\/[^/]*$/, `/${E2E_DB}`);
export const APP_DB_URL =
  process.env.E2E_APP_URL ?? `postgres://tractivity_app:tractivity_app_dev@${host}/${E2E_DB}`;
export const MIGRATOR_DB_URL =
  process.env.E2E_MIGRATOR_URL ??
  `postgres://tractivity_migrator:tractivity_migrator_dev@${host}/${E2E_DB}`;

/** Test only value. The server under test gets the same one, so sealed 2FA secrets can be read. */
export const E2E_APP_SECRET = 'e2e-only-secret-not-for-real-use-0123456789abcdef';

/** Header the API requires on every write (CSRF defence). */
export const CSRF_HEADER = { 'x-requested-with': 'tractivity' };

/** A Web Push key pair made only for the end to end server (D147). Not a secret, not for real use. */
export const E2E_VAPID = {
  publicKey:
    'BAhIkJSp3lZ6LKtBx1uB09xgd3Cw8hg12ZHZpCZJsnyRk8Bo5U9lhmZav5-z3zK5iKnMbiBqvkuaqJtIK2gX_Z4',
  privateKey: 'WBYv-224omT9jX9SO76d7Sa1sM2y4y7JUKY9luJCbHo',
};
