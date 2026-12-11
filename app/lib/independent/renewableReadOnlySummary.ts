/** Narrow read-only renewable pilot. Does not use the shared Dexie singleton,
 * initialize a database, or authorize any mutation. Only Owner local data is
 * read here; staff previews must be projected on the server. */
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
type Plan=ReturnType<typeof planRenewablePortal>;
export type SchoolSummary={schools:number;branches:number;classes:number;students:number;subjects:number;attendance:number|null;results:number|null};
const core=['schools','branches','classes','students','subjects'] as const;
const bounded=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0&&Number(v)<=100000;
export function validateRenewableSummary(value:unknown,features:Plan['features']):SchoolSummary{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid workspace summary');
 const v=value as Record<string,unknown>;
 if(Object.keys(v).length!==7||!core.every(k=>bounded(v[k]))||!(features.attendance?bounded(v.attendance):v.attendance===null)||!(features.reports?bounded(v.results):v.results===null))throw Error('Invalid workspace summary');
 return {schools:v.schools as number,branches:v.branches as number,classes:v.classes as number,students:v.students as number,subjects:v.subjects as number,attendance:v.attendance as number|null,results:v.results as number|null};
}
export function sameSummaryScope(a:Plan,b:Plan){return a.licenseId===b.licenseId&&a.databaseName===b.databaseName&&a.subscriptionId===b.subscriptionId&&a.periodId===b.periodId&&a.userId===b.userId&&a.installationId===b.installationId&&a.membership.accountId===b.membership.accountId&&a.membership.id===b.membership.id&&a.membership.role===b.membership.role&&a.membership.schoolId===b.membership.schoolId&&a.membership.branchId===b.membership.branchId&&a.membership.teacherId===b.membership.teacherId&&a.features.reports===b.features.reports&&a.features.attendance===b.features.attendance&&a.features.communications===b.features.communications;}
export function summaryRowIsLive(value:unknown,key:IDBValidKey,accountId:string){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid local school record');
 const r=value as Record<string,unknown>;
 if(r.accountId!==accountId||typeof r.id!=='string'||r.id!==key||typeof r.isDeleted!=='boolean')throw Error('Local database account or record mismatch');
 return !r.isDeleted&&r.active!==false&&!['inactive','deleted','archived','suspended','revoked'].includes(String(r.status??'').toLowerCase());
}
export async function readOwnerRenewableSummary(plan:Plan,selector:string|null,actualDatabaseName:string,signal:AbortSignal,current:()=>boolean,factory:IDBFactory=indexedDB):Promise<SchoolSummary|null>{
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Workspace authorization changed');};
 guard();if(plan.membership.role!=='super_admin'||selector!==plan.licenseId||actualDatabaseName!==plan.databaseName||plan.databaseName!==`EleeveonIndependentDB_${plan.licenseId}_baseline_v1`||!plan.membership.accountId)throw Error('Owner database selection mismatch');
 if(typeof factory.databases!=='function')throw Error('Safe database discovery unavailable');
 const known=await factory.databases();guard();if(!known.some(d=>d.name===plan.databaseName))return null;
 const database=await new Promise<IDBDatabase>((resolve,reject)=>{
  const req=factory.open(plan.databaseName);let stopped=false;
  const fail=(e:unknown)=>{stopped=true;signal.removeEventListener('abort',cancel);reject(e);};
  const cancel=()=>fail(Error('Workspace inspection cancelled'));
  signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
  req.onupgradeneeded=()=>{req.transaction?.abort();fail(Error('Database creation or upgrade prohibited'));};
  req.onerror=()=>fail(Error('Database could not be opened'));req.onblocked=()=>fail(Error('Database inspection blocked'));
  req.onsuccess=()=>{signal.removeEventListener('abort',cancel);if(stopped||signal.aborted){req.result.close();reject(Error('Workspace inspection cancelled'));return;}resolve(req.result);};
 });
 try{
  guard();if(database.name!==plan.databaseName)throw Error('Database selection mismatch');
  const stores=[...core,...(plan.features.attendance?['attendance']:[]),...(plan.features.reports?['computedResults']:[])];
  if(stores.some(n=>!database.objectStoreNames.contains(n)))throw Error('School database schema incomplete');
  const tx=database.transaction(stores,'readonly');
  const abort=()=>{try{tx.abort();}catch{}};signal.addEventListener('abort',abort,{once:true});
  const done=new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(Error('School inspection aborted'));tx.onerror=()=>reject(Error('School inspection failed'));});void done.catch(()=>{});
  let scanned=0;
  try{
   const counts=await Promise.all(stores.map(name=>new Promise<number>((resolve,reject)=>{
    let live=0;const store=tx.objectStore(name);if(store.keyPath!=='id'||store.autoIncrement){reject(Error('Unexpected school store schema'));return;}
    const req=store.openCursor();req.onerror=()=>reject(Error('School inspection failed'));
    req.onsuccess=()=>{try{guard();const cursor=req.result;if(!cursor){resolve(live);return;}if(++scanned>100000)throw Error('School summary scan limit reached');if(summaryRowIsLive(cursor.value,cursor.primaryKey,plan.membership.accountId!))live++;cursor.continue();}catch(e){reject(e);abort();}};
   })));
   await done;guard();const by=Object.fromEntries(stores.map((name,i)=>[name,counts[i]]));return validateRenewableSummary({...Object.fromEntries(core.map(k=>[k,by[k]])),attendance:plan.features.attendance?by.attendance:null,results:plan.features.reports?by.computedResults:null},plan.features);
  }catch(e){abort();await done.catch(()=>{});throw e;}finally{signal.removeEventListener('abort',abort);}
 }finally{database.close();}
}
