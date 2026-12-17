import type {Outbox,OutboxStore} from './financeAssessmentOutbox';
/** Separate preview-only local storage. Never modifies EleeveonDB or Independent.
 * No fallback to localStorage; a failed transaction is never reported as saved. */
export const PREVIEW_OUTBOX_DB='EleeveonFinanceAssessmentPreviewOutbox_v1';
const STORE='scopes';
export function indexedScoreOutbox(factory:IDBFactory=indexedDB):OutboxStore {
 function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=factory.open(PREVIEW_OUTBOX_DB,1);let blocked=false;r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE);};r.onblocked=()=>{blocked=true;reject(Error('Preview outbox blocked by another tab'));};r.onerror=()=>reject(r.error??Error('Preview outbox unavailable'));r.onsuccess=()=>{if(blocked){r.result.close();return;}r.result.onversionchange=()=>r.result.close();resolve(r.result);};});}
 return {async mutate<T>(key:string,update:(previous:Outbox|undefined)=>{next:Outbox;result:T}){const db=await open();try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');const store=tx.objectStore(STORE);let result:T;let failure:unknown;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(failure??tx.error??Error('Outbox transaction aborted'));tx.onerror=()=>{/* onabort reports error */};const req=store.get(key);req.onsuccess=()=>{try{const updated=update(req.result as Outbox|undefined);result=updated.result;store.put(updated.next,key);}catch(error){failure=error;tx.abort();}};});}finally{db.close();}}};
}
