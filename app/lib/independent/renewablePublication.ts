/** Explicit renewable publication: durable encrypted retry checkpoint before
 * remote upload; apply only the verified remote journal through pull-only sync. */
import {apiClient} from '../api/apiClient';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {sameSummaryScope} from './renewableReadOnlySummary';
import {assertRenewableDatabaseTarget,openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import {writerCredential} from './journalWriter';
import {catchUpRenewableOwner,createRenewableJournalReader} from './renewableJournalCatchup';
import {openJournal} from './driveJournal';
import {recordRevision} from './recordRevision';
type Plan=ReturnType<typeof planRenewablePortal>;
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
type Draft={tag:string;encrypted:string;digest:string};
export type DirectOwnerCreation={table:'assessmentEntries';key:string;baseRevision:'missing';value:number;target:{studentId:string;classId:string;subjectId:string;classSubjectId:string;academicPeriodId:string;assessmentId:string}}|{table:'attendance';key:string;baseRevision:'missing';value:'present'|'absent'|'late';target:{studentId:string;classId:string;academicPeriodId:string;academicStructureId:string;date:string}};
export type DirectOwnerEdit={table:'students'|'assessmentEntries'|'attendance';key:string;baseRevision:string;value:string|number}|DirectOwnerCreation;
export async function directOwnerEditTag(plan:Plan,edit:DirectOwnerEdit){
 if(plan.membership.role!=='super_admin'||plan.membership.schoolId!==null||plan.membership.branchId!==null||!plan.membership.accountId||!('target' in edit?edit.baseRevision==='missing'&&/^[a-f0-9-]{36}$/i.test(edit.key):hash(edit.baseRevision))||!edit.key||edit.table==='attendance'&&!plan.features.attendance)throw Error('Account-wide Owner permission required');
 return recordRevision(['renewable-owner-edit-v1',plan.membership.accountId,plan.userId,plan.licenseId,plan.installationId,edit]);
}
const storageKey=(p:Plan)=>'renewable-publication-v1:'+JSON.stringify([p.membership.accountId,p.userId,p.licenseId,p.installationId,p.subscriptionId]);
export function readRenewablePublicationDraft(plan:Plan):Draft|null{
 const raw=localStorage.getItem(storageKey(plan));if(raw===null)return null;const d=JSON.parse(raw);if(!d||!hash(d.tag)||!hash(d.digest)||typeof d.encrypted!=='string'||d.encrypted.length>1000000)throw Error('Invalid stored publication; preserve and reconcile');return d;
}
const req=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Database read failed'));});
export async function publishRenewableCorrection(plan:Plan,tag:string|undefined,selector:string|null,actualName:string,signal:AbortSignal,verify:()=>Promise<Plan>,current:()=>boolean,ownerEdit?:DirectOwnerEdit){
 const guard=()=>{signal.throwIfAborted();if(!current()||!navigator.onLine||Date.now()>=plan.expiresAt*1000)throw Error('Owner authorization changed');};
 guard();assertRenewableDatabaseTarget(plan,selector,actualName);if(plan.membership.role!=='super_admin'||!navigator.locks||tag!==undefined&&!hash(tag))throw Error('Verified Owner required');
 if(ownerEdit&&tag!==await directOwnerEditTag(plan,ownerEdit))throw Error('Owner edit identity mismatch');
 const accountId=plan.membership.accountId!,binding={licenseId:plan.licenseId,installationId:plan.installationId,membershipId:plan.membership.id,subscriptionId:plan.subscriptionId,periodId:plan.periodId};
 const fresh=async()=>{const p=await verify();guard();if(!sameSummaryScope(p,plan)||Date.now()>=p.expiresAt*1000)throw Error('Owner authorization changed');};
 const serverVerify=async()=>{await fresh();const r=await apiClient<Record<string,unknown>>('/drive-connection/managed-recovery/renewable-verify',{method:'POST',body:binding,signal});await fresh();if(r.verified!==true||r.accountId!==accountId||r.userId!==plan.userId||Object.entries(binding).some(([k,v])=>r[k]!==v))throw Error('Owner proof mismatch');};
 const call=async(action:string,fields:Record<string,unknown>={})=>{await fresh();const r=await apiClient<Record<string,unknown>>('/drive-connection/staff-sync/renewable-owner-publication',{method:'POST',body:{...binding,action,writerSecret:writerCredential(accountId),...fields},signal,headers:{'Cache-Control':'no-store'}});await fresh();if(!r||r.action!==action||r.accountId!==accountId||r.userId!==plan.userId||Object.entries(binding).some(([k,v])=>r[k]!==v)||!r.result||typeof r.result!=='object')throw Error('Publication response binding mismatch');return r.result as Record<string,unknown>;};
 const claim=async()=>{const r=await call('claim');if(!Number.isSafeInteger(r.generation)||Number(r.generation)<1||typeof r.leaseExpiresAt!=='string'||Date.parse(r.leaseExpiresAt)<=Date.now())throw Error('Invalid writer lease');return Number(r.generation);};
 return navigator.locks.request('renewable-owner-publication:'+accountId,{signal},async()=>{
  await serverVerify();let draft=readRenewablePublicationDraft(plan);if(draft&&tag&&draft.tag!==tag)throw Error('Previous publication must be reconciled first');
  if(!draft){
   if(!tag)throw Error('No pending encrypted publication');
   // Refuse any unresolved local journal before deriving a new correction.
   await catchUpRenewableOwner(plan,selector,actualName,signal,current,serverVerify,true);guard();
   const generation=await claim(),prepared=await call('prepare',{generation,tag,...(ownerEdit?{ownerEdit}:{})});
   if(prepared.tag!==tag||!hash(prepared.digest)||typeof prepared.encrypted!=='string'||prepared.encrypted.length>1000000)throw Error('Invalid prepared correction');
   const candidate={tag,digest:prepared.digest,encrypted:prepared.encrypted};
   const reader=createRenewableJournalReader(plan,signal,guard,serverVerify),key=await reader.loadKey();const batch=await openJournal(candidate.encrypted,candidate.digest,accountId,key);guard();
   if(batch.deviceId!==plan.installationId||batch.proposalReceipt?.tag!==tag||batch.changes.length!==1)throw Error('Prepared correction binding mismatch');
   const c=batch.changes[0];if(ownerEdit&&(c.table!==ownerEdit.table||c.key!==ownerEdit.key||c.baseRevision!==ownerEdit.baseRevision||(c.value as Record<string,unknown>)[ownerEdit.table==='students'?'fullName':ownerEdit.table==='attendance'?'status':'score']!==ownerEdit.value))throw Error('Prepared Owner change differs from requested value');if(ownerEdit&&'target' in ownerEdit){const v=c.value as Record<string,unknown>;for(const [field,value] of Object.entries(ownerEdit.target))if(v[field==='assessmentId'?'assessmentStructureItemId':field]!==value)throw Error('Prepared Owner creation target differs');}if(!['students','assessmentEntries','attendance'].includes(c.table)||c.operation!=='put'||typeof c.key!=='string'||!(hash(c.baseRevision)||c.baseRevision==='missing'&&c.table!=='students')||c.table==='attendance'&&!plan.features.attendance)throw Error('Unsupported correction');
   const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,indexedDB,true);
   try{const tx=db.transaction([c.table,'independentJournalQueue'],'readonly');const store=tx.objectStore(c.table),row=await req(store.get(c.key)),count=await req(tx.objectStore('independentJournalQueue').count());if(c.baseRevision==='missing'){const v=c.value as Record<string,unknown>,rows=await req(store.getAll(undefined,100001));if(rows.length>100000)throw Error('Local target inspection limit exceeded');if(rows.some(r=>c.table==='attendance'?r.studentId===v.studentId&&r.academicPeriodId===v.academicPeriodId&&r.date===v.date:r.studentId===v.studentId&&r.subjectId===v.subjectId&&r.academicPeriodId===v.academicPeriodId&&r.assessmentStructureItemId===v.assessmentStructureItemId))throw Error('Local target already exists');}if(count||await recordRevision(row)!==c.baseRevision)throw Error('Local record differs from authoritative revision');}finally{db.close();}
   await fresh();localStorage.setItem(storageKey(plan),JSON.stringify(candidate));draft=readRenewablePublicationDraft(plan);if(!draft||draft.digest!==candidate.digest||draft.encrypted!==candidate.encrypted)throw Error('Durable publication checkpoint failed');
  }
  const generation=await claim(),result=await call('publish',{generation,...draft});
  if(result.tag!==draft.tag||result.digest!==draft.digest||result.published!==true||typeof result.fileId!=='string'||! /^[a-zA-Z0-9_-]{1,200}$/.test(result.fileId))throw Error('Publication acknowledgement mismatch');
  const reader=createRenewableJournalReader(plan,signal,guard,serverVerify),object=await reader.provider.get(result.fileId);if(object.digest!==draft.digest||object.encrypted!==draft.encrypted)throw Error('Published journal verification failed');
  const batch=await openJournal(object.encrypted,object.digest,accountId,await reader.loadKey());
  if(batch.proposalReceipt?.tag!==draft.tag||batch.deviceId!==plan.installationId)throw Error('Published batch binding mismatch');
  await catchUpRenewableOwner(plan,selector,actualName,signal,current,serverVerify,true);await fresh();
  const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,indexedDB,true);
  try{const tx=db.transaction('independentAppliedJournals','readonly'),store=tx.objectStore('independentAppliedJournals');const [receipt,proposal]=await Promise.all([req(store.get(JSON.stringify([accountId,batch.batchId]))),req(store.get(JSON.stringify([accountId,'staff-proposal',draft.tag])))]);if(receipt?.accountId!==accountId||receipt.digest!==draft.digest||receipt.driveCheckpoint?.fileId!==result.fileId||proposal?.accountId!==accountId||proposal.batchId!==batch.batchId||proposal.digest!==batch.proposalReceipt.fingerprint)throw Error('Published journal is not yet verified in the local database; retain retry checkpoint');}finally{db.close();}
  await fresh();
  // Remove only the exact verified retry checkpoint after local pull succeeds.
  const stored=readRenewablePublicationDraft(plan);if(!stored||stored.digest!==draft.digest||stored.encrypted!==draft.encrypted)throw Error('Publication checkpoint changed');localStorage.removeItem(storageKey(plan));return {published:true as const,fileId:result.fileId,tag:draft.tag};
 });
}
