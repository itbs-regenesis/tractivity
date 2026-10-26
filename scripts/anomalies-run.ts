// Recomputes the anomaly flags for the last days and the running month. The server does this by
// itself every 15 minutes; run it by hand after importing history.
//   pnpm anomalies:run [-- --days 90]
import postgres from 'postgres';
import { addDays, businessDateOf } from '../src/domain/dates';
import { createDb } from '../src/server/db/client';
import { recomputeRange } from '../src/server/services/anomalies';

const index = process.argv.indexOf('--days');
const days = index >= 0 ? Number(process.argv[index + 1]) : 3;
const url = process.env.DATABASE_URL;
if (!url || !Number.isInteger(days) || days < 0) {
  process.stderr.write('anomalies:run: set DATABASE_URL and pass a whole number for --days\n');
  process.exit(1);
}

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const now = new Date();
  const today = businessDateOf(now);
  const result = await recomputeRange(createDb(sql), addDays(today, -days), today, now);
  process.stdout.write(
    `anomalies:run: ${result.shifts} work days checked, ${result.flags} findings\n`,
  );
} finally {
  await sql.end({ timeout: 5 });
}
