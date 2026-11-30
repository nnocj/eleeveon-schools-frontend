import type Dexie from 'dexie';
import { apiClient } from '../api/apiClient';
import { requireJournalOwner } from './journalAudit';
import { claimJournalWriter, writerCredential, writerGeneration } from './journalWriter';
import { setWriterWriteSuspension } from './writerWriteSuspension';
import { captureWriterRecoveryEvidence, readWriterRecoveryStatus } from './writerRecoveryEvidence';
import { inspectReceivingWriter } from './receivingWriterReadiness';
import { ATOMIC_QUEUE_STORE } from './atomicJournalQueue';
import { pendingJournals } from './driveOutbox';
const hex = (b: Uint8Array) => Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const credentialKey = (a:string) => 'eleeveon-journal-writer-v1:'+a;
const intentKey = (a:string) => 'eleeveon-writer-transfer-intent:'+a;
const digest = async (s:string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
export type ReceivingEvidence = {accountId:string;generation:number;targetDigest:string;fingerprint:string};
async function enabled(accountId:string){
 await requireJournalOwner(accountId);
 const status=await readWriterRecoveryStatus(accountId);
 if(!status.transferEnabled || !status.registered || status.generation===null) throw Error('Transfer not enabled for this account');
 return status;
}
/** Isolated test-account workflow. Receiver stays suspended until explicit completion. */
export async function prepareReceivingTransfer(db:Dexie,accountId:string,key:CryptoKey):Promise<ReceivingEvidence>{
 const status=await enabled(accountId);
 if(status.credentialMatches) throw Error('Receiver is already the writer');
 await setWriterWriteSuspension(db,accountId,true);
 const audit=await inspectReceivingWriter(db,accountId,key);
 const evidence=await captureWriterRecoveryEvidence(db,accountId);
 if(!audit.allListedJournalsReceipted || evidence.atomicPending || evidence.legacyPending || evidence.status.generation!==status.generation || evidence.status.credentialMatches) throw Error('Receiver not synchronized');
 if(!localStorage.getItem(credentialKey(accountId))) localStorage.setItem(credentialKey(accountId),hex(crypto.getRandomValues(new Uint8Array(32))));
 const result={accountId,generation:status.generation!,targetDigest:await digest(writerCredential(accountId)),fingerprint:evidence.fingerprint};
 localStorage.setItem(intentKey(accountId),JSON.stringify({role:'receiver',...result}));
 return result;
}
/** Caller must close old tabs and independently verify receiver evidence. Never auto-resume on error. */
export async function executeCooperativeTransfer(db:Dexie,accountId:string,target:ReceivingEvidence){
 const status=await enabled(accountId);
 if(!status.credentialMatches || target.accountId!==accountId || target.generation!==status.generation || !/^[a-f0-9]{64}$/.test(target.targetDigest) || !/^[a-f0-9]{64}$/.test(target.fingerprint)) throw Error('Invalid transfer evidence');
 await setWriterWriteSuspension(db,accountId,true);
 const evidence=await captureWriterRecoveryEvidence(db,accountId);
 if(evidence.fingerprint!==target.fingerprint || evidence.atomicPending || evidence.legacyPending || evidence.status.pendingReservations || evidence.status.generation!==target.generation) throw Error('Transfer evidence differs or queues are pending');
 return navigator.locks.request('eleeveon-authoritative-commit:'+accountId,async()=>navigator.locks.request('eleeveon-drive-outbox:'+accountId,async()=>{
  if(await db.table(ATOMIC_QUEUE_STORE).count() || (await pendingJournals(accountId)).length) throw Error('Pending journals');
  await claimJournalWriter(accountId);
  if(writerGeneration(accountId)!==target.generation) throw Error('Writer generation changed');
  localStorage.setItem(intentKey(accountId),JSON.stringify({role:'sender',...target}));
  return apiClient<{generation:number;registered:boolean}>('/drive-connection/journal-writer/transfer',{method:'POST',body:{secret:writerCredential(accountId),generation:target.generation,targetDigest:target.targetDigest,queuesDrained:true}});
 }));
}
/** Also recovers a lost transfer response; never resumes the sender. */
export async function completeReceivingTransfer(db:Dexie,accountId:string,key:CryptoKey){
 const raw=localStorage.getItem(intentKey(accountId));
 if(!raw) throw Error('No receiving intent');
 const intent=JSON.parse(raw) as ReceivingEvidence & {role:string};
 const status=await enabled(accountId);
 if(intent.role!=='receiver'||intent.accountId!==accountId||!status.credentialMatches||status.generation!==intent.generation+1||await digest(writerCredential(accountId))!==intent.targetDigest) throw Error('Transfer not confirmed');
 const audit=await inspectReceivingWriter(db,accountId,key);
 const evidence=await captureWriterRecoveryEvidence(db,accountId);
 if(!audit.allListedJournalsReceipted||evidence.fingerprint!==intent.fingerprint||evidence.atomicPending||evidence.legacyPending||evidence.status.pendingReservations) throw Error('Receiving evidence changed');
 await claimJournalWriter(accountId);
 if(writerGeneration(accountId)!==intent.generation+1) throw Error('Writer generation changed');
 await setWriterWriteSuspension(db,accountId,false);
 localStorage.removeItem(intentKey(accountId));
}
