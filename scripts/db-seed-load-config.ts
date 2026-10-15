// Connection settings shared by the load seed and the performance report.
const HOST = process.env.LOAD_DB_HOST ?? '127.0.0.1:5432';
export const LOAD_DB_NAME = process.env.LOAD_DB_NAME ?? 'uriage_load';
export const LOAD_APP_URL = `postgres://uriage_app:uriage_app_dev@${HOST}/${LOAD_DB_NAME}`;
export const LOAD_MIGRATOR_URL = `postgres://uriage_migrator:uriage_migrator_dev@${HOST}/${LOAD_DB_NAME}`;
export const LOAD_ADMIN_URL =
  process.env.LOAD_ADMIN_URL ?? 'postgres://postgres:postgres_dev@127.0.0.1:5432/postgres';
