import {db} from '../db/db';
import {restoreVerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {staffCacheScope,readStaffRosterCache} from './staffRosterCache';
import {captureStaffMutation} from './staffCapture';
import {recordRevision} from './recordRevision';
export async function queueBranchStudentName(accountId:string,schoolId:string,branchId:string,studentId:string,name:string){
 const identity=await restoreVerifiedIndependentIdentity();
 if(!db.name.startsWith('EleeveonIndependentDB')||!identity||identity.grant.role!=='branch_admin'||identity.accountId!==accountId||identity.grant.schoolId!==schoolId||identity.grant.branchId!==branchId)throw Error('Verified Branch Admin required');
 const scope=staffCacheScope(identity.grant);
 const row=await db.table('students').get(studentId);
 const roster=await readStaffRosterCache(scope);
 if(!row||row.accountId!==accountId||row.schoolId!==schoolId||row.branchId!==branchId||row.isDeleted||!row.currentClassId||!roster?.roster.some(r=>r.id===studentId&&r.currentClassId===row.currentClassId))throw Error('Current authorized student required');
 const fullName=name.trim();if(!fullName||fullName.length>300)throw Error('Invalid name');
 const baseRevision=await recordRevision(row);
 await captureStaffMutation(scope,{id:crypto.randomUUID(),kind:'student_name',studentId,classId:row.currentClassId,fullName,baseRevision});
}
