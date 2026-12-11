import {apiClient} from '../api/apiClient';
import {getSessionGeneration,isSessionGenerationCurrent} from '../auth/sessionGeneration';
import {getStoredActiveMembership} from '../auth/activeMembership';
import {getAccountId} from '../sync/syncConfig';
import {restoreVerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {revalidateIndependentIdentity} from '../auth/revalidateIndependentIdentity';
import {BASELINE_RECEIPTS, recoveryMarkerId, validateSnapshotJournalBaseline} from './snapshotJournalBaseline';
import {SCHOOL_STORES,SNAPSHOT_SCHOOL_STORES,ADDITIONAL_SNAPSHOT_STORES} from './accountScopedSnapshot';
import {decryptSchoolArchive,type EncryptedArchive} from './archive';
import {validateAccountBoundSnapshot} from './backupVerification';
import {assertDriveSnapshotIsolation} from './driveIsolation';
import {inspectMedia} from './mediaIntegrity';
import {decodeIDB} from './restoreCodec';
import {downloadDriveBackup,uploadEncryptedDriveBackup,type DriveBackup,type TransferOptions} from './googleDriveBackup';

export const managedRecoveryEnabled=(accountId:string)=>!!accountId&&process.env.NEXT_PUBLIC_ELEEVEON_MANAGED_RECOVERY_TEST_ACCOUNT===accountId;
const path='/drive-connection/managed-recovery';
const queueStores=['independentJournalQueue','independentAppliedJournals'];
const recoveryStores=(database:IDBDatabase)=>Array.from(database.objectStoreNames).filter(name=>SNAPSHOT_SCHOOL_STORES.has(name)||queueStores.includes(name));
function req<T>(r:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??new Error('Recovery database request failed'));});}
function complete(tx:IDBTransaction):Promise<void>{return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error('Recovery transaction aborted'));tx.onerror=()=>reject(tx.error??new Error('Recovery transaction failed'));});}
function guard(accountId:string,signal:AbortSignal|undefined,generation:number){signal?.throwIfAborted();if(!managedRecoveryEnabled(accountId)||!isSessionGenerationCurrent(generation)||getAccountId()!==accountId||!['owner','super_admin'].includes(String(getStoredActiveMembership()?.role))||getStoredActiveMembership()?.accountId!==accountId)throw new Error('Recovery session changed');}
export async function verifyManagedBackupOwner(accountId:string,signal:AbortSignal|undefined,generation:number){
 guard(accountId,signal,generation);
 const identity=await restoreVerifiedIndependentIdentity();
 if(!identity||identity.accountId!==accountId||identity.grant.role!=='owner'||identity.membership.id!==getStoredActiveMembership()?.id)throw new Error('Online verified Independent Owner required');
 const validation=await revalidateIndependentIdentity(identity);
 guard(accountId,signal,generation);
 if(validation==='offline')throw Error('Online verification temporarily unavailable');
 if(validation!=='verified')throw Error('Online verified Independent Owner required');
}
export async function managedRecoveryKey(accountId:string,create:boolean,signal?:AbortSignal){const r=await apiClient<{accountId:string;secret:string}>(path+'/key',{method:create?'POST':'GET',signal});if(r.accountId!==accountId||!/^[a-f0-9]{64}$/.test(r.secret))throw new Error('Invalid managed recovery key binding');return r.secret;}
export async function createManagedDriveBackup(databaseName:string,accountId:string,options:TransferOptions={}){
 const generation=getSessionGeneration();
 const run=async()=>{await verifyManagedBackupOwner(accountId,options.signal,generation);
 const passphrase=await managedRecoveryKey(accountId,true,options.signal);guard(accountId,options.signal,generation);
 const result=await uploadEncryptedDriveBackup({databaseName,accountId,passphrase,managed:true,...options});guard(accountId,options.signal,generation);return result;};
 if(!navigator.locks)throw Error('Web Locks required for managed backup coordination');
 return navigator.locks.request('eleeveon-managed-backup:'+accountId,{signal:options.signal},()=>
  navigator.locks.request('eleeveon-authoritative-commit:'+accountId,{signal:options.signal},()=>
   navigator.locks.request('eleeveon-drive-outbox:'+accountId,{signal:options.signal},run)));
}
export async function isEmptyRecoveryTarget(database:IDBDatabase){
 const names=recoveryStores(database);if(!names.some(n=>SNAPSHOT_SCHOOL_STORES.has(n)))throw new Error('No recognized school stores');
 const tx=database.transaction(names,'readonly');const done=complete(tx);
 const [counts]=await Promise.all([Promise.all(names.map(n=>req(tx.objectStore(n).count()))),done]);return counts.every(c=>c===0);
}
export type ManagedRecoveryResult={state:'existing'|'restored'|'no-managed-backup'|'drive-disconnected';inserted?:number;legacyCoverage?:boolean;missingMedia?:number};
/** Fresh installation only. Restore exact baseline receipts atomically; never infer from timestamps. */
export async function recoverManagedWorkspace(database:IDBDatabase,accountId:string,signal:AbortSignal):Promise<ManagedRecoveryResult>{
 const generation=getSessionGeneration();guard(accountId,signal,generation);
 if(!database.name.startsWith('EleeveonIndependentDB'))throw new Error('Independent database required');
 if(!await isEmptyRecoveryTarget(database))return {state:'existing'};
 await verifyManagedBackupOwner(accountId,signal,generation);
 const latest=await apiClient<{accountId:string;connected:boolean;file:DriveBackup|null}>(path+'/latest',{signal});guard(accountId,signal,generation);
 if(latest.accountId!==accountId||typeof latest.connected!=='boolean')throw new Error('Recovery account mismatch');
 if(!latest.connected)return {state:'drive-disconnected'};
 if(!latest.file)return {state:'no-managed-backup'};
 const passphrase=await managedRecoveryKey(accountId,false,signal);guard(accountId,signal,generation);
 const encrypted=await downloadDriveBackup(latest.file.id,{signal});guard(accountId,signal,generation);
 if(encrypted.length>250_000_000)throw new Error('Managed recovery archive exceeds limit');
 const snapshot=await decryptSchoolArchive(JSON.parse(encrypted) as EncryptedArchive,passphrase);
 return installManagedOwnerSnapshot(database,accountId,snapshot,signal,()=>guard(accountId,signal,generation),()=>verifyManagedBackupOwner(accountId,signal,generation));
}
/** Shared empty-target snapshot installer. Callers must establish their own
 * verified online Owner authorization and supply a current session guard. */
export async function installManagedOwnerSnapshot(database:IDBDatabase,accountId:string,snapshot:import('./archive').SchoolArchive,signal:AbortSignal,guard:()=>void,verify:()=>Promise<void>):Promise<ManagedRecoveryResult>{
 guard();
 const info=validateAccountBoundSnapshot(snapshot,database.name,accountId);assertDriveSnapshotIsolation(snapshot,accountId);
 if(!info.records||snapshot.indexedDBVersion!==database.version||snapshot.tables.some(t=>!SNAPSHOT_SCHOOL_STORES.has(t.name)))throw new Error('Incompatible or empty managed recovery archive');
 const names=recoveryStores(database);
 const baseline=snapshot.journalBaseline===undefined?undefined:validateSnapshotJournalBaseline(snapshot.journalBaseline,accountId);
 if(baseline&&!names.includes(BASELINE_RECEIPTS))throw Error('Journal baseline store missing');
 const archivedNames=new Set(snapshot.tables.map(t=>t.name));
 const extraNames=names.filter(n=>ADDITIONAL_SNAPSHOT_STORES.has(n));
 const includedExtras=extraNames.filter(n=>archivedNames.has(n));
 const legacyCoverage=extraNames.length>0&&includedExtras.length===0;
 if(names.some(n=>SCHOOL_STORES.has(n)&&!archivedNames.has(n))||(!legacyCoverage&&includedExtras.length!==extraNames.length)||snapshot.tables.some(t=>!names.includes(t.name)))throw new Error('Managed recovery store coverage differs');
 const media=await inspectMedia(snapshot);if(media.corrupted)throw new Error('Corrupted backup media');
 const prepared=await Promise.all(snapshot.tables.map(async t=>({...t,rows:await Promise.all(t.rows.map(async r=>({key:await decodeIDB(r.key),value:await decodeIDB(r.value)})))})));
 await verify();guard();
 const tx=database.transaction(names,'readwrite');const done=complete(tx);void done.catch(()=>{});
 const abort=()=>{try{tx.abort();}catch{/* already finished */}};signal.addEventListener('abort',abort,{once:true});
 try{
  for(const name of names){guard();if(await req(tx.objectStore(name).count())!==0)throw new Error('Local records appeared during recovery; no overwrite');}
  for(const t of prepared){guard();const store=tx.objectStore(t.name);if(JSON.stringify(store.keyPath)!==JSON.stringify(t.keyPath)||store.autoIncrement!==t.autoIncrement)throw new Error('Recovery store schema differs');
   for(const row of t.rows){guard();if(store.keyPath===null)await req(store.add(row.value,row.key as IDBValidKey));else await req(store.add(row.value));}
  }
  if(baseline){const store=tx.objectStore(BASELINE_RECEIPTS);if(store.keyPath!=='id'||store.autoIncrement)throw Error('Journal receipt schema differs');
   for(const row of baseline.receipts){guard();await req(store.add(row));}
   // Marker is transactional with the data and survives browser closure during catch-up.
   await req(store.add({id:recoveryMarkerId(accountId),accountId,createdAt:snapshot.createdAt,kind:'managed-recovery-pending'}));
  }
  guard();await done;
 }catch(e){abort();await done.catch(()=>{});throw e;}finally{signal.removeEventListener('abort',abort);}
 return {state:'restored',inserted:info.records,...(legacyCoverage?{legacyCoverage:true}:{}),...(media.missing?{missingMedia:media.missing}:{})};
}
