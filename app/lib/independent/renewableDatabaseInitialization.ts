/** Create only the existing Independent baseline, never upgrade an existing DB. */
import {INDEPENDENT_SCHEMA_STORES,INDEPENDENT_SCHEMA_VERSION} from '../db/schema/build-schema';
import {parseDexieIndexes} from '../db/core/indexes';
import {staffRecoverySuffix} from './staffRecoveryScope';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
type Plan=ReturnType<typeof planRenewablePortal>;
export const NATIVE_BASELINE_VERSION=INDEPENDENT_SCHEMA_VERSION*10;
function layout(){
 return Object.entries(INDEPENDENT_SCHEMA_STORES).map(([name,definition])=>{
  const [primary,...rest]=parseDexieIndexes(definition);
  if(!primary||!primary.fields.length||primary.fields.some(x=>!x)||primary.multiEntry||primary.compound&&primary.autoIncrement)throw Error('Unsupported baseline primary key');
  const keyPath=(i:typeof primary)=>i.compound?i.fields:i.fields[0];
  const indexes=rest.map(i=>{if(i.autoIncrement||i.fields.some(x=>!x)||i.compound&&i.multiEntry)throw Error('Unsupported baseline index');return {name:i.compound?'['+i.fields.join('+')+']':i.fields[0],keyPath:keyPath(i),unique:i.unique,multiEntry:i.multiEntry};});
  if(new Set(indexes.map(i=>i.name)).size!==indexes.length)throw Error('Duplicate baseline index');
  return {name,keyPath:keyPath(primary),autoIncrement:primary.autoIncrement,indexes};
 });
}
export function assertRenewableDatabaseTarget(plan:Plan,selector:string|null,actualName:string){
 const base=`EleeveonIndependentDB_${plan.licenseId}_baseline_v1`;
 const role=plan.membership.role;
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(plan.licenseId)||!plan.membership.accountId||!['super_admin','teacher','branch_admin'].includes(role)||selector!==plan.licenseId||actualName!==plan.databaseName||plan.databaseName!==(role==='super_admin'?base:base+staffRecoverySuffix(plan.membership)))throw Error('Renewable database selection mismatch');
}
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** Inspect all declared stores and indexes, including local-only and journal stores. */
export function assertRenewableBaselineSchema(db:IDBDatabase){
 const schema=layout();if(db.version!==NATIVE_BASELINE_VERSION||!equal(Array.from(db.objectStoreNames).sort(),schema.map(s=>s.name).sort()))throw Error('Existing database schema differs; no upgrade permitted');
 const tx=db.transaction(schema.map(s=>s.name),'readonly');
 for(const s of schema){const store=tx.objectStore(s.name);
  if(!equal(store.keyPath,s.keyPath)||store.autoIncrement!==s.autoIncrement||!equal(Array.from(store.indexNames).sort(),s.indexes.map(i=>i.name).sort()))throw Error('Existing store schema differs');
  for(const i of s.indexes){const ix=store.index(i.name);if(!equal(ix.keyPath,i.keyPath)||ix.unique!==i.unique||ix.multiEntry!==i.multiEntry)throw Error('Existing index schema differs');}
 }
}
/** No database reset/delete, no migration of a prior version. The creation
 * transaction is aborted if another schema already exists or scope changes.
 * An empty newly created schema may survive a subsequent failed data restore. */
export async function openRenewableRecoveryDatabase(plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,factory:IDBFactory=indexedDB,existingOnly=false):Promise<IDBDatabase>{
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Renewable recovery authorization changed');};
 guard();assertRenewableDatabaseTarget(plan,selector,actualName);
 return openBaselineDatabase(plan.databaseName,signal,guard,factory,existingOnly);
}
/** Existing Owner namespace only; caller supplies a fresh online recovery guard.
 * No license claims are manufactured and no schema may be created. */
export async function openExistingExpiredOwnerDatabase(licenseId:string,databaseName:string,signal:AbortSignal,guard:()=>void,factory:IDBFactory=indexedDB){
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(licenseId)||databaseName!==`EleeveonIndependentDB_${licenseId}_baseline_v1`)throw Error('Owner recovery namespace mismatch');
 guard();return openBaselineDatabase(databaseName,signal,guard,factory,true);
}
async function openBaselineDatabase(databaseName:string,signal:AbortSignal,guard:()=>void,factory:IDBFactory,existingOnly:boolean):Promise<IDBDatabase>{
 const schema=layout();
 if(typeof factory.databases!=='function')throw Error('Safe database discovery unavailable');
 const known=(await factory.databases()).find(d=>d.name===databaseName);guard();
 if(existingOnly&&!known)throw Error('Existing recovery database required');
 if(known&&known.version!==NATIVE_BASELINE_VERSION)throw Error('Existing database version differs; no upgrade permitted');
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const open=factory.open(databaseName,NATIVE_BASELINE_VERSION);let stopped=false;
  const fail=(e:unknown)=>{stopped=true;try{open.transaction?.abort();}catch{}signal.removeEventListener('abort',cancel);reject(e);};
  const cancel=()=>fail(Error('Renewable database initialization cancelled'));
  signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
  open.onupgradeneeded=e=>{try{guard();if(stopped||existingOnly||known||e.oldVersion!==0||!open.transaction)throw Error('Existing database upgrade prohibited');for(const s of schema){guard();const store=open.result.createObjectStore(s.name,{keyPath:s.keyPath,autoIncrement:s.autoIncrement});for(const i of s.indexes)store.createIndex(i.name,i.keyPath,{unique:i.unique,multiEntry:i.multiEntry});}guard();}catch(e){fail(e);}};
  open.onerror=()=>fail(open.error??Error('Renewable database open failed'));open.onblocked=()=>fail(Error('Renewable database open blocked'));
  open.onsuccess=()=>{signal.removeEventListener('abort',cancel);try{guard();if(stopped)throw Error('Renewable database open cancelled');resolve(open.result);}catch(e){open.result.close();reject(e);}};
 });
 try{guard();if(db.name!==databaseName)throw Error('Renewable database selection mismatch');assertRenewableBaselineSchema(db);db.onversionchange=()=>db.close();return db;}catch(e){db.close();throw e;}
}
