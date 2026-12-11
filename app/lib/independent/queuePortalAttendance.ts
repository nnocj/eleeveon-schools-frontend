import {db} from '../db/db';
import {restoreVerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {getSessionGeneration,isSessionGenerationCurrent} from '../auth/sessionGeneration';
import {staffCacheScope} from './staffRosterCache';
import {staffDatabaseMatches,staffRecoveryScope} from './staffRecoveryScope';
import {staffProposalEnabled,revisionForLocalRow} from './managedStaffRevision';
import {canonical} from './staffWorkspaceRecovery';
import {assertLocalMutationAllowed} from '../sync/syncMutationPolicy';
import {captureStaffMutation} from './staffCapture';
import {recordRevision} from './recordRevision';
import {resolveAttendanceTarget,targetMatches,type AttendanceTarget} from './attendanceProposalTarget';
/** Never mutate the redacted staff database. Queue the authoritative edit instead. */
export async function queuePortalAttendance(accountId:string,schoolId:string,branchId:string,target:AttendanceTarget){
 const generation=getSessionGeneration(),identity=await restoreVerifiedIndependentIdentity();
 if(!identity||identity.accountId!==accountId||identity.edition!=='independent_multi_device'||identity.grant.role!=='teacher'||identity.grant.schoolId!==schoolId||identity.grant.branchId!==branchId||!identity.grant.teacherId||!staffProposalEnabled(accountId)||process.env.NEXT_PUBLIC_ELEEVEON_STAFF_MANAGED_PROPOSAL_SYNC_TEST_ACCOUNT!==accountId||process.env.NEXT_PUBLIC_ELEEVEON_STAFF_ATTENDANCE_TEST_ACCOUNT!==accountId||!staffDatabaseMatches(db.name,identity.membership))throw Error('Managed attendance synchronization unavailable');
 await assertLocalMutationAllowed(accountId,'attendance',true);
 const scope={accountId,schoolId,branchId,teacherId:identity.grant.teacherId},localScope=staffRecoveryScope(identity.membership);
 const guard=()=>{if(!isSessionGenerationCurrent(generation)||!staffDatabaseMatches(db.name,identity.membership))throw Error('Staff session changed');};
 const marker=await db.table('independentAppliedJournals').get(JSON.stringify(['staff-refresh-baseline-v1',localScope]));
 if(!marker||marker.accountId!==accountId||marker.scope!==localScope||marker.kind!=='staff-refresh-baseline-v1'||!Array.isArray(marker.mutationRevisions))throw Error('Verified staff baseline required');
 const rows={students:[await db.table('students').get(target.studentId)].filter(Boolean),classTeachers:await db.table('classTeachers').where('classId').equals(target.classId).toArray(),academicPeriods:[await db.table('academicPeriods').get(target.academicPeriodId)].filter(Boolean),studentEnrollments:await db.table('studentEnrollments').where('studentId').equals(target.studentId).toArray(),attendance:await db.table('attendance').where('studentId').equals(target.studentId).toArray()};
 const {row}=resolveAttendanceTarget(target,scope,rows);
 const baseline=JSON.parse(marker.tables?.attendance??'null');if(!Array.isArray(baseline))throw Error('Attendance baseline unavailable');
 const baseRevision=row?revisionForLocalRow(marker,accountId,localScope,'attendance',row,canonical):'missing';
 if(!row&&baseline.some((v:string)=>targetMatches(JSON.parse(v),target)))throw Error('Attendance previously existed; refresh or reconcile');
 guard();const cache=staffCacheScope(identity.grant),hash=await recordRevision({scope:cache,baseRevision,target});guard();
 const id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
 await captureStaffMutation(cache,{...target,id,kind:'attendance',baseRevision});
}
