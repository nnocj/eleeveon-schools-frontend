import {db} from '../db/db';
import {restoreVerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {getSessionGeneration,isSessionGenerationCurrent} from '../auth/sessionGeneration';
import {staffCacheScope} from './staffRosterCache';
import {staffDatabaseMatches,staffRecoveryScope} from './staffRecoveryScope';
import {staffProposalEnabled,revisionForLocalRow} from './managedStaffRevision';
import {canonical} from './staffWorkspaceRecovery';
export async function managedStaffMutationRevision(scope:string,table:'students'|'assessmentEntries',row:Record<string,unknown>):Promise<string|null>{
 if(!db.name.includes('_staff_recovery_v1_'))return null;
 const generation=getSessionGeneration(),identity=await restoreVerifiedIndependentIdentity();
 if(!identity||!staffProposalEnabled(identity.accountId)||staffCacheScope(identity.grant)!==scope||!staffDatabaseMatches(db.name,identity.membership)||identity.grant.role!==(table==='students'?'branch_admin':'teacher'))throw Error('Managed staff proposal pilot unavailable or scope changed');
 const localScope=staffRecoveryScope(identity.membership),marker=await db.table('independentAppliedJournals').get(JSON.stringify(['staff-refresh-baseline-v1',localScope]));
 const current=await db.table(table).get(String(row.id));
 if(!isSessionGenerationCurrent(generation)||!staffDatabaseMatches(db.name,identity.membership)||!current||canonical(current)!==canonical(row))throw Error('Local record or session changed');
 return revisionForLocalRow(marker,identity.accountId,localScope,table,row,canonical);
}

/** Missing is a distinct revision; never assume an absent redacted row is an absent Owner row. */
export async function managedStaffMissingScoreRevision(scope:string,target:{studentId:string;classId:string;subjectId:string;assessmentId:string;academicPeriodId:string;classSubjectId:string}):Promise<string>{
 const generation=getSessionGeneration(),identity=await restoreVerifiedIndependentIdentity();
 if(!identity||identity.grant.role!=='teacher'||!staffProposalEnabled(identity.accountId)||process.env.NEXT_PUBLIC_ELEEVEON_STAFF_MANAGED_PROPOSAL_SYNC_TEST_ACCOUNT!==identity.accountId||process.env.NEXT_PUBLIC_ELEEVEON_STAFF_NEW_SCORE_TEST_ACCOUNT!==identity.accountId||staffCacheScope(identity.grant)!==scope||!staffDatabaseMatches(db.name,identity.membership))throw Error('New score pilot unavailable or scope changed');
 const localScope=staffRecoveryScope(identity.membership),marker=await db.table('independentAppliedJournals').get(JSON.stringify(['staff-refresh-baseline-v1',localScope]));
 if(!marker||marker.accountId!==identity.accountId||marker.scope!==localScope||marker.kind!=='staff-refresh-baseline-v1'||!Array.isArray(marker.mutationRevisions))throw Error('Verified staff baseline required');
 const baseline=JSON.parse(marker.tables?.assessmentEntries??'null');
 const rows=await db.table('assessmentEntries').where('studentId').equals(target.studentId).toArray();
 const matches=(r:Record<string,unknown>)=>r.studentId===target.studentId&&r.subjectId===target.subjectId&&r.academicPeriodId===target.academicPeriodId&&r.assessmentStructureItemId===target.assessmentId;
 if(!Array.isArray(baseline)||baseline.some((v:string)=>matches(JSON.parse(v)))||rows.some(matches))throw Error('Score already exists or baseline missing');
 if(!isSessionGenerationCurrent(generation)||!staffDatabaseMatches(db.name,identity.membership))throw Error('Staff session changed');
 return 'missing';
}
