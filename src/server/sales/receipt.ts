import { eq, sql } from 'drizzle-orm';
import type { BusinessDate } from '@/domain/dates';
import { formatReceiptNo } from '@/domain/receipt';
import type { Tx } from '../db/client';
import { outlets, receiptCounters } from '../db/schema';

/**
 * Next receipt number for an outlet and business day: {OUTLET_CODE}-{YYMMDD}-{NNNN}.
 *
 * One atomic upsert bumps the per outlet per day counter, so concurrent sales get distinct
 * sequence numbers. The counter row stays locked until the caller commits, which serializes
 * sales of one outlet on one day through this point: call it as late as possible in the
 * transaction. If the transaction rolls back, the increment rolls back with it (no gap).
 */
export async function nextReceiptNo(
  tx: Tx,
  outletId: string,
  businessDate: BusinessDate,
): Promise<string> {
  const [outlet] = await tx
    .select({ code: outlets.code })
    .from(outlets)
    .where(eq(outlets.id, outletId));
  if (!outlet) throw new Error(`Unknown outlet ${outletId}`);

  const [counter] = await tx
    .insert(receiptCounters)
    .values({ outletId, businessDate, lastSeq: 1 })
    .onConflictDoUpdate({
      target: [receiptCounters.outletId, receiptCounters.businessDate],
      set: { lastSeq: sql`${receiptCounters.lastSeq} + 1` },
    })
    .returning({ lastSeq: receiptCounters.lastSeq });
  if (!counter) throw new Error('receipt counter returned no row');

  return formatReceiptNo(outlet.code, businessDate, counter.lastSeq);
}
