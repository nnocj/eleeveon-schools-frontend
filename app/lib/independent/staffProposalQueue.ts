import {submitStaffProposal,type StaffProposal,type ProposalInstallation} from './staffProposal';
export const STAFF_QUEUE_CHANGED='eleeveon:staff-queue-changed';
function queueChanged(){if(typeof window!=='undefined'&&typeof window.dispatchEvent==='function')window.dispatchEvent(new Event(STAFF_QUEUE_CHANGED));}
export function summarizeStaffQueue(entries:readonly {accepted:boolean;published?:boolean}[]){
 return entries.reduce((a,e)=>{if(e.accepted&&e.published)a.recovered++;else if(e.accepted)a.awaiting++;else a.pending++;return a;},{pending:0,awaiting:0,recovered:0});
}
type Entry={key:string;scope:string;proposal:StaffProposal;createdAt:number;accepted:boolean;published?:boolean;attempts?:number;nextRetryAt?:number;blocked?:boolean};
async function tx<T>(mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('eleeveon-staff-proposals-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('queue',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{return await new Promise<T>((resolve,reject)=>{const t=db.transaction('queue',mode);const r=fn(t.objectStore('queue'));t.oncomplete=()=>resolve(r.result);t.onabort=()=>reject(t.error);t.onerror=()=>reject(t.error);});}finally{db.close();}
}
export async function enqueueStaffProposal(scope:string,proposal:StaffProposal){if(!scope||!proposal.id)throw Error('Scope and proposal ID required');const entry:Entry={key:JSON.stringify([scope,proposal.id]),scope,proposal:structuredClone(proposal),createdAt:Date.now(),accepted:false};await tx('readwrite',s=>{
 const r=s.get(entry.key);r.onsuccess=()=>{const prior=r.result as Entry|undefined;if(prior){if(prior.scope!==scope||JSON.stringify(prior.proposal)!==JSON.stringify(entry.proposal))s.transaction.abort();}else s.add(entry);};return r;
 });queueChanged();return entry.key;}
// Existing primary keys are JSON arrays [scope, proposalId]. Bound the read to the
// exact escaped scope prefix; no schema change or cross-school full-store scan.
export function staffProposalKeyBounds(scope:string):[string,string]{
 if(!scope)throw Error('Staff proposal scope required');
 const prefix=JSON.stringify([scope]).slice(0,-1)+',';
 return [prefix,prefix+'\uffff'];
}
export async function listStaffProposals(scope:string):Promise<Entry[]>{const [lower,upper]=staffProposalKeyBounds(scope);return (await tx('readonly',s=>s.getAll(IDBKeyRange.bound(lower,upper))) as Entry[]).filter(e=>e.scope===scope).sort((a,b)=>a.createdAt-b.createdAt);}
/** Caller must revalidate active membership before each request. Accepted entries remain durable. */
export async function flushStaffProposals(scope:string,verify:()=>Promise<void>,signal:AbortSignal,binding?:ProposalInstallation){
 if(scope.startsWith('renewable-proposals-v1:'))throw Error('Renewable queue requires dedicated submission');
 if(!navigator.locks)throw Error('Web Locks required');
 return navigator.locks.request('staff-proposals:'+scope,{signal},async()=>{let count=0;for(const e of await listStaffProposals(scope)){if(e.accepted)continue;signal.throwIfAborted();await verify();signal.throwIfAborted();await submitStaffProposal(e.proposal,signal,binding);await tx('readwrite',s=>s.put({...e,accepted:true}));count++;queueChanged();}return count;});
}

/** Acknowledgements never delete the durable original edit. The caller verifies
 * the exact scope and fingerprint against authenticated publication evidence. */
export async function markStaffProposalPublished(scope:string,proposal:StaffProposal){
 if(scope.startsWith('renewable-proposals-v1:'))throw Error('Renewable publication acknowledgement unavailable');
 const key=JSON.stringify([scope,proposal.id]);
 await tx('readwrite',s=>{const r=s.get(key);r.onsuccess=()=>{const entry=r.result as Entry|undefined;if(!entry||entry.scope!==scope||!entry.accepted||JSON.stringify(entry.proposal)!==JSON.stringify(proposal)){s.transaction.abort();return;}s.put({...entry,published:true});};return r;});queueChanged();
}

/** Call under the exact staff-proposals:<scope> Web Lock. Never delete drafts,
 * never use the legacy endpoint, and never infer publication from acceptance. */
export async function flushRenewableProposalQueue(scope:string,submit:(proposal:StaffProposal)=>Promise<{accepted:true;published:false;id:string}>,verify:()=>Promise<void>,signal:AbortSignal,manual=false){
 if(!scope.startsWith('renewable-proposals-v1:')||!navigator.locks)throw Error('Renewable proposal queue unavailable');
 return navigator.locks.request('staff-proposals:'+scope,{signal},async()=>{
  let accepted=0;
  const update=async(e:Entry,patch:Partial<Entry>)=>tx('readwrite',s=>{const r=s.get(e.key);r.onsuccess=()=>{const prior=r.result as Entry|undefined;if(!prior||prior.scope!==scope||prior.accepted||JSON.stringify(prior.proposal)!==JSON.stringify(e.proposal)){s.transaction.abort();return;}s.put({...prior,...patch});};return r;});
  for(const e of await listStaffProposals(scope)){
   signal.throwIfAborted();if(e.accepted)continue;
   // Strict FIFO: a conflicted or backed-off edit blocks later edits.
   if(!manual&&(e.blocked||Number(e.nextRetryAt??0)>Date.now()))break;
   await verify();signal.throwIfAborted();
   try{const receipt=await submit(structuredClone(e.proposal));signal.throwIfAborted();await verify();signal.throwIfAborted();if(receipt.accepted!==true||receipt.published!==false||receipt.id!==e.proposal.id)throw Error('Renewable receipt mismatch');await update(e,{accepted:true,published:false,attempts:0,nextRetryAt:0,blocked:false});accepted++;queueChanged();}
   catch(error){if(signal.aborted)throw error;await verify();const status=Number((error as {status?:number})?.status);const attempts=Math.min(20,(e.attempts??0)+1);const blocked=status>=400&&status<500&&status!==408&&status!==429||attempts>=6;await update(e,{attempts,blocked,nextRetryAt:Date.now()+Math.min(300000,30000*2**(attempts-1))});queueChanged();throw error;}
  }
  return accepted;
 });
}

/** Caller supplies authenticated and verified publication evidence; preserve drafts. */
export async function reconcileRenewableProposalQueue(scope:string,receipts:readonly {id:string;tag:string;fingerprint:string}[],verify:()=>Promise<void>,fingerprint:(proposal:StaffProposal)=>Promise<{tag:string;fingerprint:string}>,signal:AbortSignal){
 if(!scope.startsWith('renewable-proposals-v1:')||!navigator.locks||receipts.length>100)throw Error('Renewable acknowledgement unavailable');
 return navigator.locks.request('staff-proposals:'+scope,{signal},async()=>{
  const seen=new Set<string>();let count=0;
  for(const r of receipts){signal.throwIfAborted();if(seen.has(r.id))throw Error('Duplicate acknowledgement');seen.add(r.id);const e=(await listStaffProposals(scope)).find(e=>e.proposal.id===r.id);if(!e||!e.accepted)throw Error('Unknown accepted proposal');const expected=await fingerprint(e.proposal);if(expected.tag!==r.tag||expected.fingerprint!==r.fingerprint)throw Error('Publication fingerprint mismatch');if(e.published)continue;await verify();signal.throwIfAborted();
   await tx('readwrite',s=>{const req=s.get(e.key);req.onsuccess=()=>{const prior=req.result as Entry|undefined;if(!prior||prior.scope!==scope||!prior.accepted||JSON.stringify(prior.proposal)!==JSON.stringify(e.proposal)){s.transaction.abort();return;}s.put({...prior,published:true});};return req;});count++;queueChanged();
  }return count;
 });
}
