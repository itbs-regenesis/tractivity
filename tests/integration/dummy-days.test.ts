import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { anomalyFlags } from '../../src/server/db/schema';
import { seedProducts } from '../../src/server/seed/base';
import { seedDummy } from '../../src/server/seed/dummy';
import { purgeDummy } from '../../src/server/seed/purge';
import { configureApi } from './api-helpers';
import { openConnections } from './helpers';

const { appDb: db, migratorSql } = openConnections();
beforeAll(configureApi);

const PLANTED = [
  'STOK_BERTAMBAH',
  'KLAIM_MELEBIHI_SELISIH',
  'TRANSAKSI_BERUNTUN',
  'DI_LUAR_JAM',
  'SINKRON_TERTUNDA',
  'HARI_TIDAK_DITUTUP',
];

// The demo data plants one anomaly of each kind a few days back from "today". Which sales those
// days hold depends on the weekday, so the plants must survive every weekday (the check on the
// demo data once failed only on some dates).
describe('the planted anomalies of the demo data exist whatever day it is', () => {
  it('for fourteen consecutive days', async () => {
    await seedProducts(db);
    const base = Date.UTC(2026, 10, 1, 5, 0, 0); // 1 Nov 2026, noon in Jakarta
    for (let offset = 0; offset < 14; offset++) {
      const now = new Date(base + offset * 86_400_000);
      await seedDummy(db, { days: 40, fastPasswords: true, now });
      const kinds = new Set(
        (
          await db
            .select({ kind: anomalyFlags.kind })
            .from(anomalyFlags)
            .where(eq(anomalyFlags.isDummy, true))
        ).map((r) => r.kind),
      );
      const missing = PLANTED.filter((k) => !kinds.has(k as never));
      await purgeDummy(migratorSql);
      expect(missing, `planted anomalies missing on ${now.toISOString().slice(0, 10)}`).toEqual([]);
    }
  }, 600_000);
});
