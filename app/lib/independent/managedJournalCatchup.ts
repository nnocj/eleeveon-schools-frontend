import type Dexie from 'dexie';
import {getSessionGeneration,isSessionGenerationCurrent} from '../auth/sessionGeneration';
import {requireJournalOwner} from './journalAudit';
import {loadJournalKey,retrieveCentralJournalKey} from './journalKeyVault';
import {independentJournalProvider} from './driveJournal';
import {runJournalCycle} from './runJournalCycle';
import {BASELINE_RECEIPTS,BASELINE_QUEUE,recoveryMarkerId} from './snapshotJournalBaseline';
import {pendingJournals} from './driveOutbox';
/** Called only from the staging Owner recovery gate before editable UI mounts. */
export async function finishManagedJournalRecovery(db:Dexie,accountId:string,signal:AbortSignal){
 const generation=getSessionGeneration();const guard=()=>{signal.throwIfAborted();if(!isSessionGenerationCurrent(generation))throw Error('Recovery session changed');};
 guard();if(!db.name.startsWith('EleeveonIndependentDB')||db.name.includes('_staff_recovery_v1_'))throw Error('Owner recovery database required');
 if(!db.tables.some(t=>t.name===BASELINE_RECEIPTS))return;
 const receipts=db.table(BASELINE_RECEIPTS),id=recoveryMarkerId(accountId);
 const marker=await receipts.get(id);guard();if(!marker)return;
 if(marker.accountId!==accountId||marker.kind!=='managed-recovery-pending')throw Error('Invalid recovery checkpoint');
 await requireJournalOwner(accountId);guard();
 if(await db.table(BASELINE_QUEUE).count()||(await pendingJournals(accountId)).length)throw Error('Pending local changes must be reconciled first');
 // No journal key is needed if the school has never published journals.
 const first=await independentJournalProvider.list();guard();
 if(first.files.length||first.nextPageToken){
  if(!await loadJournalKey(accountId)){await retrieveCentralJournalKey(accountId,signal);guard();}
  await runJournalCycle(db,accountId,signal,{pullOnly:true});guard();
 }
 await requireJournalOwner(accountId);guard();
 await db.transaction('rw',receipts,db.table(BASELINE_QUEUE),async()=>{
  guard();if(await db.table(BASELINE_QUEUE).count())throw Error('Local changes appeared during recovery');
  const current=await receipts.get(id);if(!current||current.accountId!==accountId||current.kind!=='managed-recovery-pending')throw Error('Recovery checkpoint changed');
  await receipts.delete(id);guard();
 });
}
