import Dexie from 'dexie';
import {commitJournalChanges} from './atomicJournalQueue';
import {recordRevision} from './recordRevision';
import {resolveAttendanceTarget,type AttendanceTarget} from './attendanceProposalTarget';
import type {Context} from './staffMutationPlan';
/** Called only after server revalidation and writer claim. Recheck dependencies inside commit. */
export async function applyStaffAttendance(db:Dexie,deviceId:string,key:CryptoKey,tag:string,p:AttendanceTarget & {id:string;kind:'attendance';baseRevision:string},context:Context){
 if(!context.authorized||context.role!=='teacher'||!context.teacherId||context.studentId!==p.studentId||context.classId!==p.classId||!context.accountId||!context.schoolId||!context.branchId||!/^[a-f0-9]{64}$/.test(tag)||process.env.NEXT_PUBLIC_ELEEVEON_STAFF_ATTENDANCE_TEST_ACCOUNT!==context.accountId)throw Error('Attendance pilot or permission unavailable');
 const scope={accountId:context.accountId,schoolId:context.schoolId,branchId:context.branchId,teacherId:context.teacherId};
 const inspect=async()=>resolveAttendanceTarget(p,scope,{
  students:[await db.table('students').get(p.studentId)].filter(Boolean),
  classTeachers:await db.table('classTeachers').where('classId').equals(p.classId).toArray(),
  academicPeriods:[await db.table('academicPeriods').get(p.academicPeriodId)].filter(Boolean),
  studentEnrollments:await db.table('studentEnrollments').where('studentId').equals(p.studentId).toArray(),
  attendance:await db.table('attendance').where('studentId').equals(p.studentId).toArray(),
 });
 const current=await inspect(),row=current.row,revision=await recordRevision(row);
 if(revision!==p.baseRevision)throw Error('Attendance revision conflict; reconcile');
 const evidence=async(c:typeof current)=>recordRevision({student:c.student,assignments:[...c.assignments].sort((a,b)=>String(a.id).localeCompare(String(b.id))),period:c.period,enrollment:c.enrollment});
 const prior=await evidence(current),fingerprint=await recordRevision({tag,p});
 const guard={tables:['students','classTeachers','academicPeriods','studentEnrollments','attendance'],check:async()=>{
  const latest=await inspect();if(await Dexie.waitFor(evidence(latest))!==prior||await Dexie.waitFor(recordRevision(latest.row))!==revision||latest.row?.id!==row?.id)throw Error('Attendance context or record changed; retry validation');
 }};
 const id=row?String(row.id):p.id;if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)&&!row)throw Error('Invalid attendance ID');
 const now=Date.now(),metadata={updatedAt:now,deviceId,updatedByDeviceId:deviceId,synced:0};
 const value=row?{...row,...metadata,status:p.status,version:Math.max(1,Number(row.version)||1)+1}:{id,accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId,studentId:p.studentId,classId:p.classId,academicStructureId:p.academicStructureId,academicPeriodId:p.academicPeriodId,date:p.date,status:p.status,captureMethod:'manual',isDeleted:false,createdAt:now,createdByDeviceId:deviceId,version:1,...metadata};
 return commitJournalChanges(db,scope.accountId,deviceId,key,[{table:'attendance',key:id,operation:'put',baseRevision:revision,value}],{tag,fingerprint,guard});
}
