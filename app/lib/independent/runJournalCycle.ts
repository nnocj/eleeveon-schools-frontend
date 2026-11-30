import {claimJournalWriter} from './journalWriter';
import type Dexie from 'dexie';
import { requireJournalOwner } from './journalAudit';
import { loadJournalKey } from './journalKeyVault';
import { independentJournalProvider, openJournal } from './driveJournal';
import { flushAtomicJournalQueue } from './flushAtomicJournalQueue';
import { applyIncomingJournal } from './applyIncomingJournal';
import { pendingJournals } from './driveOutbox';

/** Explicit experimental cycle. Never run alongside ordinary portal writes. */
export async function runJournalCycle(db: Dexie, accountId: string, signal: AbortSignal) {
 if (!db.isOpen() || !db.name.startsWith('EleeveonIndependentDB') || db.verno !== 1 || !navigator.locks) throw new Error('Independent v1 workspace and Web Locks required');
 return navigator.locks.request('eleeveon-journal-cycle:'+accountId, async () => {
  signal.throwIfAborted();
  await requireJournalOwner(accountId);
  await claimJournalWriter(accountId,signal);
  const key = await loadJournalKey(accountId);
  if (!key) throw new Error('Enroll the synchronization key first');
  if ((await pendingJournals(accountId)).length) throw new Error('Reconcile legacy queue first');
  const sent = await flushAtomicJournalQueue(db, accountId, signal);
  const files: {id:string;digest:string;createdAt:string;batchId:string}[] = [];
  const pages = new Set<string>(); const batches = new Map<string,string>();
  let page: string | undefined;
  do {
   signal.throwIfAborted(); await requireJournalOwner(accountId);
   if(page){if(pages.has(page))throw new Error('Repeated page token');pages.add(page);}
   const result = await independentJournalProvider.list(page);
   for(const file of result.files){
    signal.throwIfAborted();
    if(files.length>=1000)throw new Error('Journal scan limit reached');
    const object=await independentJournalProvider.get(file.id);
    if(object.digest!==file.appProperties.journalDigest)throw new Error('Journal metadata mismatch');
    const batch=await openJournal(object.encrypted,object.digest,accountId,key);
    const prior=batches.get(batch.batchId);
    if(prior && prior!==object.digest)throw new Error('Conflicting batch identity');
    if(!prior){batches.set(batch.batchId,object.digest);files.push({id:file.id,digest:object.digest,createdAt:batch.createdAt,batchId:batch.batchId});}
   }
   page=result.nextPageToken;
  }while(page);
  files.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.batchId.localeCompare(b.batchId));
  let applied=0, duplicates=0;
  for(const file of files){
   signal.throwIfAborted();
   const result=await applyIncomingJournal(db,accountId,key,file.id,file.digest,signal);
   if(result.status==='applied')applied++;else duplicates++;
  }
  return {sent,applied,duplicates};
 });
}
