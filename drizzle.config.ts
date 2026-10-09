import { defineConfig } from 'drizzle-kit';

// Used by `pnpm db:generate` only. Applying migrations is done by scripts/db-migrate.ts, which
// connects as the migrator role. Column names are snake_case, derived from camelCase keys; the
// runtime client in src/server/db/client.ts must use the same casing.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/db/schema/index.ts',
  out: './drizzle',
  casing: 'snake_case',
  strict: true,
  verbose: true,
});
