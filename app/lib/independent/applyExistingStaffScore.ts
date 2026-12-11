import Dexie from 'dexie';
import {commitJournalChanges} from './atomicJournalQueue';
import {recordRevision} from './recordRevision';
import {resolveStaffScore,type ScoreTarget} from './resolveStaffScore';
import {validateStaffMutationPlan,type Context} from './staffMutationPlan';
/** Explicit integration boundary, not an authorization endpoint. Only a trusted Owner
 * workflow may supply freshly verified permissions and authoritative context rows. */
export async function applyExistingStaffScore(db:Dexie, deviceId:string,key:CryptoKey,tag:string,
 p:ScoreTarget & {id:string;kind:'score';baseRevision:string}, context:Context,
 subject:Record<string,unknown>, applicability:Record<string,unknown>, item:Record<string,unknown>):Promise<string>{
 if(!/^[a-f0-9]{64}$/.test(tag)||context.role!=='teacher'||!context.authorized)throw Error('Unverified proposal');
 const student=await db.table('students').get(p.studentId);
 if(!student||student.accountId!==context.accountId||student.schoolId!==context.schoolId||student.branchId!==context.branchId||student.currentClassId!==p.classId||student.isDeleted===true)throw Error('Student scope mismatch');
 const entries=await db.table('assessmentEntries').where('studentId').equals(p.studentId).toArray();
 const row=resolveStaffScore(p,context,subject,applicability,item,entries);
 if(row&&typeof row.id!=='string'||!row&&p.baseRevision!=='missing')throw Error('Score record unavailable');
 if(row&&p.baseRevision==='missing')throw Error('Score already exists; reconcile');
 const creating=!row;
 if(creating&&(process.env.NEXT_PUBLIC_ELEEVEON_STAFF_NEW_SCORE_TEST_ACCOUNT!==context.accountId||subject.locked===true||typeof subject.academicStructureId!=='string'||!subject.academicStructureId))throw Error('New score pilot unavailable');
 const enrollmentMatches=async()=> (await db.table('studentEnrollments').where('studentId').equals(p.studentId).toArray()).filter(r=>r.accountId===context.accountId&&r.schoolId===context.schoolId&&r.branchId===context.branchId&&r.classId===p.classId&&r.academicPeriodId===p.academicPeriodId&&r.academicStructureId===subject.academicStructureId&&r.status==='active'&&r.active!==false&&r.isDeleted!==true);
 const enrollments=creating?await enrollmentMatches():[];
 if(creating&&enrollments.length!==1)throw Error('Current period enrollment unavailable or ambiguous');
 const revision=await recordRevision(row);
 validateStaffMutationPlan(p,{...context,currentRevision:revision,assessment:{id:p.assessmentId,subjectId:p.subjectId,maximum:item.maxScore as number,editable:true}});
 const fingerprint=await recordRevision({tag,p});
 const dependencies = [
  ['students',p.studentId,student],
  ['classSubjects',p.classSubjectId,subject],
  ['assessmentApplicabilities',applicability.id,applicability],
  ['assessmentStructureItems',p.assessmentId,item],
 ] as const;
 const snapshots = await Promise.all(dependencies.map(async ([table,id,value])=>{
  if(typeof id!=='string'||!id)throw Error('Missing authoritative dependency ID');
  return {table,id,revision:await recordRevision(value)};
 }));
 const guard = {tables:[...new Set([...snapshots.map(s=>s.table),'assessmentEntries',...(creating?['studentEnrollments']:[])])],check:async()=>{
  for(const s of snapshots){
   const current=await db.table(s.table).get(s.id);
   if(await Dexie.waitFor(recordRevision(current))!==s.revision)throw Error('Assessment context changed; retry validation');
  }
  const currentEntries=await db.table('assessmentEntries').where('studentId').equals(p.studentId).toArray();
  const current=resolveStaffScore(p,context,subject,applicability,item,currentEntries);
  if(current?.id!==row?.id||await Dexie.waitFor(recordRevision(current))!==revision)throw Error('Assessment entry changed; retry validation');
  if(creating){const latest=await enrollmentMatches();if(latest.length!==1||await Dexie.waitFor(recordRevision(latest[0]))!==await Dexie.waitFor(recordRevision(enrollments[0])))throw Error('Enrollment changed; retry validation');}
 }};
 const now=Date.now();
 const id=row?String(row.id):p.id;
 if(!row&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw Error('Invalid new score ID');
 const value=row?{...row,score:p.score,updatedAt:new Date().toISOString()}:{id,accountId:context.accountId,schoolId:context.schoolId,branchId:context.branchId,studentId:p.studentId,classId:p.classId,subjectId:p.subjectId,classSubjectId:p.classSubjectId,academicPeriodId:p.academicPeriodId,academicStructureId:subject.academicStructureId,assessmentStructureId:item.assessmentStructureId,assessmentStructureItemId:p.assessmentId,...(typeof applicability.organizationId==='string'?{organizationId:applicability.organizationId}:{}),...(typeof applicability.gradingStructureId==='string'?{gradingStructureId:applicability.gradingStructureId}:{}),score:p.score,entrySource:'direct',active:true,locked:false,published:false,isDeleted:false,createdAt:now,updatedAt:now,version:1,deviceId,createdByDeviceId:deviceId,updatedByDeviceId:deviceId,synced:0};
 return commitJournalChanges(db,context.accountId,deviceId,key,[{table:'assessmentEntries',key:id,operation:'put',baseRevision:revision,value}],{tag,fingerprint,guard});
}
