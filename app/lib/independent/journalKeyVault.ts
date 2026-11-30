import {requireJournalOwner,importJournalKey,auditJournals} from './journalAudit';
function req<T>(r:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function access<T>(accountId:string,mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 if(!/^[\w.:-]{1,160}$/.test(accountId))throw new Error('Invalid account');
 const r=indexedDB.open('EleeveonJournalKeyVault',1);r.onupgradeneeded=()=>r.result.createObjectStore('keys');const db=await req(r);
 try{const tx=db.transaction('keys',mode);const done=new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||new Error('Key vault transaction aborted'));tx.onerror=()=>reject(tx.error);});const [result]=await Promise.all([req(fn(tx.objectStore('keys'))),done]);return result;}finally{db.close();}
}
export async function loadJournalKey(accountId:string):Promise<CryptoKey|undefined>{await requireJournalOwner(accountId);return access(accountId,'readonly',s=>s.get(accountId));}
/** Explicit enrollment only. Never replaces an existing device key. */
export async function enrollJournalKey(accountId:string,secret:string,signal:AbortSignal):Promise<void>{
 await requireJournalOwner(accountId);const key=await importJournalKey(secret);signal.throwIfAborted();
 await auditJournals(accountId,key,signal);signal.throwIfAborted();await requireJournalOwner(accountId);signal.throwIfAborted();
 // add, not put: simultaneous enrollment cannot overwrite an existing key.
 await access(accountId,'readwrite',s=>s.add(key,accountId));
}

/** Offline access is restricted to a verified cached Owner grant. */
export async function loadOfflineOwnerJournalKey(accountId:string):Promise<CryptoKey|undefined>{
 const {restoreVerifiedIndependentIdentity}=await import('../auth/independentVerifiedIdentity');
 const identity=await restoreVerifiedIndependentIdentity();
 if(!identity||identity.accountId!==accountId||identity.grant.role!=='owner')throw new Error('Verified Owner grant required');
 return access(accountId,'readonly',s=>s.get(accountId));
}
export async function provisionExistingJournalKey(accountId:string,secret:string,signal:AbortSignal){
 await requireJournalOwner(accountId);
 const candidate=await importJournalKey(secret);
 const local=await loadJournalKey(accountId);
 if(local)await assertSameKey(local,candidate);
 await verifyPendingKey(accountId,candidate);
 await auditJournals(accountId,candidate,signal);
 signal.throwIfAborted();
 const {apiClient}=await import('../api/apiClient');
 await apiClient('/drive-connection/journal-key',{method:'POST',body:{secret},signal});
 if(!local)await access(accountId,'readwrite',s=>s.add(candidate,accountId));
}
async function assertSameKey(a:CryptoKey,b:CryptoKey){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=crypto.getRandomValues(new Uint8Array(32));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},a,data);
 try{await crypto.subtle.decrypt({name:'AES-GCM',iv},b,encrypted);}catch{throw new Error('Existing local key differs; no key replaced');}
}
export async function retrieveCentralJournalKey(accountId:string,signal:AbortSignal){
 await requireJournalOwner(accountId);
 const {apiClient}=await import('../api/apiClient');
 const result=await apiClient<{accountId:string;secret:string}>('/drive-connection/journal-key',{signal});
 if(result.accountId!==accountId)throw new Error('Key account mismatch');
 const candidate=await importJournalKey(result.secret);
 const local=await loadJournalKey(accountId);
 if(local)await assertSameKey(local,candidate);
 await verifyPendingKey(accountId,candidate);
 await auditJournals(accountId,candidate,signal);
 signal.throwIfAborted();await requireJournalOwner(accountId);
 if(!local)await access(accountId,'readwrite',s=>s.add(candidate,accountId));
}

async function verifyPendingKey(accountId:string,key:CryptoKey){
 const {db}=await import('../db/db');
 const {listAtomicJournalEntries}=await import('./atomicJournalQueue');
 const {pendingJournals}=await import('./driveOutbox');
 const {openJournal}=await import('./driveJournal');
 if((await pendingJournals(accountId)).length)throw new Error('Reconcile legacy pending journals before key provisioning');
 for(const entry of await listAtomicJournalEntries(db,accountId))await openJournal(entry.encrypted,entry.digest,accountId,key);
}
