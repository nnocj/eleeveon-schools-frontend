/** An inactive, browser-local destination installation. This is NOT an
 * entitlement, a source write freeze, a PostgreSQL cutover or a portal DB.
 * Never create, upgrade or delete an operational namespace. */
import {INDEPENDENT_SCHEMA_STORES,INDEPENDENT_SCHEMA_VERSION} from '../db/schema/build-schema';
import {parseDexieIndexes} from '../db/core/indexes';
import {encodeIDB,decryptSchoolArchive,type EncryptedArchive} from '../independent/archive';
import {decodeIDB} from '../independent/restoreCodec';
import {verifyMigrationRehearsalStage,type MigrationStage,type SourceIdentity} from './packageMigration';
const CHECKPOINT='migrationDestinationCheckpointV1';
const version=INDEPENDENT_SCHEMA_VERSION*10;
const hex=(v:ArrayBuffer)=>Array.from(new Uint8Array(v),n=>n.toString(16).padStart(2,'0')).join('');
const canonical=(v:unknown):string=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical((v as Record<string,unknown>)[k])).join(',')+'}';
const digest=async(v:unknown)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(v))));
const req=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Destination request failed'));});
const done=(tx:IDBTransaction)=>new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Destination transaction cancelled'));tx.onerror=()=>reject(tx.error??Error('Destination transaction failed'));});
const stop=(tx:IDBTransaction)=>{try{tx.abort();}catch{}};
const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
/** Reopen an encrypted staging bundle from a prior session. Source authorization
 * is checked independently by the caller before and after decryption. */
export async function reopenMigrationStage(content:string,passphrase:string,identity:SourceIdentity){
 if(content.length>16*1024*1024||passphrase.length<12||passphrase.length>256)throw Error('Invalid encrypted migration file size or passphrase');
 const archive=await decryptSchoolArchive(JSON.parse(content) as EncryptedArchive,passphrase);
 if(archive.format!=='eleeveon-independent-snapshot'||archive.version!==1||archive.accountId!==identity.accountId||archive.database!=='eleeveon-migration-staging-not-a-workspace'||archive.indexedDBVersion!==1||archive.tables.length!==1)throw Error('Migration staging file required');
 const t=archive.tables[0];if(t.name!=='migrationStagingV1'||t.keyPath!=='id'||t.autoIncrement||t.rows.length!==1||t.rows[0].key!=='staging')throw Error('Invalid staging file envelope');
 const row=t.rows[0].value as {id?:unknown;accountId?:unknown;stage?:MigrationStage};if(!row||row.id!=='staging'||row.accountId!==identity.accountId||!row.stage)throw Error('Staging file account mismatch');
 return verifyMigrationRehearsalStage(row.stage,identity);
}
type Layout={name:string;keyPath:string|string[];autoIncrement:boolean;indexes:{name:string;keyPath:string|string[];unique:boolean;multiEntry:boolean}[]};
function layout(cloud:boolean):Layout[]{
 const tables=cloud?[{name:'SyncRecordDestination',keyPath:['accountId','tableName','localId'],autoIncrement:false,indexes:[]}]:Object.entries(INDEPENDENT_SCHEMA_STORES).map(([name,definition])=>{
  const [pk,...indexes]=parseDexieIndexes(definition);if(!pk||!pk.fields.length||pk.multiEntry||pk.compound&&pk.autoIncrement)throw Error('Unsupported destination primary key');
  const path=(i:typeof pk)=>i.compound?i.fields:i.fields[0];return {name,keyPath:path(pk),autoIncrement:pk.autoIncrement,indexes:indexes.map(i=>({name:i.compound?'['+i.fields.join('+')+']':i.fields[0],keyPath:path(i),unique:i.unique,multiEntry:i.multiEntry}))};
 });return [...tables,{name:CHECKPOINT,keyPath:'id',autoIncrement:false,indexes:[]}];
}
async function specification(stage:MigrationStage,identity:SourceIdentity){
 await verifyMigrationRehearsalStage(stage,identity);const cloud=stage.report.destination==='cloud';
 const identityDigest=await digest({identity,destination:stage.report.destination,candidateDigest:stage.report.candidateDigest,sourceDigest:stage.report.sourceDigest});
 const name='eleeveon-migration-inactive-v1-'+identityDigest;
 const schema=layout(cloud),records=new Map<string,unknown[]>(schema.filter(s=>s.name!==CHECKPOINT).map(s=>[s.name,[]]));
 for(const c of stage.candidate){const target=records.get(cloud?'SyncRecordDestination':c.table);if(!target)throw Error('Destination store unavailable');target.push(cloud?{accountId:identity.accountId,...c.cloudPush!}:await decodeIDB(c.value));}
 // Install verified binary media into actual destination-shaped stores only for
 // Independent. Cloud media remain preserved in the encrypted migration file.
 let mediaRows=0,independentRows=0;
 if(!cloud&&stage.preservedIndependent)for(const t of stage.preservedIndependent.tables){const target=records.get(t.name);if(!target)throw Error('Independent-only destination store unavailable');for(const r of t.rows){target.push(await decodeIDB(r.value));independentRows++;}}
 if(!cloud&&stage.preservedMedia)for(const t of stage.preservedMedia.tables){const target=records.get(t.name);if(!target)throw Error('Destination media store unavailable');for(const r of t.rows){target.push(await decodeIDB(r.value));mediaRows++;}}
 const checkpoint={id:'destination',kind:'inactive-migration-destination-v1',identityDigest,accountId:identity.accountId,destination:stage.report.destination,sourceDigest:stage.report.sourceDigest,candidateDigest:stage.report.candidateDigest,mappedRows:stage.candidate.length,mediaRows,independentRows,journalBaseline:stage.journalBaseline??null,activationAllowed:false};
 return {name,cloud,schema,records,checkpoint};
}
function inspectSchema(db:IDBDatabase,schema:Layout[]){
 if(db.version!==version||!same(Array.from(db.objectStoreNames).sort(),schema.map(s=>s.name).sort()))throw Error('Inactive destination schema differs');const tx=db.transaction(schema.map(s=>s.name),'readonly');
 for(const s of schema){const store=tx.objectStore(s.name);if(!same(store.keyPath,s.keyPath)||store.autoIncrement!==s.autoIncrement||!same(Array.from(store.indexNames).sort(),s.indexes.map(i=>i.name).sort()))throw Error('Destination store differs');for(const i of s.indexes){const ix=store.index(i.name);if(!same(ix.keyPath,i.keyPath)||ix.unique!==i.unique||ix.multiEntry!==i.multiEntry)throw Error('Destination index differs');}}
}
async function openDestination(name:string,schema:Layout[],guard:()=>void,signal:AbortSignal,factory:IDBFactory,allowCreate:boolean){
 if(typeof factory.databases!=='function')throw Error('Safe destination discovery unavailable');const known=(await factory.databases()).find(d=>d.name===name);guard();if(known&&known.version!==version)throw Error('Inactive destination version differs');if(!known&&!allowCreate)return null;
 return new Promise<IDBDatabase>((resolve,reject)=>{const r=factory.open(name,version);let stopped=false;const cancel=()=>fail(Error('Destination operation cancelled'));const fail=(e:unknown)=>{stopped=true;signal.removeEventListener('abort',cancel);try{r.transaction?.abort();}catch{}reject(e);};signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
  r.onupgradeneeded=e=>{try{guard();if(stopped||known||!allowCreate||e.oldVersion!==0||r.result.name!==name)throw Error('Destination upgrade prohibited');for(const s of schema){const st=r.result.createObjectStore(s.name,{keyPath:s.keyPath,autoIncrement:s.autoIncrement});for(const i of s.indexes)st.createIndex(i.name,i.keyPath,{unique:i.unique,multiEntry:i.multiEntry});}guard();}catch(e){fail(e);}};
  r.onerror=()=>fail(r.error??Error('Destination open failed'));r.onblocked=()=>fail(Error('Destination open blocked'));r.onsuccess=()=>{signal.removeEventListener('abort',cancel);try{guard();if(stopped||r.result.name!==name)throw Error('Destination open cancelled');inspectSchema(r.result,schema);r.result.onversionchange=()=>r.result.close();resolve(r.result);}catch(e){r.result.close();reject(e);}};
 });
}
async function readAll(db:IDBDatabase,stores:string[],signal:AbortSignal,guard:()=>void){
 const tx=db.transaction(stores,'readonly'),finished=done(tx),cancel=()=>stop(tx);void finished.catch(()=>{});signal.addEventListener('abort',cancel,{once:true});
 try{guard();const data=await new Promise<Map<string,unknown[]>>((resolve,reject)=>{let pending=stores.length,total=0;const rows=new Map<string,unknown[]>();const fail=(e:unknown)=>{reject(e);stop(tx);};tx.addEventListener?.('abort',()=>reject(tx.error??Error('Destination read cancelled')),{once:true});void finished.catch(reject);
  for(const n of stores){const c=tx.objectStore(n).count();c.onerror=()=>fail(c.error??Error('Destination count failed'));c.onsuccess=()=>{try{guard();total+=c.result;if(total>100001)throw Error('Inactive destination exceeds inspection limit');if(--pending===0){let left=stores.length;for(const table of stores){const r=tx.objectStore(table).getAll(undefined,100001);r.onerror=()=>fail(r.error??Error('Destination read failed'));r.onsuccess=()=>{try{guard();rows.set(table,r.result);if(--left===0)resolve(rows);}catch(e){fail(e);}};}}}catch(e){fail(e);}};}
 });await finished;guard();return data;}catch(e){stop(tx);await finished.catch(()=>{});throw e;}finally{signal.removeEventListener('abort',cancel);}
}
async function encodedSet(rows:unknown[]){return (await Promise.all(rows.map(async r=>canonical(await encodeIDB(r))))).sort();}
/** Actual durable, isolated destination record installation, followed by exact
 * verification of every store. An existing matching installation is read and
 * verified; no replacement is attempted on conflict. Source remains writable. */
export async function installInactiveMigrationDestination(stage:MigrationStage,identity:SourceIdentity,signal:AbortSignal,current:()=>boolean,factory:IDBFactory=indexedDB,locks:Pick<LockManager,'request'>=navigator.locks){
 const guard=()=>{signal.throwIfAborted();if(!current())throw Error('Migration authorization changed');};guard();const spec=await specification(stage,identity);guard();if(!locks)throw Error('Migration destination coordination unavailable');
 return locks.request(spec.name,{signal},async()=>{
  guard();const db=await openDestination(spec.name,spec.schema,guard,signal,factory,true);if(!db)throw Error('Inactive destination unavailable');
  try{
   const stores=spec.schema.map(s=>s.name);let data=await readAll(db,stores,signal,guard);const checkpoints=data.get(CHECKPOINT)!;const resumed=checkpoints.length>0;
   if(!resumed){if([...data.values()].some(r=>r.length))throw Error('Unexpected inactive destination records; do not overwrite');
    // Empty checks and all writes are in one readwrite transaction. Queue all
    // adds only after every store is confirmed empty in that same transaction.
    const tx=db.transaction(stores,'readwrite'),finished=done(tx),cancel=()=>stop(tx);void finished.catch(()=>{});signal.addEventListener('abort',cancel,{once:true});
    try{guard();let pending=stores.length;for(const name of stores){const r=tx.objectStore(name).count();r.onsuccess=()=>{try{guard();if(r.result!==0)throw Error('Inactive destination changed');if(--pending===0){for(const [table,rows] of spec.records)for(const value of rows)tx.objectStore(table).add(value);tx.objectStore(CHECKPOINT).add(spec.checkpoint);guard();}}catch{stop(tx);}};}await finished;guard();}catch(e){stop(tx);await finished.catch(()=>{});throw e;}finally{signal.removeEventListener('abort',cancel);}
    data=await readAll(db,stores,signal,guard);
   }
   if(data.get(CHECKPOINT)?.length!==1||!same(data.get(CHECKPOINT)![0],spec.checkpoint))throw Error('Inactive destination checkpoint mismatch');
   for(const [name,expected] of spec.records){guard();const actual=data.get(name);if(!actual||actual.length!==expected.length||!same(await encodedSet(actual),await encodedSet(expected)))throw Error('Inactive destination readback differs: '+name);}
   guard();return {destination:stage.report.destination,candidateDigest:stage.report.candidateDigest,verifiedRows:spec.checkpoint.mappedRows,verifiedMediaRows:spec.checkpoint.mediaRows,verifiedIndependentRows:spec.checkpoint.independentRows,stores:spec.records.size,resumed,activationAllowed:false as const,sourceStillWritable:true as const,engine:spec.cloud?'local-cloud-payload-staging' as const:'inactive-indexeddb-destination' as const};
  }finally{db.close();}
 });
}
/** Explicit cleanup only of the exact inactive staging namespace. Never deletes
 * a source or operational database, even if staging verification failed. */
export async function discardInactiveMigrationDestination(stage:MigrationStage,identity:SourceIdentity,signal:AbortSignal,current:()=>boolean,factory:IDBFactory=indexedDB,locks:Pick<LockManager,'request'>=navigator.locks){
 const guard=()=>{signal.throwIfAborted();if(!current())throw Error('Migration authorization changed');};guard();const spec=await specification(stage,identity);guard();if(!locks)throw Error('Migration coordination unavailable');return locks.request(spec.name,{signal},async()=>{
  const db=await openDestination(spec.name,spec.schema,guard,signal,factory,false);if(!db)return {discarded:false};try{const rows=await readAll(db,spec.schema.map(s=>s.name),signal,guard);const marker=rows.get(CHECKPOINT)!;if(marker.length!==1||!same(marker[0],spec.checkpoint)){if([...rows.values()].some(r=>r.length))throw Error('Unexpected staging checkpoint; manual review required');}}finally{db.close();}
  guard();await new Promise<void>((resolve,reject)=>{const r=factory.deleteDatabase(spec.name);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error??Error('Inactive destination cleanup failed'));r.onblocked=()=>reject(Error('Inactive destination cleanup blocked; close other migration tabs'));});return {discarded:true};
 });
}
