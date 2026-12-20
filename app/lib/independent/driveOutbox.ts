import {claimJournalWriter} from './journalWriter';
import { sealJournal, independentJournalProvider, type JournalBatch } from './driveJournal';

type Pending = { id:string; accountId:string; encrypted:string; digest:string; createdAt:string };
function request<T>(r:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function complete(tx:IDBTransaction):Promise<void>{return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||new Error('Outbox transaction aborted'));tx.onerror=()=>reject(tx.error);});}
async function open(accountId:string){
 if(!/^[\w.:-]{1,160}$/.test(accountId))throw new Error('Invalid account');
 const r=indexedDB.open('EleeveonDriveOutbox:'+accountId,1);
 r.onupgradeneeded=()=>r.result.createObjectStore('pending',{keyPath:'id'});
 return request(r);
}
async function access<T>(accountId:string,mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await open(accountId);try{const tx=db.transaction('pending',mode);const done=complete(tx);const result=request(fn(tx.objectStore('pending')));const [value]=await Promise.all([result,done]);return value;}finally{db.close();}
}
/** Persist ciphertext before attempting any network transfer. Caller must provide verified owner context and dedicated key. */
export async function enqueueJournal(batch:JournalBatch,key:CryptoKey):Promise<string>{
 const sealed=await sealJournal(batch,key);const id=sealed.digest;
 await access(batch.accountId,'readwrite',s=>s.put({id,accountId:batch.accountId,...sealed,createdAt:batch.createdAt} satisfies Pending));return id;
}
export async function pendingJournals(accountId:string):Promise<Pending[]>{return access(accountId,'readonly',s=>s.getAll());}
/** Upload only; never apply remote changes or delete school records. Retry retains identical ciphertext. */
export async function flushJournals(accountId:string,signal?:AbortSignal):Promise<number>{
 if(!navigator.locks)throw new Error('Web Locks required for safe queue processing');
 return navigator.locks.request('eleeveon-drive-outbox:'+accountId,async()=>{
 const pending=await pendingJournals(accountId);
 if(!pending.length)return 0;
 let sent=0;for(const row of pending.sort((a,b)=>a.createdAt.localeCompare(b.createdAt))){
 if(signal?.aborted||!navigator.onLine)break;
 if(row.accountId!==accountId||row.id!==row.digest)throw new Error('Outbox account or digest mismatch');
 await claimJournalWriter(accountId,signal);
 const result=await independentJournalProvider.put({encrypted:row.encrypted,digest:row.digest},accountId);
 if(!result.id)throw new Error('Missing Drive upload acknowledgement');
 const verified=await independentJournalProvider.get(result.id);
 if(verified.digest!==row.digest||verified.encrypted!==row.encrypted)throw new Error('Drive journal acknowledgement failed integrity check');
 await access(accountId,'readwrite',s=>s.delete(row.id));sent++;
 }return sent;
 });
}
/** Opt-in scheduler for a verified owner session. Stop on sign-out or account switch. */
export function startJournalFlush(accountId:string,onError:(error:unknown)=>void,intervalMs=30000):()=>void{
 const controller=new AbortController();let running=false;
 const tick=async()=>{if(running||controller.signal.aborted||!navigator.onLine)return;running=true;try{await flushJournals(accountId,controller.signal);}catch(error){if(!controller.signal.aborted)onError(error);}finally{running=false;}};
 const timer=window.setInterval(()=>void tick(),Math.max(5000,intervalMs));window.addEventListener('online',tick);void tick();
 return()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('online',tick);};
}
