// Applies pending migrations as the migrator role. Safe to run repeatedly.
//   pnpm db:migrate
import { runMigrations } from '../src/server/db/migrate';

const url = process.env.MIGRATOR_DATABASE_URL;
if (!url) {
  process.stderr.write('db:migrate: MIGRATOR_DATABASE_URL is not set (see .env.example)\n');
  process.exit(1);
}

try {
  await runMigrations(url);
  process.stdout.write('db:migrate: migrations are up to date\n');
} catch (error) {
  process.stderr.write(`db:migrate: failed: ${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
}
