import type { ImportResultDto } from '@/lib/api-schemas';
import type { Db, Tx } from '../db/client';

class DryRunRollback extends Error {
  constructor(readonly result: ImportResultDto) {
    super('dry run');
  }
}

/** Stops a transaction early and hands back the result computed so far (rolled back). */
export const rollbackWith = (result: ImportResultDto): never => {
  throw new DryRunRollback(result);
};

/**
 * Runs the write part of an import in a transaction. A dry run does exactly the same work and then
 * rolls it back, so the preview can never disagree with the real import.
 */
export async function transactional(
  db: Db,
  dryRun: boolean,
  work: (tx: Tx) => Promise<ImportResultDto>,
): Promise<ImportResultDto> {
  try {
    return await db.transaction(async (tx) => {
      const result = await work(tx);
      if (dryRun) throw new DryRunRollback(result);
      return result;
    });
  } catch (error) {
    if (error instanceof DryRunRollback) return error.result;
    throw error;
  }
}
