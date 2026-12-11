/** Read-only, field-allowlisted academic records from the exact verified local
 * namespace. Staff views require unchanged projected baseline evidence. */
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import {staffRecoveryScope} from './staffRecoveryScope';
import {canonical} from './staffWorkspaceRecovery';
import type {RenewableDraftInput} from './renewableStaffQueue';
type Plan=ReturnType<typeof planRenewablePortal>;
export const academicViews={students:['Admission number','Student name','Class'],classes:['Class','Code','Level'],subjects:['Subject','Code','Category'],assessmentEntries:['Student','Class','Subject','Assessment item','Score'],attendance:['Student','Class','Date','Status'],computedResults:['Student','Class','Subject','Total','Grade']} as const;
export type AcademicView=keyof typeof academicViews;
export type AcademicCorrection={kind:RenewableDraftInput['kind'];original:string|number};
export type OwnerAcademicCorrection=AcademicCorrection & {baseRevision:string};
export type AcademicRecord={id:string;cells:string[];correction?:AcademicCorrection;ownerCorrection?:OwnerAcademicCorrection};
export function academicCorrectionInput(plan:Plan,record:AcademicRecord,value:string):RenewableDraftInput {
 const correction=record.correction,role=plan.membership.role;
 if(!correction||!record.id||!value.trim())throw Error('Editable record and proposed value required');
 if(role==='teacher'&&correction.kind==='score'){const score=Number(value);if(!Number.isFinite(score)||score<0)throw Error('Invalid score');return {kind:'score',recordId:record.id,score};}
 if(role==='teacher'&&correction.kind==='attendance'&&plan.features.attendance&&['present','absent','late'].includes(value))return {kind:'attendance',recordId:record.id,status:value as 'present'|'absent'|'late'};
 if(role==='branch_admin'&&correction.kind==='student_name'&&value.trim().length<=300)return {kind:'student_name',recordId:record.id,fullName:value.trim()};
 throw Error('Correction is outside signed membership permissions');
}
function correctionFor(plan:Plan,view:AcademicView,r:Record<string,unknown>,items:Record<string,unknown>[],owner=false):AcademicCorrection|undefined {
 const role=plan.membership.role;
 if((role==='branch_admin'||owner)&&view==='students'&&typeof r.fullName==='string'&&r.fullName.length<=300&&r.currentClassId)return {kind:'student_name',original:r.fullName};
 if((role==='teacher'||owner)&&view==='assessmentEntries'&&!r.locked&&!r.published&&typeof r.score==='number'&&Number.isFinite(r.score)&&items.some(i=>i.id===r.assessmentStructureItemId&&i.entryMode==='direct'&&typeof i.maxScore==='number'&&Number.isFinite(i.maxScore)&&i.maxScore>0))return {kind:'score',original:r.score};
 if((role==='teacher'||owner)&&view==='attendance'&&plan.features.attendance&&typeof r.status==='string'&&['present','absent','late'].includes(r.status)&&(!r.captureMethod||r.captureMethod==='manual')&&!r.sessionId&&!r.captureEventId&&!r.identityActivityEventId&&!r.credentialId&&!r.attendanceDeviceId)return {kind:'attendance',original:r.status};
 return undefined;
}
const req=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Academic record read failed'));});
const text=(v:unknown)=>typeof v==='string'?v.slice(0,300):typeof v==='number'&&Number.isFinite(v)?String(v):'—';
const live=(r:Record<string,unknown>)=>r.isDeleted!==true&&r.active!==false&&!['inactive','deleted','archived','suspended','revoked'].includes(String(r.status??'').toLowerCase());
export function projectAcademicRows(plan:Plan,view:AcademicView,tables:Record<string,Record<string,unknown>[]>):AcademicRecord[]{
 if(!Object.hasOwn(academicViews,view)||view==='attendance'&&!plan.features.attendance||view==='computedResults'&&!plan.features.reports)throw Error('Academic feature unavailable');
 const staff=plan.membership.role!=='super_admin';const account=plan.membership.accountId;if(!account)throw Error('Account required');
 for(const [name,rows] of Object.entries(tables)){const seen=new Set<string>();if(!Object.hasOwn(academicViews,name)&&name!=='assessmentStructureItems')throw Error('Unexpected academic store');for(const r of rows){if(!r||r.accountId!==account||typeof r.id!=='string'||!r.id||seen.has(r.id)||staff&&(r.schoolId!==plan.membership.schoolId||r.branchId!==plan.membership.branchId))throw Error('Academic record scope mismatch');seen.add(r.id);}}
 const names=(n:string,field:string)=>new Map((tables[n]??[]).filter(live).map(r=>[r.id,text(r[field])]));const students=names('students','fullName'),classes=names('classes','name'),subjects=names('subjects','name'),items=names('assessmentStructureItems','name');
 const label=(m:Map<unknown,string>,v:unknown)=>m.get(v)??text(v);
 return (tables[view]??[]).filter(live).map(r=>{const student=label(students,r.studentId),className=label(classes,r.classId),subject=label(subjects,r.subjectId);const cells=view==='students'?[text(r.admissionNumber),text(r.fullName),label(classes,r.currentClassId)]:view==='classes'?[text(r.name),text(r.code),text(r.level)]:view==='subjects'?[text(r.name),text(r.code),text(r.category)]:view==='assessmentEntries'?[student,className,subject,label(items,r.assessmentStructureItemId),text(r.score)]:view==='attendance'?[student,className,text(r.date),text(r.status)]:[student,className,subject,text(r.total),text(r.grade)];const correction=correctionFor(plan,view,r,tables.assessmentStructureItems??[]);return {id:r.id as string,cells,...(correction?{correction}:{})};});
}
export async function readRenewableAcademicRecords(plan:Plan,view:AcademicView,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,verify:()=>Promise<void>,enableOwnerEdits=false){
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Academic authorization changed');};guard();if(!Object.hasOwn(academicViews,view)||view==='attendance'&&!plan.features.attendance||view==='computedResults'&&!plan.features.reports)throw Error('Academic feature unavailable');await verify();guard();
 const staff=plan.membership.role!=='super_admin',stores=[...new Set([view,'students','classes','subjects',...(view==='assessmentEntries'?['assessmentStructureItems']:[])])];
 const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,indexedDB,true);
 try{const tx=db.transaction([...stores,...(staff?['independentAppliedJournals','independentJournalQueue']:[])],'readonly');const done=new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Academic read cancelled'));tx.onerror=()=>reject(tx.error??Error('Academic read failed'));});void done.catch(()=>{});const abort=()=>{try{tx.abort();}catch{}};signal.addEventListener('abort',abort,{once:true});
  try{const markerKind='renewable-staff-refresh-v1',scope=staff?staffRecoveryScope(plan.membership):null,markerId=JSON.stringify([markerKind,plan.licenseId,plan.userId,scope]);
   const [pairs,marker,queue]=await Promise.all([Promise.all(stores.map(async n=>[n,await req(tx.objectStore(n).getAll(undefined,10001))] as const)),staff?req(tx.objectStore('independentAppliedJournals').get(markerId)):Promise.resolve(null),staff?req(tx.objectStore('independentJournalQueue').count()):Promise.resolve(0)]);await done;guard();
   if(pairs.some(([,rows])=>rows.length>10000))throw Error('Academic view exceeds current 10,000-record per-store limit');const tables=Object.fromEntries(pairs) as Record<string,Record<string,unknown>[]>;
   if(staff){if(queue||!marker||marker.kind!==markerKind||marker.id!==markerId||marker.scope!==scope||marker.accountId!==plan.membership.accountId||marker.licenseId!==plan.licenseId||marker.userId!==plan.userId||marker.subscriptionId!==plan.subscriptionId||!marker.tables||pairs.some(([n,rows])=>marker.tables[n]!==JSON.stringify(rows.map(v=>canonical(v)).sort())))throw Error('Verified unchanged staff projection required');}
   const result=projectAcademicRows(plan,view,tables);
   if(enableOwnerEdits&&!staff&&plan.membership.schoolId===null&&plan.membership.branchId===null&&['students','assessmentEntries','attendance'].includes(view)){
    const {recordRevision}=await import('./recordRevision');const byId=new Map(tables[view].map(r=>[r.id,r]));
    // Hash only rows that can be edited, never expose the raw private payload.
    for(const record of result){guard();const r=byId.get(record.id);if(!r)throw Error('Academic record disappeared');const edit=correctionFor(plan,view,r,tables.assessmentStructureItems??[],true);if(edit)record.ownerCorrection={...edit,baseRevision:await recordRevision(r)};}
   }
   await verify();guard();return result;
  }finally{signal.removeEventListener('abort',abort);}
 }finally{db.close();}
}
