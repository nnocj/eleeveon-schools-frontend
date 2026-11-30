import type Dexie from 'dexie';
import { ATOMIC_QUEUE_STORE } from './atomicJournalQueue';
import { pendingJournals } from './driveOutbox';
import { requireJournalOwner } from './journalAudit';
import { claimJournalWriter, writerGeneration } from './journalWriter';

/** Diagnostic only. Never use this result as authorization to transfer authority.
 * Ordinary portal writes are not yet comprehensively fenced. */
export async function inspectWriterTransferReadiness(db: Dexie, accountId: string, signal?: AbortSignal) {
  if (!accountId || !(db.name === 'EleeveonIndependentDB' || db.name.startsWith('EleeveonIndependentDB_')) || !navigator.locks || !navigator.onLine) throw new Error('Online Independent Owner required');
  await requireJournalOwner(accountId);
  return navigator.locks.request('eleeveon-authoritative-commit:'+accountId, {signal}, async () =>
    navigator.locks.request('eleeveon-drive-outbox:'+accountId, {signal}, async () => {
      signal?.throwIfAborted();
      await claimJournalWriter(accountId, signal);
      const generation = writerGeneration(accountId);
      const atomicPending = await db.table(ATOMIC_QUEUE_STORE).count();
      const legacyPending = (await pendingJournals(accountId)).length;
      signal?.throwIfAborted();
      if (writerGeneration(accountId) !== generation) throw new Error('Writer generation changed');
      return { generation, atomicPending, legacyPending, queuesEmpty: atomicPending === 0 && legacyPending === 0, transferAllowed: false as const };
    })
  );
}
