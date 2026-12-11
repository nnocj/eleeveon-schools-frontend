import { assertLocalMutationAllowed, featureForLocalWrite } from "../sync/syncMutationPolicy";
import { captureLocalAccountScope, assertLocalAccountScope } from "../sync/localAccountGuard";
import { claimJournalWriter, writerGeneration } from './journalWriter';
import {proposalReceiptId,verifyProposalReceipt} from "./proposalReceipt";
import Dexie, { type IndexableType } from 'dexie';
import { recordRevision } from './recordRevision';
const APPLIED_JOURNAL_STORE = 'independentAppliedJournals';
import { SCHOOL_STORES } from './accountScopedSnapshot';
import { sealJournal, type JournalChange, type JournalBatch } from './driveJournal';

export const ATOMIC_QUEUE_STORE = 'independentJournalQueue';
export const ATOMIC_QUEUE_SCHEMA = 'id,accountId,createdAt';
export type AtomicQueueEntry = { id: string; accountId: string; createdAt: string; encrypted: string; digest: string };
const belongs = (row: unknown, accountId: string) => !!row && typeof row === 'object' && (row as Record<string, unknown>).accountId === accountId;

/** Only a real soft deletion of an existing record may bypass a feature
 * write restriction. A tombstone carrying new content is still a write. */
async function isCleanupPut(existing: unknown, value: unknown): Promise<boolean> {
  if (!existing || typeof existing !== 'object' || !value || typeof value !== 'object') return false;
  const before = existing as Record<string, unknown>, after = value as Record<string, unknown>;
  if (before.isDeleted === true || after.isDeleted !== true) return false;
  if (after.active !== before.active && after.active !== false) return false;
  if (before.createdByDeviceId && after.createdByDeviceId !== before.createdByDeviceId) return false;
  const metadata = new Set(['isDeleted','active','updatedAt','version','createdByDeviceId','updatedByDeviceId','deviceId','synced']);
  const content = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([k]) => !metadata.has(k)));
  return await recordRevision(content(before)) === await recordRevision(content(after));
}

/** Requires an explicitly registered queue store in the SAME Independent database.
 * Never invoke for Cloud or unverified sessions. All writes must use this API.
 * No network operations occur inside the transaction. */
export async function commitJournalChanges(database: Dexie, accountId: string, deviceId: string,
  key: CryptoKey, changes: JournalChange[], proposal?: {tag:string; fingerprint:string; guard?: {tables: string[]; check: () => Promise<void>}}): Promise<string> {
  if (!database.name.startsWith('EleeveonIndependentDB') || !accountId || !deviceId || !changes.length) throw new Error('Independent account and changes required');
  if (proposal && (!/^[a-f0-9]{64}$/.test(proposal.tag) || !/^[a-f0-9]{64}$/.test(proposal.fingerprint))) throw new Error('Invalid proposal receipt');
  const batch: JournalBatch = { accountId, deviceId, batchId: crypto.randomUUID(), createdAt: new Date().toISOString(), changes: structuredClone(changes), ...(proposal ? {proposalReceipt:{tag:proposal.tag,fingerprint:proposal.fingerprint}} : {}) };
  for (const change of batch.changes) {
    if (!SCHOOL_STORES.has(change.table) || !['put', 'delete'].includes(change.operation) || change.key == null) throw new Error('Invalid school mutation');
    if (change.operation === 'put' && !belongs(change.value, accountId)) throw new Error('Cross-account mutation');
  }
  // Require one operation per record per batch; callers supply the revision they edited.
  for (const [i, change] of batch.changes.entries()) {
    if (!change.baseRevision) throw new Error('Expected base revision required');
    if (batch.changes.slice(0,i).some(c => c.table === change.table && indexedDB.cmp(c.key as IDBValidKey, change.key as IDBValidKey) === 0)) throw new Error('Repeated record in batch');
  }
  // Capture the current local scope only for mapped commercial feature writes.
  // Unmapped experimental writer paths retain their existing authorization.
  const scope = batch.changes.some(c => featureForLocalWrite(c.table)) ? captureLocalAccountScope() : null;
  if (scope && scope.accountId !== accountId) throw new Error('Journal account mismatch');
  if (scope) assertLocalMutationAllowed(accountId);
  if (!navigator.locks) throw new Error('Web Locks required for authoritative writes');
  return navigator.locks.request('eleeveon-authoritative-commit:'+accountId, async () => {
  await claimJournalWriter(accountId);
  const generation = writerGeneration(accountId);
  const assertLease = () => { if (writerGeneration(accountId) !== generation) throw new Error('Writer generation changed'); };
  // Seal before opening the transaction; encryption failure cannot change records.
  const sealed = await sealJournal(batch, key);
  const queue = database.table<AtomicQueueEntry, string>(ATOMIC_QUEUE_STORE);
  const tables = [...new Set(batch.changes.map(c => c.table))].map(name => database.table(name));
  const receipts = database.table(APPLIED_JOURNAL_STORE);
  const guardTables = (proposal?.guard?.tables ?? []).map(name => database.table(name));
  await database.transaction('rw', [...new Set([...tables, ...guardTables, queue, receipts])], async () => {
    assertLease();
    if (scope) { assertLocalAccountScope(scope); assertLocalMutationAllowed(accountId); }
    const checkedFeatures = new Set<string>();
    if (proposal?.guard) await proposal.guard.check();
    const proposalId = proposal ? proposalReceiptId(accountId,proposal.tag) : undefined;
    if (proposalId && proposal) { const prior = await receipts.get(proposalId); if(prior) { verifyProposalReceipt(prior,accountId,proposal.tag,proposal.fingerprint); throw new Error('Proposal already applied; inspect receipt'); } }
    for (const change of batch.changes) {
      const table = database.table(change.table);
      const primary = change.key as IDBValidKey;
      const existing = await table.get(primary as IndexableType);
      if (existing !== undefined && !belongs(existing, accountId)) throw new Error('Existing record belongs to another account');
      if (await Dexie.waitFor(recordRevision(existing)) !== change.baseRevision) throw new Error('Local record revision conflict');
      const feature = featureForLocalWrite(change.table);
      if (feature && change.operation === 'put' && !checkedFeatures.has(feature)) {
        const cleanup = await Dexie.waitFor(isCleanupPut(existing, change.value));
        if (!cleanup) {
          // This is an Independent database even if the current route or
          // cached policy still identifies the account as connected.
          await assertLocalMutationAllowed(accountId, change.table, true);
          checkedFeatures.add(feature);
        }
      }
      if (scope) assertLocalAccountScope(scope);
      if (change.operation === 'delete') {
        if (existing === undefined) throw new Error('Cannot authorize deletion of missing record');
        await table.delete(primary as IndexableType);
      } else {
        const path = table.schema.primKey.keyPath;
        if (typeof path !== 'string' || path.includes('.')) throw new Error('Unsupported primary key schema');
        const row = change.value as Record<string, unknown>;
        if (row[path] === undefined || indexedDB.cmp(row[path] as IDBValidKey, primary) !== 0) throw new Error('Journal primary key mismatch');
        await table.put(row);
      }
    }
    assertLease();
    if (scope) assertLocalAccountScope(scope);
    await receipts.add({id: JSON.stringify([accountId,batch.batchId]), accountId, digest: sealed.digest, createdAt: batch.createdAt});
    if (proposalId && proposal) await receipts.add({id:proposalId,accountId,digest:proposal.fingerprint,createdAt:batch.createdAt,batchId:batch.batchId});
    await queue.add({ id: batch.batchId, accountId, createdAt: batch.createdAt, ...sealed });
    if (scope) assertLocalAccountScope(scope);
  });
  return batch.batchId;
  });
}

export async function listAtomicJournalEntries(database: Dexie, accountId: string): Promise<AtomicQueueEntry[]> {
  if (!database.name.startsWith('EleeveonIndependentDB') || !accountId) throw new Error('Independent account required');
  return database.table<AtomicQueueEntry, string>(ATOMIC_QUEUE_STORE).where('accountId').equals(accountId).toArray();
}
