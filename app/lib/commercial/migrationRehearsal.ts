import {DOMAIN_STORES} from '../db/modules';
import {parseDexieIndexes} from '../db/core/indexes';
import {MIGRATION_TABLES,verifyMigrationRehearsalStage,type MigrationStage,type SourceIdentity} from './packageMigration';
/** Never use an operational database name. All school-data insertions occur in
 * ONE transaction which is deliberately aborted after exact readback. A crash
 * before cleanup can leave an empty temporary schema, not committed records. */
export async function rehearsePackageMigration(stage:MigrationStage,identity:SourceIdentity,signal:AbortSignal,current:()=>boolean,factory:IDBFactory=indexedDB){
 const guard=()=>{signal.throwIfAborted();if(!current())throw Error('Migration rehearsal authorization changed');};
 guard();await verifyMigrationRehearsalStage(stage,identity);guard();
 const name='eleeveon-migration-rehearsal-'+crypto.randomUUID();
 const cloud=stage.report.destination==='cloud',tables=cloud?['SyncRecordRehearsal']:[...MIGRATION_TABLES];
 const expected=new Map<string,Record<string,unknown>[]>(tables.map(t=>[t,[]]));
 for(const c of stage.candidate){const list=expected.get(cloud?'SyncRecordRehearsal':c.table);if(!list)throw Error('Invalid rehearsal store');list.push(cloud?{accountId:identity.accountId,...c.cloudPush!}:c.value);}
 let created=false,db:IDBDatabase|undefined;
 const cleanup=()=>new Promise<void>((resolve,reject)=>{if(!created){resolve();return;}const req=factory.deleteDatabase(name);req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error??Error('Temporary schema cleanup failed'));req.onblocked=()=>reject(Error('Temporary schema cleanup blocked'));});
 try{
  db=await new Promise<IDBDatabase>((resolve,reject)=>{
   const req=factory.open(name,1);let cancelled=false;
   const fail=(e:unknown)=>{cancelled=true;try{req.transaction?.abort();}catch{}signal.removeEventListener('abort',cancel);reject(e);};
   const cancel=()=>fail(Error('Migration rehearsal cancelled'));signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
   req.onupgradeneeded=e=>{try{guard();if(cancelled||e.oldVersion!==0||req.result.name!==name)throw Error('Existing database must never be used');created=true;if(cloud){req.result.createObjectStore(tables[0],{keyPath:['accountId','tableName','localId']});}else for(const t of tables){const [pk,...indexes]=parseDexieIndexes(DOMAIN_STORES[t]);if(pk?.fields.length!==1||pk.fields[0]!=='id'||pk.autoIncrement)throw Error('Unsupported rehearsal primary key');const store=req.result.createObjectStore(t,{keyPath:'id'});for(const ix of indexes){if(ix.autoIncrement||!ix.fields.length)throw Error('Invalid rehearsal index');store.createIndex(ix.compound?'['+ix.fields.join('+')+']':ix.fields[0],ix.compound?ix.fields:ix.fields[0],{unique:ix.unique,multiEntry:ix.multiEntry});}}guard();}catch(e){fail(e);}};
   req.onerror=()=>fail(req.error??Error('Temporary schema open failed'));req.onblocked=()=>fail(Error('Temporary schema open blocked'));
   req.onsuccess=()=>{signal.removeEventListener('abort',cancel);try{guard();if(cancelled||!created||req.result.name!==name)throw Error('Temporary schema creation cancelled');resolve(req.result);}catch(e){req.result.close();reject(e);if(created)void cleanup().catch(()=>{});}};
  });
  guard();const connection=db;connection.onversionchange=()=>connection.close();
  const readback=await new Promise<number>((resolve,reject)=>{
   const tx=connection.transaction(tables,'readwrite');let intentional=false,problem:unknown,remaining=tables.length,rows=0;
   const abort=(e:unknown)=>{problem=e;try{tx.abort();}catch{};};const cancel=()=>abort(Error('Migration rehearsal cancelled'));signal.addEventListener('abort',cancel,{once:true});
   const done=()=>signal.removeEventListener('abort',cancel);
   tx.onabort=()=>{done();if(intentional&&!problem&&!tx.error){try{guard();resolve(rows);}catch(e){reject(e);}}else reject(problem??tx.error??Error('Migration rehearsal rolled back'));};
   tx.oncomplete=()=>{done();reject(Error('Unexpected rehearsal commit; temporary schema must be removed'));};
   const sort=(xs:Record<string,unknown>[])=>xs.map(x=>JSON.stringify(x)).sort();
   try{guard();for(const t of tables){const store=tx.objectStore(t);for(const value of expected.get(t)!)store.add(value);const req=store.getAll();req.onsuccess=()=>{try{guard();if(JSON.stringify(sort(req.result))!==JSON.stringify(sort(expected.get(t)!)))throw Error('Rehearsal record readback differs');rows+=req.result.length;if(--remaining===0){intentional=true;tx.abort();}}catch(e){abort(e);}};}}catch(e){abort(e);}
  });
  guard();if(readback!==stage.report.stagedRows)throw Error('Rehearsal count differs');
  // Confirm no school rows survived the deliberate rollback.
  await new Promise<void>((resolve,reject)=>{const tx=connection.transaction(tables,'readonly');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Rollback verification failed'));for(const t of tables){const r=tx.objectStore(t).count();r.onsuccess=()=>{if(r.result!==0)tx.abort();};}});
  guard();return {verifiedRows:readback,stores:tables.length,destination:stage.report.destination,candidateDigest:stage.report.candidateDigest,rolledBack:true as const,activationAllowed:false as const,engine:cloud?'indexeddb-cloud-shape-rehearsal' as const:'indexeddb-destination-index-rehearsal' as const};
 }finally{db?.close();await cleanup();}
}
