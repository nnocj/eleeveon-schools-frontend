import { getSessionGeneration, isSessionGenerationCurrent } from '../auth/sessionGeneration';
import { assertAccountId } from './syncConfig';
import { readFinancePortalMembership } from './financePortalMembership';
import { syncHttp } from './syncHttp';

/** Development-only cloud transport. Explicit callers only, no Dexie writes,
 * no automatic push/pull, and no activation in the portal or Independent mode. */
export type FinanceAssessmentPreviewTable = 'assessmentContexts'|'assessmentContextSubjects'|'assessmentContextCandidates'|'contextScores'|'aggregateRuleSets';
export type FinanceAssessmentPreviewCommand = {tableName:FinanceAssessmentPreviewTable;localId:string;expectedVersion:number;payload:Record<string,unknown>};
export type FinanceAssessmentPreviewResponse = {accountId:string;membershipId:string;schoolId:string;branchId:string;role:string;records:{tableName:FinanceAssessmentPreviewTable|'contextReportSnapshots';row:Record<string,unknown>}[]};
async function preview(command?:FinanceAssessmentPreviewCommand):Promise<FinanceAssessmentPreviewResponse>{
 const accountId=assertAccountId(), generation=getSessionGeneration(), selected=readFinancePortalMembership(accountId);
 if(!isSessionGenerationCurrent(generation)||!['branch_admin','teacher'].includes(selected.role)||!selected.schoolId||!selected.branchId)throw Error('Unable to load assessments for the current session. Refresh the page.');
 const response=await syncHttp<FinanceAssessmentPreviewResponse>(`/sync/finance-assessment-preview/${command?'write':'read'}`,{method:'POST',body:{...command,accountId,membershipId:selected.membershipId}});
 const current=readFinancePortalMembership(assertAccountId());
 if(!isSessionGenerationCurrent(generation)||assertAccountId()!==accountId||['membershipId','role','schoolId','branchId','teacherId'].some(k=>current[k as keyof typeof current]!==selected[k as keyof typeof selected])||response.accountId!==accountId||response.membershipId!==selected.membershipId||response.role!==selected.role||response.schoolId!==selected.schoolId||response.branchId!==selected.branchId)throw Error('Workspace changed during preview request; discard response.');
 return response;
}
export const readFinanceAssessmentPreview=()=>preview();
export const writeFinanceAssessmentPreview=(command:FinanceAssessmentPreviewCommand)=>preview(command);
