import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { users } from '../../src/server/db/schema';
import { createSale } from '../../src/server/services/sales';
import { getSetupStatus } from '../../src/server/services/setup';
import {
  activeProductIds,
  actorOf,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();

// The Langkah awal checklist of the Ringkasan page is worked out on the server (D115). The test
// database is shared with other files, so each check is about a change, not an absolute number.
describe('the setup status of the Ringkasan page', () => {
  it('counts a DA who has not signed in, then one who has, and sees the first sale', async () => {
    const before = await getSetupStatus(db, new Date());

    const region = await createRegion(db);
    const outlet = await createOutlet(db, region.id);
    const ba = await createBa(db, region.id);
    const added = await getSetupStatus(db, new Date());
    expect(added.activeBas).toBe(before.activeBas + 1);
    expect(added.signedInBas).toBe(before.signedInBas);

    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, ba.id));
    const signedIn = await getSetupStatus(db, new Date());
    expect(signedIn.signedInBas).toBe(before.signedInBas + 1);

    await createProducts(db, 2);
    const ids = await activeProductIds(db);
    await open(db, ba, outlet.id);
    await createSale(
      db,
      context(ba.id),
      actorOf(ba),
      {
        clientUuid: crypto.randomUUID(),
        clientTime: new Date(),
        customer: { name: 'Ibu Sari', phone: '0812 3456 7890' },
        items: [{ productId: ids[0] as string, qty: 1 }],
      },
      new Date(),
    );
    expect((await getSetupStatus(db, new Date())).hasSales).toBe(true);
  });
});
