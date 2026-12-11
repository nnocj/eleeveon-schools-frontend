/** Renewable pilot only. Drafts are retained separately from legacy submissions;
 * this adapter never edits authoritative school records or marks publication. */
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {staffRecoveryScope} from './staffRecoveryScope';
import {canonical} from './staffWorkspaceRecovery';
import {sameSummaryScope} from './renewableReadOnlySummary';
import {openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import {captureStaffMutation} from './staffCapture';
import {flushRenewableProposalQueue,listStaffProposals,summarizeStaffQueue} from './staffProposalQueue';
import {submitRenewableStaffProposal} from './renewableStaffProposal';
import type {StaffProposal} from './staffProposal';
type Plan=ReturnType<typeof planRenewablePortal>;
type Row=Record<string,unknown>;
type Draft=StaffProposal extends infer P?P extends StaffProposal?Omit<P,'id'>&{baseRevision:string}:never:never;
export type RenewableDraftInput={kind:'score';recordId:string;score:number}|{kind:'attendance';recordId:string;status:'present'|'absent'|'late'}|{kind:'student_name';recordId:string;fullName:string};
export function renewableProposalScope(plan:Plan){
 // Stable across paid-period renewals and browser re-registration. Never merge
 // with a different license, user, membership or legacy proposal scope.
 return 'renewable-proposals-v1:'+JSON.stringify([plan.licenseId,plan.userId,staffRecoveryScope(plan.membership)]);
}
const tableFor=(kind:RenewableDraftInput['kind'])=>kind==='score'?'assessmentEntries':kind==='attendance'?'attendance':'students';
const identifier=(value:unknown):string=>{if(typeof value!=='string'||!value||value.length>128)throw Error('Incomplete record identity');return value;};
function rowAllowed(plan:Plan,row:Row){const m=plan.membership;return row&&row.accountId===m.accountId&&row.schoolId===m.schoolId&&row.branchId===m.branchId&&row.isDeleted!==true&&row.active!==false&&!['inactive','archived','deleted','suspended','revoked'].includes(String(row.status??'').toLowerCase());}
function exactBaselineRow(marker:Row,table:string,row:Row){const tables=marker.tables as Record<string,string>|undefined;const records=JSON.parse(tables?.[table]??'null');if(!Array.isArray(records)||!records.includes(canonical(row)))throw Error('Local record differs from verified baseline; refresh first');}
export function buildRenewableExistingDraft(plan:Plan,input:RenewableDraftInput,marker:Row,row:Row,item?:Row):Draft{
 const m=plan.membership,scope=staffRecoveryScope(m),kind=input.kind,table=tableFor(kind);
 if(!['score','attendance','student_name'].includes(kind)||m.role==='teacher'&&kind==='student_name'||m.role==='branch_admin'&&kind!=='student_name'||kind==='attendance'&&!plan.features.attendance)throw Error('Draft outside signed permissions');
 const identity={id:JSON.stringify(['renewable-staff-refresh-v1',plan.licenseId,plan.userId,scope]),kind:'renewable-staff-refresh-v1',accountId:m.accountId,scope,licenseId:plan.licenseId,userId:plan.userId,subscriptionId:plan.subscriptionId};
 if(!marker||Object.entries(identity).some(([k,v])=>marker[k]!==v)||!marker.history||!Array.isArray(marker.mutationRevisions)||!rowAllowed(plan,row)||row.id!==input.recordId)throw Error('Verified record and revision baseline required');
 exactBaselineRow(marker,table,row);
 const found=(marker.mutationRevisions as Row[]).filter(r=>r.table===table&&r.id===row.id);
 if(found.length!==1||typeof found[0].revision!=='string'||!/^[a-f0-9]{64}$/.test(found[0].revision))throw Error('Authoritative revision unavailable; refresh workspace');
 const baseRevision=found[0].revision;
 if(input.kind==='student_name'){
  const fullName=input.fullName.trim();if(!fullName||fullName.length>300)throw Error('Invalid student name');
  return {kind:'student_name',studentId:identifier(row.id),classId:identifier(row.currentClassId),fullName,baseRevision};
 }
 const studentId=identifier(row.studentId),classId=identifier(row.classId),academicPeriodId=identifier(row.academicPeriodId);
 if(input.kind==='score'){
  if(row.locked||row.published||!item||!rowAllowed(plan,item)||item.id!==row.assessmentStructureItemId||item.entryMode!=='direct'||typeof item.maxScore!=='number'||!Number.isFinite(item.maxScore)||item.maxScore<=0||!Number.isFinite(input.score)||input.score<0||input.score>item.maxScore)throw Error('Invalid or locked assessment score');
  exactBaselineRow(marker,'assessmentStructureItems',item);
  return {kind:'score',studentId,classId,academicPeriodId,subjectId:identifier(row.subjectId),classSubjectId:identifier(row.classSubjectId),assessmentId:identifier(row.assessmentStructureItemId),score:input.score,baseRevision};
 }
 if(row.captureMethod&&row.captureMethod!=='manual'||row.sessionId||row.captureEventId||row.identityActivityEventId||row.credentialId||row.attendanceDeviceId||!['present','absent','late'].includes(input.status)||typeof row.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(row.date))throw Error('Invalid manual attendance record');
 return {kind:'attendance',studentId,classId,academicPeriodId,academicStructureId:identifier(row.academicStructureId),date:row.date,status:input.status,baseRevision};
}
function req<T>(r:IDBRequest<T>){return new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Local draft read failed'));});}
async function verifyPlan(plan:Plan,verify:()=>Promise<Plan>,signal:AbortSignal,current:()=>boolean){signal.throwIfAborted();const fresh=await verify();signal.throwIfAborted();if(!current()||!sameSummaryScope(plan,fresh)||Date.now()>=fresh.expiresAt*1000)throw Error('Renewable staff authorization changed');return fresh;}
export async function captureRenewableExistingDraft(plan:Plan,input:RenewableDraftInput,selector:string|null,actualName:string,signal:AbortSignal,verify:()=>Promise<Plan>,current:()=>boolean,expectedOriginal?:string|number){
 if(!navigator.locks||selector!==plan.licenseId||actualName!==plan.databaseName)throw Error('Verified staff database required');
 const scope=renewableProposalScope(plan),table=tableFor(input.kind);
 const fresh=()=>verifyPlan(plan,verify,signal,current);
 return navigator.locks.request('renewable-staff-recovery:'+plan.databaseName,{signal},async()=>navigator.locks.request('staff-proposals:'+scope,{signal},async()=>{
  const active=await fresh();const db=await openRenewableRecoveryDatabase(active,selector,actualName,signal,current,indexedDB,true);
  let draft:ReturnType<typeof buildRenewableExistingDraft>;
  try{
   const tx=db.transaction(['independentAppliedJournals','independentJournalQueue',table,...(input.kind==='score'?['assessmentStructureItems']:[])],'readonly');
   const done=new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Draft read aborted'));tx.onerror=()=>reject(tx.error??Error('Draft read failed'));});void done.catch(()=>{});
   const abort=()=>{try{tx.abort();}catch{}};signal.addEventListener('abort',abort,{once:true});
   try{const receipts=await req(tx.objectStore('independentAppliedJournals').getAll());if(receipts.length!==1||await req(tx.objectStore('independentJournalQueue').count())!==0)throw Error('Unresolved local journals');
    const row=await req(tx.objectStore(table).get(identifier(input.recordId)));if(!row)throw Error('Existing authorized record required');
    if(expectedOriginal!==undefined&&row[input.kind==='score'?'score':input.kind==='attendance'?'status':'fullName']!==expectedOriginal)throw Error('Displayed record changed; reload before correcting');
    const item=input.kind==='score'?await req(tx.objectStore('assessmentStructureItems').get(identifier(row.assessmentStructureItemId))):undefined;
    draft=buildRenewableExistingDraft(active,input,receipts[0],row,item);await done;
   }catch(e){abort();await done.catch(()=>{});throw e;}finally{signal.removeEventListener('abort',abort);}
  }finally{db.close();}
  const bytes=new TextEncoder().encode(canonical({scope,draft}));const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
  await fresh();const proposal={...draft,id} as StaffProposal;
  // Do not allow multiple different outstanding edits to one logical record.
  const target=(p:StaffProposal)=>canonical(p.kind==='score'?[p.kind,p.studentId,p.classId,p.classSubjectId,p.academicPeriodId,p.assessmentId]:p.kind==='attendance'?[p.kind,p.studentId,p.academicPeriodId,p.date]:[p.kind,p.studentId]);
  for(const e of await listStaffProposals(scope))if(!e.published&&e.proposal.id!==id&&target(e.proposal)===target(proposal))throw Error('An unresolved proposal already targets this record');
  await fresh();await captureStaffMutation(scope,proposal);return id;
 }));
}
export async function renewableQueueStatus(plan:Plan){return summarizeStaffQueue(await listStaffProposals(renewableProposalScope(plan)));}
export async function flushRenewableStaffDrafts(plan:Plan,signal:AbortSignal,verify:()=>Promise<Plan>,current:()=>boolean,manual=false){
 if(!navigator.onLine)return 0;
 const fresh=()=>verifyPlan(plan,verify,signal,current);await fresh();
 return flushRenewableProposalQueue(renewableProposalScope(plan),async proposal=>submitRenewableStaffProposal(await fresh(),proposal,signal,verify,current),async()=>{await fresh();},signal,manual);
}
