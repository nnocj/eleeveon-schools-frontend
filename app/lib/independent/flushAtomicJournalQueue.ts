import {claimJournalWriter} from './journalWriter';
import type Dexie from "dexie";
import { ATOMIC_QUEUE_STORE, listAtomicJournalEntries, type AtomicQueueEntry } from "./atomicJournalQueue";
import { independentJournalProvider } from "./driveJournal";

/** Explicit Owner-only caller; no automatic activation. */
export async function flushAtomicJournalQueue(db: Dexie, accountId: string, signal?: AbortSignal): Promise<number> {
  if (!navigator.locks) throw new Error("Web Locks required");
  return navigator.locks.request("eleeveon-drive-outbox:" + accountId, async () => {
    await claimJournalWriter(accountId,signal);
    let sent = 0;
    const queue = db.table<AtomicQueueEntry, string>(ATOMIC_QUEUE_STORE);
    for (const row of (await listAtomicJournalEntries(db, accountId)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt))) {
      if (signal?.aborted || !navigator.onLine) break;
      if (row.accountId !== accountId) throw new Error("Account mismatch");
      await claimJournalWriter(accountId,signal);
      // Version 2 uploads require the proposal tag bound to the atomic receipt.
      const envelope = JSON.parse(row.encrypted);
      let proposalTag: string | undefined;
      if (envelope.version === 2) {
        const matches = await db.table('independentAppliedJournals').where('accountId').equals(accountId).filter(r => r.batchId === row.id).toArray();
        if (matches.length !== 1) throw new Error('Missing or ambiguous proposal upload receipt');
        const receipt = matches[0];
        const identity = JSON.parse(receipt.id);
        if (!Array.isArray(identity) || identity.length !== 3 || identity[0] !== accountId || identity[1] !== 'staff-proposal' || typeof identity[2] !== 'string' || !/^[a-f0-9]{64}$/.test(identity[2])) throw new Error('Invalid proposal upload receipt');
        proposalTag = identity[2];
      }
      const result = await independentJournalProvider.put({encrypted:row.encrypted,digest:row.digest},accountId,proposalTag);
      if (!result.id) throw new Error("Missing upload acknowledgement");
      const verified = await independentJournalProvider.get(result.id);
      if (verified.digest !== row.digest || verified.encrypted !== row.encrypted) throw new Error("Journal verification failed");
      await db.transaction("rw", queue, async () => {
        const current = await queue.get(row.id);
        if (current && current.accountId === accountId && current.digest === row.digest && current.encrypted === row.encrypted) await queue.delete(row.id);
      });
      sent++;
    }
    return sent;
  });
}
