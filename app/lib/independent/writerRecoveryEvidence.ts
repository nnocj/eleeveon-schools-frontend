import type Dexie from 'dexie';
import { apiClient } from '../api/apiClient';
import { requireJournalOwner } from './journalAudit';
import { writerCredential } from './journalWriter';
import { captureSchoolDatabase } from './databaseSnapshot';
import { SNAPSHOT_SCHOOL_STORES } from './accountScopedSnapshot';
import { assertDriveSnapshotIsolation } from './driveIsolation';
import { recordRevision } from './recordRevision';
import { ATOMIC_QUEUE_STORE } from './atomicJournalQueue';
import { pendingJournals } from './driveOutbox';

type WriterStatus = {registered:boolean;credentialMatches:boolean;generation:number|null;leaseExpiresAt:string|null;pendingReservations:number;transferEnabled:boolean};
/** Does not acquire authority, renew a lease, or remove a suspension. */
export async function readWriterRecoveryStatus(accountId:string,signal?:AbortSignal):Promise<WriterStatus>{
  await requireJournalOwner(accountId);
  let secret:string|undefined;
  try { secret=writerCredential(accountId); } catch { /* absent local credential */ }
  return apiClient<WriterStatus>('/drive-connection/journal-writer/status',{method:'POST',body:{secret},signal});
}
/** Compare school-only snapshots on two devices. Equality is evidence, not authorization. */
export async function captureWriterRecoveryEvidence(db:Dexie,accountId:string,signal?:AbortSignal){
  if(!/^EleeveonIndependentDB(?:_|$)/.test(db.name)||!navigator.locks)throw Error('Independent database and Web Locks required');
  await requireJournalOwner(accountId);
  return navigator.locks.request('eleeveon-authoritative-commit:'+accountId,{signal},async()=>navigator.locks.request('eleeveon-drive-outbox:'+accountId,{signal},async()=>{
    signal?.throwIfAborted();
    const before=await readWriterRecoveryStatus(accountId,signal);
    const snapshot=await captureSchoolDatabase(db.name,accountId,{selection:SNAPSHOT_SCHOOL_STORES,excludedPopulated:[]});
    const tables=snapshot.tables.filter(t=>SNAPSHOT_SCHOOL_STORES.has(t.name)).sort((a,b)=>a.name.localeCompare(b.name));
    if(!tables.length)throw Error('No school tables');
    assertDriveSnapshotIsolation({...snapshot,tables},accountId);
    const fingerprint=await recordRevision({accountId,tables});
    const atomicPending=await db.table(ATOMIC_QUEUE_STORE).count();
    const legacyPending=(await pendingJournals(accountId)).length;
    const after=await readWriterRecoveryStatus(accountId,signal);
    if(before.generation!==after.generation||before.credentialMatches!==after.credentialMatches||before.pendingReservations!==after.pendingReservations)throw Error('Writer coordination changed during inspection');
    signal?.throwIfAborted();
    return {fingerprint,schoolTables:tables.length,schoolRecords:tables.reduce((n,t)=>n+t.rows.length,0),atomicPending,legacyPending,status:after,transferAllowed:false as const};
  }));
}
