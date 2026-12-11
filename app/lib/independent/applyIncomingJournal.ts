import {proposalReceiptId,verifyProposalReceipt} from "./proposalReceipt";
import { rememberSyncFailure, clearSyncFailure } from "./syncFailures";
import Dexie, { type IndexableType } from 'dexie';
import { recordRevision } from './recordRevision';
import { SCHOOL_STORES } from './accountScopedSnapshot';
import { independentJournalProvider, openJournal } from './driveJournal';
import { requireJournalOwner } from './journalAudit';
import { ATOMIC_QUEUE_STORE } from './atomicJournalQueue';
import { pendingJournals } from './driveOutbox';
import { validJournalFileId,validBatchId,type JournalReceipt } from './journalCheckpoint';
import { getSessionGeneration,isSessionGenerationCurrent } from '../auth/sessionGeneration';

export const APPLIED_JOURNAL_STORE = 'independentAppliedJournals';
type Receipt = JournalReceipt;
/** Internal pull-only context, never selected by URL or local license metadata. */
export type RecoveryJournalReader={databaseName:string;accountId:string;guard:()=>void;verify:()=>Promise<void>;provider:Pick<typeof independentJournalProvider,'list'|'get'>};
export type IncomingResult = { status: 'applied' | 'duplicate'; inserted: number; updated?: number; deleted?: number };

/** Conservative, explicit Owner-only import. Legacy journals lack base revisions:
 * only new records are accepted. Existing records and deletions require reconciliation.
 * Do not run alongside mutation observers or other sync writers. */
export async function applyIncomingJournal(db: Dexie, accountId: string, key: CryptoKey,
  fileId: string, expectedDigest: string, signal?: AbortSignal, recovery?:RecoveryJournalReader): Promise<IncomingResult> {
  const generation=getSessionGeneration();
  const guard=()=>{signal?.throwIfAborted();if(!isSessionGenerationCurrent(generation))throw Error('Journal session changed');recovery?.guard();};
  guard();
  if(recovery&&(recovery.databaseName!==db.name||recovery.accountId!==accountId))throw Error('Recovery journal scope mismatch');
  const verify=()=>recovery?recovery.verify():requireJournalOwner(accountId);
  const provider=recovery?.provider??independentJournalProvider;
  if (db.name.includes('_staff_recovery_v1_')) throw Error('Owner journal cannot enter a scoped staff database');
  if (!(db.name === 'EleeveonIndependentDB' || db.name.startsWith('EleeveonIndependentDB_')) || !accountId) throw new Error('Independent database required');
  if (!navigator.locks) throw new Error('Web Locks required');
  if (!/^[a-f0-9]{64}$/.test(expectedDigest) || !validJournalFileId(fileId)) throw new Error('Invalid journal reference');
  await verify();guard();
  return navigator.locks.request('eleeveon-drive-outbox:' + accountId, async () => {
    guard();
    const object = await provider.get(fileId);
    if (object.digest !== expectedDigest) throw new Error('Journal metadata mismatch');
    const batch = await openJournal(object.encrypted, object.digest, accountId, key);
    if (!validBatchId(batch.batchId)) throw new Error('Invalid batch identity');
    const id = JSON.stringify([accountId, batch.batchId]);
    const receipts = db.table<Receipt, string>(APPLIED_JOURNAL_STORE);
    const queue = db.table(ATOMIC_QUEUE_STORE);
    const proposal = batch.proposalReceipt;
    const driveCheckpoint = {v:1 as const,fileId,proposal:proposal??null};
    const proposalId = proposal ? proposalReceiptId(accountId,proposal.tag) : undefined;
    const tables = [...new Set(batch.changes.map(c => c.table))].map(name => {
      if (!SCHOOL_STORES.has(name)) throw new Error('Unsupported school table');
      return db.table(name);
    });
    await verify();guard();
    if ((await pendingJournals(accountId)).length) throw new Error('Pending legacy uploads must be reconciled first');
    guard();
    try {
    const result = await db.transaction('rw', [...tables, receipts, queue], async (): Promise<IncomingResult> => {
      guard();
      if(recovery&&await queue.count())throw Error('Pending local changes must be reconciled first');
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
        guard();
        await receipts.put({...receipt,driveCheckpoint});
        guard();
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
        guard();
        const table = db.table(change.table);
        const primary = change.key as IDBValidKey;
        const existing = await table.get(primary as IndexableType);
        if (existing !== undefined && existing.accountId !== accountId) throw new Error('Cross-account existing record');
        if (await Dexie.waitFor(recordRevision(existing)) !== (change.baseRevision ?? 'missing')) throw new Error('Incoming record revision conflict');
        guard();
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
      guard();
      await receipts.add({ id, accountId, digest: object.digest, createdAt: new Date().toISOString(), driveCheckpoint });
      if (proposalId && proposal) await receipts.add({id:proposalId,accountId,digest:proposal.fingerprint,createdAt:batch.createdAt,batchId:batch.batchId});
      guard();
      return { status: 'applied', inserted, updated, deleted };
    });
    guard();
    await clearSyncFailure(db,accountId,"incoming",expectedDigest);
    return result;
    } catch(error) { if(isSessionGenerationCurrent(generation)&&!signal?.aborted)await rememberSyncFailure(db,accountId,"incoming",expectedDigest,error); throw error; }
  });
}
