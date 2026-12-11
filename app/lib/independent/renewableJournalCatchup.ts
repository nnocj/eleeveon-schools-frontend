import Dexie from 'dexie';
import {apiClient} from '../api/apiClient';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {assertRenewableDatabaseTarget,openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import {BASELINE_RECEIPTS,BASELINE_QUEUE,recoveryMarkerId} from './snapshotJournalBaseline';
import {runJournalCycle} from './runJournalCycle';
import {importJournalKey} from './journalAudit';
import {pendingJournals} from './driveOutbox';
import type {RecoveryJournalReader} from './applyIncomingJournal';
type Plan=ReturnType<typeof planRenewablePortal>;
type Reader=RecoveryJournalReader & {loadKey:()=>Promise<CryptoKey>};
/** All provider responses must bind to the same verified session, not just an account. */
export function createRenewableJournalReader(plan:Plan,signal:AbortSignal,guard:()=>void,verify:()=>Promise<void>):Reader {
 const body={licenseId:plan.licenseId,installationId:plan.installationId,membershipId:plan.membership.id,subscriptionId:plan.subscriptionId,periodId:plan.periodId};
 const accountId=plan.membership.accountId!;
 const read=async<T>(action:'list'|'get'|'key',extra:Record<string,string>={}):Promise<T>=>{
  guard();const response=await apiClient<Record<string,unknown>>('/drive-connection/managed-recovery/renewable-journal',{method:'POST',body:{...body,action,...extra},signal,headers:{'Cache-Control':'no-store'}});guard();
  if(!response||response.action!==action||response.accountId!==accountId||response.userId!==plan.userId||Object.entries(body).some(([k,v])=>response[k]!==v)||!response.result||typeof response.result!=='object')throw Error('Renewable journal response binding mismatch');
  return response.result as T;
 };
 return {databaseName:plan.databaseName,accountId,guard,verify,provider:{list:async page=>{const result=await read<Awaited<ReturnType<Reader['provider']['list']>>>('list',page?{page}:{});if(!Array.isArray(result.files)||result.files.length>100||result.nextPageToken!==undefined&&(typeof result.nextPageToken!=='string'||!result.nextPageToken||result.nextPageToken.length>2048))throw Error('Invalid journal listing');return result;},get:async fileId=>{const result=await read<{encrypted:string;digest:string}>('get',{fileId});if(typeof result.encrypted!=='string'||result.encrypted.length>1000000||typeof result.digest!=='string'||!/^[a-f0-9]{64}$/.test(result.digest))throw Error('Invalid journal object');return result;}},loadKey:async()=>{const result=await read<{secret:string}>('key');const key=await importJournalKey(result.secret);guard();return key;}};
}
/** Resume a restored Owner snapshot only. No writer claim, upload, or key enrollment. */
export async function finishRenewableJournalRecovery(db:Dexie,plan:Plan,reader:Reader,signal:AbortSignal,continuous=false){
 const guard=()=>{signal.throwIfAborted();reader.guard();if(!db.isOpen()||Date.now()>=plan.expiresAt*1000)throw Error('Recovery authorization changed');};
 guard();const accountId=plan.membership.accountId!;
 if(plan.membership.role!=='super_admin'||!accountId||db.name!==plan.databaseName||db.name!==reader.databaseName||reader.accountId!==accountId||db.verno!==1||!navigator.locks)throw Error('Verified Owner recovery database required');
 return navigator.locks.request('eleeveon-renewable-recovery:'+accountId,async()=>{
  guard();await reader.verify();guard();
  const receipts=db.table(BASELINE_RECEIPTS),queue=db.table(BASELINE_QUEUE),id=recoveryMarkerId(accountId);
  const marker=await receipts.get(id);guard();if(!marker&&!continuous)return {state:'no-pending-recovery' as const};
  if(marker&&(marker.accountId!==accountId||marker.kind!=='managed-recovery-pending'||typeof marker.createdAt!=='string'||!Number.isFinite(Date.parse(marker.createdAt))))throw Error('Invalid recovery checkpoint');
  if(await queue.count()||(await pendingJournals(accountId)).length)throw Error('Pending local changes must be reconciled first');
  const result=await runJournalCycle(db,accountId,signal,{pullOnly:true,recovery:reader});guard();
  await reader.verify();guard();if((await pendingJournals(accountId)).length)throw Error('Pending local changes must be reconciled first');
  await db.transaction('rw',[receipts,queue],async()=>{
   guard();if(await queue.count())throw Error('Local changes appeared during recovery');
   const latest=await receipts.get(id);if(marker?(!latest||latest.accountId!==accountId||latest.kind!==marker.kind||latest.createdAt!==marker.createdAt):!!latest)throw Error('Recovery checkpoint changed');
   guard();if(marker)await receipts.delete(id);guard();
  });
  return {state:marker?'completed' as const:'refreshed' as const,...result};
 });
}
export async function catchUpRenewableOwner(plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,verify:()=>Promise<void>,continuous=false){
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Recovery authorization changed');};
 guard();assertRenewableDatabaseTarget(plan,selector,actualName);if(plan.membership.role!=='super_admin')throw Error('Owner recovery required');
 await verify();guard();
 // Keep a native handle open while Dexie opens in existing-schema discovery mode.
 // No schema registration, upgrade, or missing database creation here.
 const native=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,indexedDB,true);
 const db=new Dexie(plan.databaseName,{autoOpen:false});
 let changed=false;native.onversionchange=()=>{changed=true;};
 try{await db.open();guard();if(changed||db.verno!==1)throw Error('Recovery database schema changed');
  const reader=createRenewableJournalReader(plan,signal,()=>{guard();if(changed)throw Error('Recovery database schema changed');},verify);
  return await finishRenewableJournalRecovery(db,plan,reader,signal,continuous);
 }finally{db.close();native.close();}
}
