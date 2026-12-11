import type {StaffProposal} from './staffProposal';
export type AttendanceTarget=Pick<Extract<StaffProposal,{kind:'attendance'}>,'studentId'|'classId'|'academicStructureId'|'academicPeriodId'|'date'|'status'>;
export type AttendanceScope={accountId:string;schoolId:string;branchId:string;teacherId:string};
type Row=Record<string,unknown>;
export const live=(r:Row)=>r.isDeleted!==true&&r.active!==false;
export const belongs=(r:Row,s:AttendanceScope)=>r.accountId===s.accountId&&r.schoolId===s.schoolId&&r.branchId===s.branchId;
export const targetMatches=(r:Row,p:AttendanceTarget)=>r.studentId===p.studentId&&r.academicPeriodId===p.academicPeriodId&&r.date===p.date;
export function resolveAttendanceTarget(p:AttendanceTarget,s:AttendanceScope,rows:{students:Row[];classTeachers:Row[];academicPeriods:Row[];studentEnrollments:Row[];attendance:Row[]}){
 if(!p.studentId||!p.classId||!p.academicPeriodId||!p.academicStructureId||!s.teacherId||!/^\d{4}-\d{2}-\d{2}$/.test(p.date)||!Number.isFinite(Date.parse(p.date))||new Date(p.date).toISOString().slice(0,10)!==p.date||!['present','absent','late'].includes(p.status))throw Error('Invalid attendance target');
 const scoped=(name:keyof typeof rows)=>rows[name].filter(r=>belongs(r,s)&&live(r));
 const student=scoped('students').filter(r=>r.id===p.studentId&&r.currentClassId===p.classId);
 const assignments=scoped('classTeachers').filter(r=>r.classId===p.classId&&r.teacherId===s.teacherId);
 const period=scoped('academicPeriods').filter(r=>r.id===p.academicPeriodId&&r.academicStructureId===p.academicStructureId);
 const enrollments=scoped('studentEnrollments').filter(r=>r.studentId===p.studentId&&r.classId===p.classId&&r.academicPeriodId===p.academicPeriodId&&r.academicStructureId===p.academicStructureId&&r.status==='active');
 if(student.length!==1||!assignments.length||period.length!==1||enrollments.length!==1)throw Error('Class teacher, student or current period enrollment unavailable');
 const {startDate,endDate}=period[0];if(typeof startDate!=='string'||typeof endDate!=='string'||p.date<startDate.slice(0,10)||p.date>endDate.slice(0,10))throw Error('Attendance date outside period');
 // Search all live rows for this student/date/period, not just the proposed class.
 const matches=scoped('attendance').filter(r=>targetMatches(r,p));
 if(matches.length>1)throw Error('Duplicate attendance target');
 const row=matches[0];
 if(row&&(typeof row.id!=='string'||row.classId!==p.classId||row.academicStructureId!==p.academicStructureId||row.captureMethod&&row.captureMethod!=='manual'||row.sessionId||row.captureEventId||row.identityActivityEventId||row.credentialId||row.attendanceDeviceId))throw Error('Attendance target is not an editable manual record');
 return {row,student:student[0],assignments,period:period[0],enrollment:enrollments[0]};
}
