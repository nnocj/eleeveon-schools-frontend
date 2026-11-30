import {submitStaffProposal,type StaffProposal} from './staffProposal';
type Entry={key:string;scope:string;proposal:StaffProposal;createdAt:number;accepted:boolean};
async function tx<T>(mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('eleeveon-staff-proposals-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('queue',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{return await new Promise<T>((resolve,reject)=>{const t=db.transaction('queue',mode);const r=fn(t.objectStore('queue'));t.oncomplete=()=>resolve(r.result);t.onabort=()=>reject(t.error);t.onerror=()=>reject(t.error);});}finally{db.close();}
}
export async function enqueueStaffProposal(scope:string,proposal:StaffProposal){if(!scope||!proposal.id)throw Error('Scope and proposal ID required');const entry:Entry={key:JSON.stringify([scope,proposal.id]),scope,proposal:structuredClone(proposal),createdAt:Date.now(),accepted:false};await tx('readwrite',s=>s.add(entry));return entry.key;}
export async function listStaffProposals(scope:string):Promise<Entry[]>{return (await tx('readonly',s=>s.getAll()) as Entry[]).filter(e=>e.scope===scope).sort((a,b)=>a.createdAt-b.createdAt);}
/** Caller must revalidate active membership before each request. Accepted entries remain durable. */
export async function flushStaffProposals(scope:string,verify:()=>Promise<void>,signal:AbortSignal){
 if(!navigator.locks)throw Error('Web Locks required');
 return navigator.locks.request('staff-proposals:'+scope,{signal},async()=>{let count=0;for(const e of await listStaffProposals(scope)){if(e.accepted)continue;signal.throwIfAborted();await verify();signal.throwIfAborted();await submitStaffProposal(e.proposal,signal);await tx('readwrite',s=>s.put({...e,accepted:true}));count++;}return count;});
}
