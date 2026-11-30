import {proposalReceiptId,verifyProposalReceipt} from "./proposalReceipt";
import { rememberSyncFailure, clearSyncFailure } from "./syncFailures";
import Dexie, { type IndexableType } from 'dexie';
import { recordRevision } from './recordRevision';
import { SCHOOL_STORES } from './accountScopedSnapshot';
import { independentJournalProvider, openJournal } from './driveJournal';
import { requireJournalOwner } from './journalAudit';
import { ATOMIC_QUEUE_STORE } from './atomicJournalQueue';
import { pendingJournals } from './driveOutbox';

export const APPLIED_JOURNAL_STORE = 'independentAppliedJournals';
type Receipt = { id: string; accountId: string; digest: string; createdAt: string; batchId?: string };
export type IncomingResult = { status: 'applied' | 'duplicate'; inserted: number; updated?: number; deleted?: number };

/** Conservative, explicit Owner-only import. Legacy journals lack base revisions:
 * only new records are accepted. Existing records and deletions require reconciliation.
 * Do not run alongside mutation observers or other sync writers. */
export async function applyIncomingJournal(db: Dexie, accountId: string, key: CryptoKey,
  fileId: string, expectedDigest: string, signal?: AbortSignal): Promise<IncomingResult> {
  if (!(db.name === 'EleeveonIndependentDB' || db.name.startsWith('EleeveonIndependentDB_')) || !accountId) throw new Error('Independent database required');
  if (!navigator.locks) throw new Error('Web Locks required');
  if (!/^[a-f0-9]{64}$/.test(expectedDigest) || !fileId) throw new Error('Invalid journal reference');
  await requireJournalOwner(accountId);
  return navigator.locks.request('eleeveon-drive-outbox:' + accountId, async () => {
    signal?.throwIfAborted();
    const object = await independentJournalProvider.get(fileId);
    if (object.digest !== expectedDigest) throw new Error('Journal metadata mismatch');
    const batch = await openJournal(object.encrypted, object.digest, accountId, key);
    if (typeof batch.batchId !== 'string' || !/^[\w.:-]{1,160}$/.test(batch.batchId)) throw new Error('Invalid batch identity');
    const id = JSON.stringify([accountId, batch.batchId]);
    const receipts = db.table<Receipt, string>(APPLIED_JOURNAL_STORE);
    const queue = db.table(ATOMIC_QUEUE_STORE);
    const proposal = batch.proposalReceipt;
    const proposalId = proposal ? proposalReceiptId(accountId,proposal.tag) : undefined;
    const tables = [...new Set(batch.changes.map(c => c.table))].map(name => {
      if (!SCHOOL_STORES.has(name)) throw new Error('Unsupported school table');
      return db.table(name);
    });
    await requireJournalOwner(accountId);
    if ((await pendingJournals(accountId)).length) throw new Error('Pending legacy uploads must be reconciled first');
    signal?.throwIfAborted();
    try {
    const result = await db.transaction('rw', [...tables, receipts, queue], async (): Promise<IncomingResult> => {
      const receipt = await receipts.get(id);
      if (receipt) {
        if (receipt.accountId !== accountId || receipt.digest !== object.digest) throw new Error('Conflicting batch identity');
        // The exact authenticated batch is already applied. Repair a missing receipt
        // without replaying record mutations; never overwrite conflicting evidence.
        if (proposalId && proposal) {
          const prior = await receipts.get(proposalId);
          if (prior) verifyProposalReceipt(prior,accountId,proposal.tag,proposal.fingerprint,batch.batchId);
          else await receipts.add({id:proposalId,accountId,digest:proposal.fingerprint,createdAt:batch.createdAt,batchId:batch.batchId});
        }
        return { status: 'duplicate', inserted: 0 };
      }
      // A different batch for the same proposal is never silently accepted:
      // even identical fingerprints may have different authoritative effects.
      if (proposalId && proposal) {
        const prior = await receipts.get(proposalId);
        if (prior) {
          verifyProposalReceipt(prior,accountId,proposal.tag,proposal.fingerprint);
          throw new Error('Proposal already committed in another batch; reconciliation required');
        }
      }
      if (await queue.count()) throw new Error('Pending local changes must be reconciled first');
      let inserted = 0, updated = 0, deleted = 0;
      for (const change of batch.changes) {
        signal?.throwIfAborted();
        const table = db.table(change.table);
        const primary = change.key as IDBValidKey;
        const existing = await table.get(primary as IndexableType);
        if (existing !== undefined && existing.accountId !== accountId) throw new Error('Cross-account existing record');
        if (await Dexie.waitFor(recordRevision(existing)) !== (change.baseRevision ?? 'missing')) throw new Error('Incoming record revision conflict');
        if (change.operation === 'delete') {
          if (!change.baseRevision || existing === undefined) throw new Error('Deletion requires existing revision');
          await table.delete(primary as IndexableType); deleted++; continue;
        }
        const path = table.schema.primKey.keyPath;
        const row = change.value as Record<string, unknown>;
        if (!row || row.accountId !== accountId || typeof path !== 'string' || path.includes('.') || !Object.prototype.hasOwnProperty.call(row, path) || indexedDB.cmp(row[path] as IDBValidKey, primary) !== 0) throw new Error('Invalid account or primary key');
        await table.put(row);
        if (existing === undefined) inserted++; else updated++;
      }
      signal?.throwIfAborted();
      await receipts.add({ id, accountId, digest: object.digest, createdAt: new Date().toISOString() });
      if (proposalId && proposal) await receipts.add({id:proposalId,accountId,digest:proposal.fingerprint,createdAt:batch.createdAt,batchId:batch.batchId});
      return { status: 'applied', inserted, updated, deleted };
    });
    await clearSyncFailure(db,accountId,"incoming",expectedDigest);
    return result;
    } catch(error) { await rememberSyncFailure(db,accountId,"incoming",expectedDigest,error); throw error; }
  });
}
