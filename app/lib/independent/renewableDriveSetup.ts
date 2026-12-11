/** Renewable setup and first-backup retry; no access to ordinary portal writes. */
import {INDEPENDENT_SCHEMA_STORES} from '../db/schema/build-schema';
import {apiClient} from '../api/apiClient';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {sameSummaryScope} from './renewableReadOnlySummary';
import {assertRenewableDatabaseTarget,openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import {captureAccountScopedSchoolBackup,SNAPSHOT_SCHOOL_STORES} from './accountScopedSnapshot';
import {encryptSchoolArchive,decryptSchoolArchive,type EncryptedArchive} from './archive';
import {validateAccountBoundSnapshot} from './backupVerification';
import {assertDriveSnapshotIsolation} from './driveIsolation';
import {writerCredential} from './journalWriter';
import {pendingJournals} from './driveOutbox';
import {readRenewablePublicationDraft} from './renewablePublication';
type Plan=ReturnType<typeof planRenewablePortal>;
type SetupAction='status'|'begin'|'complete'|'keys'|'consent'|'assignments'|'initial-status'|'recurring-status';
const limit=1200000;
const initialStores=new Set([...SNAPSHOT_SCHOOL_STORES].filter(n=>Object.hasOwn(INDEPENDENT_SCHEMA_STORES,n)));
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const binding=(p:Plan)=>({licenseId:p.licenseId,installationId:p.installationId,membershipId:p.membership.id,subscriptionId:p.subscriptionId,periodId:p.periodId});
function guard(plan:Plan,signal:AbortSignal,current:()=>boolean){signal.throwIfAborted();if(!current()||!navigator.onLine||plan.membership.role!=='super_admin'||!plan.membership.accountId||Date.now()>=plan.expiresAt*1000)throw Error('Online verified Owner required');}
function checkBinding(r:Record<string,unknown>,p:Plan){if(!r||r.accountId!==p.membership.accountId||r.userId!==p.userId||Object.entries(binding(p)).some(([k,v])=>r[k]!==v))throw Error('Renewable Drive response binding mismatch');}
export function validateRenewableDriveURL(value:unknown){if(typeof value!=='string')throw Error('Invalid Google authorization URL');const url=new URL(value);if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password||url.hash||!/^renewable-[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('state')??''))throw Error('Invalid Google authorization URL');return url.toString();}
export async function callRenewableDriveSetup(plan:Plan,action:SetupAction,fields:Record<string,unknown>,signal:AbortSignal,current:()=>boolean){guard(plan,signal,current);const r=await apiClient<Record<string,unknown>>('/drive-connection/managed-recovery/renewable-setup',{method:'POST',body:{...fields,...binding(plan),action},signal,headers:{'Cache-Control':'no-store'}});guard(plan,signal,current);checkBinding(r,plan);if(r.action!==action||!r.result||typeof r.result!=='object'||Array.isArray(r.result))throw Error('Invalid setup result');return r.result as Record<string,unknown>;}
const storageKey=(p:Plan,recurring=false)=>(recurring?'eleeveon-renewable-recurring-backup-v1:':'eleeveon-renewable-initial-backup-v1:')+JSON.stringify([p.membership.accountId,p.userId,p.licenseId,p.subscriptionId,p.installationId]);
type Draft={version:1;encrypted:string;digest:string;generation:number;previousId?:string};
export function readRenewableInitialBackup(plan:Plan,recurring=false):Draft|null{const raw=localStorage.getItem(storageKey(plan,recurring));if(raw===null)return null;const d=JSON.parse(raw) as Draft;if(!d||d.version!==1||typeof d.encrypted!=='string'||!d.encrypted||new TextEncoder().encode(d.encrypted).byteLength>limit||! /^[a-f0-9]{64}$/.test(d.digest)||!Number.isSafeInteger(d.generation)||d.generation<1||(recurring?typeof d.previousId!=='string'||!/^[a-zA-Z0-9_-]{1,200}$/.test(d.previousId):d.previousId!==undefined))throw Error('Invalid initial backup checkpoint; preserve for review');return d;}
export async function publishRenewableInitialBackup(plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,verify:()=>Promise<Plan>,recurring=false){
 guard(plan,signal,current);assertRenewableDatabaseTarget(plan,selector,actualName);if(!navigator.locks)throw Error('Web Locks required');const account=plan.membership.accountId!;
 const fresh=async()=>{const p=await verify();guard(plan,signal,current);if(!sameSummaryScope(plan,p)||Date.now()>=p.expiresAt*1000)throw Error('Owner authorization changed');};
 return navigator.locks.request('renewable-owner-publication:'+account,{signal},async()=>navigator.locks.request('eleeveon-renewable-recovery:'+account,{signal},async()=>{
  await fresh();const writerSecret=writerCredential(account),claim=await apiClient<Record<string,unknown>>('/drive-connection/staff-sync/renewable-owner-publication',{method:'POST',body:{...binding(plan),action:'claim',writerSecret},signal});await fresh();checkBinding(claim,plan);const lease=claim.result as {generation:number;leaseExpiresAt:string}|undefined;if(claim.action!=='claim'||!lease||!Number.isSafeInteger(lease.generation)||lease.generation<1||!Number.isFinite(Date.parse(lease.leaseExpiresAt))||Date.parse(lease.leaseExpiresAt)<=Date.now())throw Error('Writer lease unavailable');
  const keys=await callRenewableDriveSetup(plan,'keys',{},signal,current);if(typeof keys.secret!=='string'||! /^[a-f0-9]{64}$/.test(keys.secret))throw Error('Managed key unavailable');
  if(readRenewablePublicationDraft(plan)||(await pendingJournals(account)).length)throw Error('Pending local work must be reconciled');
  if(readRenewableInitialBackup(plan,!recurring))throw Error('Another backup checkpoint requires reconciliation');
  let draft=readRenewableInitialBackup(plan,recurring);let previousId=draft?.previousId;if(!draft){const status=await callRenewableDriveSetup(plan,recurring?'recurring-status':'initial-status',{},signal,current);if(status.available!==true)throw Error('Existing backup or journal history; no new checkpoint created');if(recurring){if(typeof status.previousId!=='string'||!/^[a-zA-Z0-9_-]{1,200}$/.test(status.previousId))throw Error('Invalid previous backup identity');previousId=status.previousId;}}const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,indexedDB,true);let changed=false;db.onversionchange=()=>{changed=true;db.close();};
  try{
   const snapshot=await captureAccountScopedSchoolBackup(plan.databaseName,account,true);await fresh();if(changed)throw Error('Database changed');const info=validateAccountBoundSnapshot(snapshot,plan.databaseName,account);assertDriveSnapshotIsolation(snapshot,account);
   if(info.records<1||info.records>100000||snapshot.tables.length!==initialStores.size||snapshot.tables.some(t=>!initialStores.has(t.name))||!snapshot.journalBaseline||(!recurring&&snapshot.journalBaseline.receipts.length))throw Error('Initial backup requires complete school records and empty journal history');
   // Ignore capture timestamps when checking unchanged local data during retry.
   const content=(s:typeof snapshot)=>JSON.stringify({accountId:s.accountId,database:s.database,indexedDBVersion:s.indexedDBVersion,tables:s.tables,journalBaseline:s.journalBaseline});
   if(draft){if(draft.generation!==lease.generation||await hash(draft.encrypted)!==draft.digest)throw Error('Backup checkpoint requires reconciliation');const old=await decryptSchoolArchive(JSON.parse(draft.encrypted) as EncryptedArchive,keys.secret);if(content(old)!==content(snapshot))throw Error('Local records changed after initial backup reservation; preserve checkpoint');}
   else{const encrypted=JSON.stringify(await encryptSchoolArchive(snapshot,keys.secret));if(new TextEncoder().encode(encrypted).byteLength>limit)throw Error('Initial backup exceeds pilot size limit');draft={version:1,encrypted,digest:await hash(encrypted),generation:lease.generation,...(recurring?{previousId}: {})};await fresh();localStorage.setItem(storageKey(plan,recurring),JSON.stringify(draft));}
   await fresh();if(changed||(await pendingJournals(account)).length||readRenewablePublicationDraft(plan))throw Error('Local work changed');const stored=readRenewableInitialBackup(plan,recurring);if(!stored||stored.digest!==draft.digest||stored.encrypted!==draft.encrypted||stored.previousId!==draft.previousId)throw Error('Durable checkpoint changed');
   const r=await apiClient<Record<string,unknown>>('/drive-connection/managed-recovery/renewable-initial-backup',{method:'POST',body:{...binding(plan),writerSecret,generation:draft.generation,encrypted:draft.encrypted,digest:draft.digest,...(recurring?{previousId:draft.previousId}:{})},signal,headers:{'Cache-Control':'no-store'}});await fresh();checkBinding(r,plan);if(r.published!==true||r.digest!==draft.digest||typeof r.fileId!=='string'||! /^[a-zA-Z0-9_-]{1,200}$/.test(r.fileId)||r.records!==info.records||r.tables!==info.tables)throw Error('Backup receipt mismatch');const after=readRenewableInitialBackup(plan,recurring);if(!after||after.digest!==draft.digest||after.encrypted!==draft.encrypted||after.previousId!==draft.previousId)throw Error('Checkpoint changed');localStorage.removeItem(storageKey(plan,recurring));if(recurring)localStorage.setItem(storageKey(plan,true)+':last-success',String(Date.now()));return {fileId:r.fileId,records:info.records};
  }finally{db.close();}
 }));
}

/** Daily opt-in scheduling, retry an existing checkpoint independently of the last success. */
export function renewableRecurringBackupDue(plan:Plan,now=Date.now()){if(readRenewableInitialBackup(plan,true))return true;const last=Number(localStorage.getItem(storageKey(plan,true)+':last-success')??0);return Number.isFinite(last)&&last>=0&&now>=last+86400000;}
