import {claimJournalWriter} from './journalWriter';
import type Dexie from 'dexie';
import { requireJournalOwner } from './journalAudit';
import { loadJournalKey } from './journalKeyVault';
import { independentJournalProvider, openJournal } from './driveJournal';
import { ATOMIC_QUEUE_STORE } from './atomicJournalQueue';
import { flushAtomicJournalQueue } from './flushAtomicJournalQueue';
import { buildDriveCheckpointIndex,validBatchId,validJournalFileId,type JournalReceipt } from './journalCheckpoint';
import { getSessionGeneration,isSessionGenerationCurrent } from '../auth/sessionGeneration';
import { applyIncomingJournal,APPLIED_JOURNAL_STORE,type RecoveryJournalReader } from './applyIncomingJournal';
import { pendingJournals } from './driveOutbox';

/** Explicit experimental cycle. Never run alongside ordinary portal writes. */
export async function runJournalCycle(db: Dexie, accountId: string, signal: AbortSignal, options: {pullOnly?:boolean;recovery?:RecoveryJournalReader & {loadKey:()=>Promise<CryptoKey>}} = {}) {
 const generation=getSessionGeneration();
 const guard=()=>{signal.throwIfAborted();if(!isSessionGenerationCurrent(generation))throw Error('Journal session changed');options.recovery?.guard();};
 guard();
 const recovery=options.recovery;if(recovery&&(!options.pullOnly||recovery.databaseName!==db.name||recovery.accountId!==accountId))throw Error('Recovery journal scope or pull-only mismatch');
 const verify=()=>recovery?recovery.verify():requireJournalOwner(accountId);
 const provider=recovery?.provider??independentJournalProvider;
 if (db.name.includes('_staff_recovery_v1_'))throw Error('Owner journal cannot enter a scoped staff database');
 if (!db.isOpen() || !db.name.startsWith('EleeveonIndependentDB') || db.verno !== 1 || !navigator.locks) throw new Error('Independent v1 workspace and Web Locks required');
 return navigator.locks.request('eleeveon-journal-cycle:'+accountId, async () => {
  guard();
  await verify();guard();
  if(!options.pullOnly)await claimJournalWriter(accountId,signal);
  let key = recovery?undefined:await loadJournalKey(accountId);
  if (!recovery&&!key) throw new Error('Enroll the synchronization key first');
  if ((await pendingJournals(accountId)).length) throw new Error('Reconcile legacy queue first');
  const sent = options.pullOnly?0:await flushAtomicJournalQueue(db, accountId, signal);
  guard();
  if(await db.table(ATOMIC_QUEUE_STORE).count()||(await pendingJournals(accountId)).length)throw Error('Pending local changes must be reconciled first');
  guard();
  const receipts=await db.table<JournalReceipt,string>(APPLIED_JOURNAL_STORE).where('accountId').equals(accountId).toArray();
  const checkpoints=buildDriveCheckpointIndex(accountId,receipts);
  const files: {id:string;digest:string;createdAt:string;batchId:string}[] = [];
  const pages = new Set<string>(); const batches = new Map<string,string>();
  let page: string | undefined;
  let checkpointed=0,scanned=0,downloaded=0;
  const seenFiles=new Map<string,string>();
  do {
   guard(); await verify();guard();
   if(pages.size>=200)throw Error('Journal pagination limit');
   if(page){if(pages.has(page))throw new Error('Repeated page token');pages.add(page);}
   const result = await provider.list(page);
   guard();
   for(const file of result.files){
    guard();
    if(++scanned>10000)throw Error('Journal listing limit reached');
    const digest=file.appProperties?.journalDigest;
    if(!validJournalFileId(file.id)||!digest||!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid journal metadata');
    const seen=seenFiles.get(file.id);
    if(seen){if(seen!==digest)throw Error('Conflicting journal file metadata');continue;}
    seenFiles.set(file.id,digest);
    const checkpoint=checkpoints.get(file.id);
    if(checkpoint){
     if(checkpoint.digest!==digest)throw Error('Previously verified journal metadata changed; run integrity audit');
     const previous=batches.get(checkpoint.batchId);
     if(previous&&previous!==digest)throw Error('Conflicting batch identity');
     batches.set(checkpoint.batchId,digest);checkpointed++;continue;
    }
    if(++downloaded>1000)throw Error('Unverified journal scan limit reached');
    const object=await provider.get(file.id);
    if(object.digest!==file.appProperties.journalDigest)throw new Error('Journal metadata mismatch');
    if(!key&&recovery){key=await recovery.loadKey();guard();}
    if(!key)throw Error('Synchronization key unavailable');
    const batch=await openJournal(object.encrypted,object.digest,accountId,key);
    guard();
    if(!validBatchId(batch.batchId)||!Number.isFinite(Date.parse(batch.createdAt)))throw Error('Invalid journal batch metadata');
    const prior=batches.get(batch.batchId);
    if(prior && prior!==object.digest)throw new Error('Conflicting batch identity');
    if(!prior){batches.set(batch.batchId,object.digest);files.push({id:file.id,digest:object.digest,createdAt:batch.createdAt,batchId:batch.batchId});}
   }
   page=result.nextPageToken;
  }while(page);
  if(recovery)for(const id of checkpoints.keys())if(!seenFiles.has(id))throw Error('Previously verified journal missing from Drive; review required');
  files.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.batchId.localeCompare(b.batchId));
  let applied=0, duplicates=checkpointed;
  for(const file of files){
   guard();
   if(!key)throw Error('Synchronization key unavailable');
   const result=await applyIncomingJournal(db,accountId,key,file.id,file.digest,signal,recovery);
   if(result.status==='applied')applied++;else duplicates++;
  }
  guard();
  await verify();guard();
  return {sent,applied,duplicates,checkpointed,downloaded,scanned};
 });
}
