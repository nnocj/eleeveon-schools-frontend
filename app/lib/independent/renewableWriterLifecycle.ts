/** Explicit renewable writer enrollment/transfer. Never replace a credential or
 * force takeover. Local journals and publication checkpoints must be reconciled. */
import {apiClient} from '../api/apiClient';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {sameSummaryScope} from './renewableReadOnlySummary';
import {assertRenewableDatabaseTarget,openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import {catchUpRenewableOwner} from './renewableJournalCatchup';
import {readRenewablePublicationDraft} from './renewablePublication';
import {isEmptyRecoveryTarget} from './managedRecovery';
import {pendingJournals} from './driveOutbox';
import {writerCredential} from './journalWriter';
type Plan=ReturnType<typeof planRenewablePortal>;
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
export type WriterDestination={version:1;accountId:string;licenseId:string;subscriptionId:string;installationId:string;digest:string};
export function parseWriterDestination(raw:string,plan:Plan):WriterDestination{
 if(raw.length>2048)throw Error('Invalid destination');const d=JSON.parse(raw) as WriterDestination;
 if(!d||d.version!==1||d.accountId!==plan.membership.accountId||d.licenseId!==plan.licenseId||d.subscriptionId!==plan.subscriptionId||!id(d.installationId)||d.installationId===plan.installationId||!hash(d.digest))throw Error('Destination does not match this subscription');return d;
}
function guardOwner(plan:Plan,current:()=>boolean,signal:AbortSignal){signal.throwIfAborted();if(!current()||!navigator.onLine||!navigator.locks||plan.membership.role!=='super_admin'||!plan.membership.accountId||Date.now()>=plan.expiresAt*1000)throw Error('Online verified Owner required');}
async function ensureCredential(plan:Plan,signal:AbortSignal,current:()=>boolean){
 const account=plan.membership.accountId!;return navigator.locks.request('eleeveon-writer-registration:'+account,{signal},async()=>{
  guardOwner(plan,current,signal);const key='eleeveon-journal-writer-v1:'+account;
  if(localStorage.getItem(key)===null)localStorage.setItem(key,Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join(''));
  return writerCredential(account);
 });
}
export async function renewableWriterDestination(plan:Plan,signal:AbortSignal,current:()=>boolean):Promise<WriterDestination>{
 guardOwner(plan,current,signal);const credential=await ensureCredential(plan,signal,current);const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(credential))),b=>b.toString(16).padStart(2,'0')).join('');guardOwner(plan,current,signal);
 return {version:1,accountId:plan.membership.accountId!,licenseId:plan.licenseId,subscriptionId:plan.subscriptionId,installationId:plan.installationId,digest};
}
export async function changeRenewableWriter(plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,verify:()=>Promise<Plan>,current:()=>boolean,destination?:WriterDestination){
 const guard=()=>guardOwner(plan,current,signal);guard();assertRenewableDatabaseTarget(plan,selector,actualName);
 const accountId=plan.membership.accountId!,binding={licenseId:plan.licenseId,installationId:plan.installationId,membershipId:plan.membership.id,subscriptionId:plan.subscriptionId,periodId:plan.periodId};
 const fresh=async()=>{const p=await verify();guard();if(!sameSummaryScope(plan,p)||Date.now()>=p.expiresAt*1000)throw Error('Owner authorization changed');};
 const proof=async()=>{await fresh();const r=await apiClient<Record<string,unknown>>('/drive-connection/managed-recovery/renewable-verify',{method:'POST',body:binding,signal});await fresh();if(r.verified!==true||r.accountId!==accountId||r.userId!==plan.userId||Object.entries(binding).some(([k,v])=>r[k]!==v))throw Error('Owner proof mismatch');};
 const call=async(path:string,action:string,fields:Record<string,unknown>)=>{await fresh();const r=await apiClient<Record<string,unknown>>(path,{method:'POST',body:{...binding,action,...fields},signal,headers:{'Cache-Control':'no-store'}});await fresh();if(r.action!==action||r.accountId!==accountId||r.userId!==plan.userId||Object.entries(binding).some(([k,v])=>r[k]!==v)||!r.result||typeof r.result!=='object')throw Error('Writer response mismatch');return r.result as Record<string,unknown>;};
 const checkLocal=async()=>{guard();if(readRenewablePublicationDraft(plan)||(await pendingJournals(accountId)).length)throw Error('Unresolved local journal/publication');const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,indexedDB,true);try{if(await isEmptyRecoveryTarget(db))throw Error('Recover an existing school baseline before writer registration');const req=db.transaction('independentJournalQueue','readonly').objectStore('independentJournalQueue').count();const n=await new Promise<number>((ok,fail)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);});if(n)throw Error('Pending local journal');}finally{db.close();}guard();};
 return navigator.locks.request('renewable-owner-publication:'+accountId,{signal},async()=>{
  await proof();await checkLocal();await catchUpRenewableOwner(plan,selector,actualName,signal,current,proof,true);await checkLocal();
  const writerSecret=destination?writerCredential(accountId):await ensureCredential(plan,signal,current);
  let result:Record<string,unknown>;
  if(destination){const d=parseWriterDestination(JSON.stringify(destination),plan);const lease=await call('/drive-connection/staff-sync/renewable-owner-publication','claim',{writerSecret});if(!Number.isSafeInteger(lease.generation)||Number(lease.generation)<1||typeof lease.leaseExpiresAt!=='string'||Date.parse(lease.leaseExpiresAt)<=Date.now())throw Error('Writer lease unavailable');await checkLocal();result=await call('/drive-connection/staff-sync/renewable-writer','transfer',{writerSecret,generation:lease.generation,targetInstallationId:d.installationId,targetDigest:d.digest,queuesDrained:true});if(result.generation!==Number(lease.generation)+1)throw Error('Transfer generation mismatch');}
  else result=await call('/drive-connection/staff-sync/renewable-writer','register',{writerSecret,queuesDrained:true});
  if(result.registered!==true||!Number.isSafeInteger(result.generation)||Number(result.generation)<1)throw Error('Invalid writer result');return {generation:Number(result.generation),transferred:!!destination};
 });
}
