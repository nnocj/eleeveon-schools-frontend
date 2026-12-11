import {db} from '../db/db';
import {restoreVerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {staffCacheScope,readStaffRosterCache} from './staffRosterCache';
import {captureStaffMutation} from './staffCapture';
import {recordRevision} from './recordRevision';
import {managedStaffMutationRevision,managedStaffMissingScoreRevision} from './managedStaffMutation';
export async function independentTeacherScope(accountId:string,schoolId:string,branchId:string){
 if(!db.name.startsWith('EleeveonIndependentDB'))return null;
 const identity=await restoreVerifiedIndependentIdentity();
 if(!identity||identity.grant.role!=='teacher'||identity.edition!=='independent_multi_device'||identity.accountId!==accountId||identity.grant.schoolId!==schoolId||identity.grant.branchId!==branchId)throw Error('Verified teacher scope required');
 return staffCacheScope(identity.grant);
}
export async function queuePortalScore(scope:string, existing:Record<string,unknown>|undefined, target:{studentId:string;classId:string;subjectId:string;assessmentId:string;academicPeriodId:string;classSubjectId:string;score:number}){
 
 if(existing&&(!existing.id||existing.locked||existing.published||existing.isDeleted||existing.studentId!==target.studentId||existing.classId!==target.classId||existing.subjectId!==target.subjectId||existing.academicPeriodId!==target.academicPeriodId||existing.classSubjectId!==target.classSubjectId||existing.assessmentStructureItemId!==target.assessmentId))throw Error('Existing editable score required');
 if(!Number.isFinite(target.score)||target.score<0)throw Error('Invalid score');
 const managed=existing?await managedStaffMutationRevision(scope,'assessmentEntries',existing):await managedStaffMissingScoreRevision(scope,target);
 if(!existing&&!managed)throw Error('Verified missing score required');
 if(!managed){const roster=await readStaffRosterCache(scope);if(!roster?.roster.some(r=>r.id===target.studentId&&r.currentClassId===target.classId))throw Error('Current authorized roster required');}
 const baseRevision=managed??await recordRevision(existing);
 // Stable ID for retries of the same edit; different values produce different IDs.
 const hash=await recordRevision({scope,baseRevision,target});
 const id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join("-");
 await captureStaffMutation(scope,{...target,id,kind:'score',baseRevision});
}
