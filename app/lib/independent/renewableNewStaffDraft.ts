/** Missing-record capture is based on an unchanged verified staff projection.
 * Server submission and publication independently verify current absence. */
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {sameSummaryScope} from './renewableReadOnlySummary';
import {staffRecoveryScope} from './staffRecoveryScope';
import {renewableProposalScope} from './renewableStaffQueue';
import {canonical} from './staffWorkspaceRecovery';
import {openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import {resolveStaffScore,type ScoreTarget} from './resolveStaffScore';
import {resolveAttendanceTarget,type AttendanceTarget} from './attendanceProposalTarget';
import {captureStaffMutation} from './staffCapture';
import {listStaffProposals} from './staffProposalQueue';
import type {StaffProposal} from './staffProposal';
type Plan=ReturnType<typeof planRenewablePortal>;
type Row=Record<string,unknown>;
export type NewStaffDraft={kind:'score'}&ScoreTarget|{kind:'attendance'}&AttendanceTarget;
const tablesFor=(kind:NewStaffDraft['kind'])=>kind==='score'?['students','classSubjects','assessmentApplicabilities','assessmentStructureItems','studentEnrollments','assessmentEntries']:['students','classTeachers','academicPeriods','studentEnrollments','attendance'];
export function buildRenewableNewDraft(plan:Plan,input:NewStaffDraft,marker:Row,rows:Record<string,Row[]>){
 const m=plan.membership,scope=staffRecoveryScope(m),identity={id:JSON.stringify(['renewable-staff-refresh-v1',plan.licenseId,plan.userId,scope]),kind:'renewable-staff-refresh-v1',accountId:m.accountId,scope,licenseId:plan.licenseId,userId:plan.userId,subscriptionId:plan.subscriptionId};
 if(m.role!=='teacher'||!m.accountId||!m.schoolId||!m.branchId||!m.teacherId||!['score','attendance'].includes(input.kind)||input.kind==='attendance'&&!plan.features.attendance||!marker||Object.entries(identity).some(([k,v])=>marker[k]!==v)||!marker.history||!Array.isArray(marker.mutationRevisions))throw Error('Verified teacher projection required');
 const allowed=(r:Row)=>r.accountId===m.accountId&&r.schoolId===m.schoolId&&r.branchId===m.branchId&&r.isDeleted!==true&&r.active!==false;
 for(const name of tablesFor(input.kind)){
  if(!Array.isArray(rows[name])||JSON.stringify(rows[name].map(canonical).sort())!==(marker.tables as Record<string,string>|undefined)?.[name])throw Error('Local projection changed; refresh first');
 }
 const id=(x:unknown)=>typeof x==='string'&&x.length>0&&x.length<=128;
 if(![input.studentId,input.classId,input.academicPeriodId].every(id))throw Error('Invalid record identity');
 const student=rows.students.filter(r=>allowed(r)&&r.id===input.studentId&&r.currentClassId===input.classId);if(student.length!==1)throw Error('Student not assigned');
 if(input.kind==='score'){
  if(![input.subjectId,input.classSubjectId,input.assessmentId].every(id))throw Error('Invalid assessment identity');
  const subjects=rows.classSubjects.filter(r=>allowed(r)&&r.id===input.classSubjectId&&r.teacherId===m.teacherId),apps=rows.assessmentApplicabilities.filter(r=>allowed(r)&&r.classSubjectId===input.classSubjectId),items=rows.assessmentStructureItems.filter(r=>allowed(r)&&r.id===input.assessmentId);
  if(subjects.length!==1||apps.length!==1||items.length!==1||subjects[0].locked===true||typeof subjects[0].academicStructureId!=='string'||rows.studentEnrollments.filter(r=>allowed(r)&&r.studentId===input.studentId&&r.classId===input.classId&&r.academicPeriodId===input.academicPeriodId&&r.academicStructureId===subjects[0].academicStructureId&&r.status==='active').length!==1)throw Error('Assessment or enrollment unavailable');
  if(resolveStaffScore(input,{accountId:m.accountId,schoolId:m.schoolId,branchId:m.branchId},subjects[0],apps[0],items[0],rows.assessmentEntries))throw Error('Assessment record already exists');
  return {kind:'score' as const,studentId:input.studentId,classId:input.classId,academicPeriodId:input.academicPeriodId,subjectId:input.subjectId,classSubjectId:input.classSubjectId,assessmentId:input.assessmentId,score:input.score,baseRevision:'missing'};
 }
 if(!id(input.academicStructureId))throw Error('Invalid academic structure');
 if(resolveAttendanceTarget(input,{accountId:m.accountId,schoolId:m.schoolId,branchId:m.branchId,teacherId:m.teacherId},{students:rows.students,classTeachers:rows.classTeachers,academicPeriods:rows.academicPeriods,studentEnrollments:rows.studentEnrollments,attendance:rows.attendance}).row)throw Error('Attendance record already exists');
 return {kind:'attendance' as const,studentId:input.studentId,classId:input.classId,academicPeriodId:input.academicPeriodId,academicStructureId:input.academicStructureId,date:input.date,status:input.status,baseRevision:'missing'};
}
const req=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Draft read failed'));});
export async function captureRenewableNewDraft(plan:Plan,input:NewStaffDraft,selector:string|null,actualName:string,signal:AbortSignal,verify:()=>Promise<Plan>,current:()=>boolean){
 const fresh=async()=>{signal.throwIfAborted();const p=await verify();signal.throwIfAborted();if(!current()||!sameSummaryScope(plan,p)||Date.now()>=p.expiresAt*1000)throw Error('Staff authorization changed');return p;};
 if(!navigator.locks||selector!==plan.licenseId||actualName!==plan.databaseName)throw Error('Verified staff database required');const scope=renewableProposalScope(plan);
 return navigator.locks.request('renewable-staff-recovery:'+plan.databaseName,{signal},async()=>navigator.locks.request('staff-proposals:'+scope,{signal},async()=>{
  const p=await fresh(),db=await openRenewableRecoveryDatabase(p,selector,actualName,signal,current,indexedDB,true),names=tablesFor(input.kind);let draft:ReturnType<typeof buildRenewableNewDraft>;
  try{const tx=db.transaction([...names,'independentAppliedJournals','independentJournalQueue'],'readonly');const [markers,count,...records]=await Promise.all([req(tx.objectStore('independentAppliedJournals').getAll()),req(tx.objectStore('independentJournalQueue').count()),...names.map(n=>req(tx.objectStore(n).getAll()))]);if(markers.length!==1||count)throw Error('Unresolved local journals');draft=buildRenewableNewDraft(p,input,markers[0],Object.fromEntries(names.map((n,i)=>[n,records[i] as Row[]])));}finally{db.close();}
  const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical({scope,draft})))),b=>b.toString(16).padStart(2,'0')).join(''),id=[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join('-');
  const proposal={...draft,id} as StaffProposal;
  const target=(q:StaffProposal)=>canonical(q.kind==='score'?[q.kind,q.studentId,q.classId,q.classSubjectId,q.academicPeriodId,q.assessmentId]:q.kind==='attendance'?[q.kind,q.studentId,q.academicPeriodId,q.date]:[q.kind,q.studentId]);
  for(const e of await listStaffProposals(scope))if(!e.published&&e.proposal.id!==id&&target(e.proposal)===target(proposal))throw Error('An unresolved proposal already targets this record');
  await fresh();await captureStaffMutation(scope,proposal);return id;
 }));
}
