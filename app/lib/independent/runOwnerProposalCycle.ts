import {getSessionGeneration,isSessionGenerationCurrent} from '../auth/sessionGeneration';
import {claimJournalWriter} from './journalWriter';
import type Dexie from 'dexie';
import {runJournalCycle} from './runJournalCycle';
import {processStaffProposals} from './processStaffProposals';
import {requireJournalOwner} from './journalAudit';
import {loadJournalKey} from './journalKeyVault';
import {restoreVerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {flushAtomicJournalQueue} from './flushAtomicJournalQueue';

/** Experimental single authoritative Owner browser only. */
export async function runOwnerProposalCycle(db:Dexie,accountId:string,signal:AbortSignal){
 const generation=getSessionGeneration();const guard=()=>{signal.throwIfAborted();if(!isSessionGenerationCurrent(generation))throw Error('Owner session changed');};
 guard();if(db.name.includes('_staff_recovery_v1_')||!navigator.locks)throw Error('Owner workspace and Web Locks required');
 return navigator.locks.request('eleeveon-owner-proposal-cycle:'+accountId,{signal},async()=>{
  guard();await requireJournalOwner(accountId);guard();
  await claimJournalWriter(accountId,signal);guard();
  const identity=await restoreVerifiedIndependentIdentity();guard();
  if(!identity||identity.accountId!==accountId||identity.grant.role!=='owner'||!identity.grant.installationId)throw Error('Verified Owner installation required');
  const initial=await runJournalCycle(db,accountId,signal);guard();
  const key=await loadJournalKey(accountId);guard();
  if(!key)throw Error('Journal key unavailable');
  let page:string|undefined, applied=0, blocked=0, duplicates=0, uploaded=0;
  const seen=new Set<string>();
  do{
   guard();await requireJournalOwner(accountId);guard();
   const current=await restoreVerifiedIndependentIdentity();guard();
   if(!current||current.accountId!==accountId||current.grant.role!=='owner'||current.grant.installationId!==identity.grant.installationId)throw Error('Owner session changed');
   const result=await processStaffProposals(db,accountId,identity.grant.installationId,key,signal,page);guard();
   for(const row of result.results){if(row.status==='applied')applied++;else if(row.status==='blocked')blocked++;else duplicates++;}
   guard();await requireJournalOwner(accountId);guard();
   uploaded+=await flushAtomicJournalQueue(db,accountId,signal);guard();
   page=result.nextPageToken||undefined;
   if(page){if(seen.has(page)||seen.size>=100)throw Error('Proposal pagination limit');seen.add(page);}
  }while(page);
  guard();return {initial,applied,blocked,duplicates,uploaded};
 });
}
