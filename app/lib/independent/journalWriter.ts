import {apiClient} from '../api/apiClient';
const key=(accountId:string)=>'eleeveon-journal-writer-v1:'+accountId;
export function writerCredential(accountId:string):string {
 const value=localStorage.getItem(key(accountId));
 if(!value||!/^[a-f0-9]{64}$/.test(value))throw Error('Authoritative writer not registered on this browser');
 return value;
}
const leases = new Map<string,{generation:number;deadline:number}>();
export function writerGeneration(accountId:string):number {
 const lease=leases.get(accountId);
 if(!lease||performance.now()>=lease.deadline)throw Error("Writer lease unavailable or expired; renew registration");
 return lease.generation;
}
export async function claimJournalWriter(accountId:string,signal?:AbortSignal){
 if(!navigator.locks||!navigator.onLine)throw Error('Online writer registration required');
 return navigator.locks.request('eleeveon-writer-registration:'+accountId,{signal},async()=>{
  if(!localStorage.getItem(key(accountId)))localStorage.setItem(key(accountId),Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join(''));
  leases.delete(accountId);
  const started=performance.now();
  const lease=await apiClient<{generation:number;leaseExpiresAt:string}>('/drive-connection/journal-writer',{method:'POST',body:{secret:writerCredential(accountId)},signal});
  if(!Number.isSafeInteger(lease.generation)||lease.generation<1||!Number.isFinite(Date.parse(lease.leaseExpiresAt))||performance.now()>=started+110000)throw Error('Invalid or expired writer lease');
  signal?.throwIfAborted();
  leases.set(accountId,{generation:lease.generation,deadline:started+110000});
 });
}
