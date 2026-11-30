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
 if(!navigator.locks)throw Error('Web Locks required');
 return navigator.locks.request('eleeveon-owner-proposal-cycle:'+accountId,{signal},async()=>{
  await requireJournalOwner(accountId);
  await claimJournalWriter(accountId,signal);
  const identity=await restoreVerifiedIndependentIdentity();
  if(!identity||identity.accountId!==accountId||identity.grant.role!=='owner'||!identity.grant.installationId)throw Error('Verified Owner installation required');
  const initial=await runJournalCycle(db,accountId,signal);
  const key=await loadJournalKey(accountId);
  if(!key)throw Error('Journal key unavailable');
  let page:string|undefined, applied=0, blocked=0, duplicates=0, uploaded=0;
  const seen=new Set<string>();
  do{
   signal.throwIfAborted();
   await requireJournalOwner(accountId);
   const current=await restoreVerifiedIndependentIdentity();
   if(!current||current.accountId!==accountId||current.grant.role!=='owner'||current.grant.installationId!==identity.grant.installationId)throw Error('Owner session changed');
   const result=await processStaffProposals(db,accountId,identity.grant.installationId,key,signal,page);
   for(const row of result.results){if(row.status==='applied')applied++;else if(row.status==='blocked')blocked++;else duplicates++;}
   signal.throwIfAborted();
   await requireJournalOwner(accountId);
   uploaded+=await flushAtomicJournalQueue(db,accountId,signal);
   page=result.nextPageToken||undefined;
   if(page){if(seen.has(page)||seen.size>=100)throw Error('Proposal pagination limit');seen.add(page);}
  }while(page);
  return {initial,applied,blocked,duplicates,uploaded};
 });
}
