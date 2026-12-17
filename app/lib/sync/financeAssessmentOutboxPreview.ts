import {getSessionGeneration,isSessionGenerationCurrent} from '../auth/sessionGeneration';
import {IS_INDEPENDENT_RUNTIME,isIndependentPwaRoute} from '../independent/runtimeMode';
import {assertAccountId} from './syncConfig';
import {readFinancePortalMembership} from './financePortalMembership';
import {readFinanceAssessmentPreview,writeFinanceAssessmentPreview} from './financeAssessmentPreview';
import {createScoreOutbox,scopeKey,type Scope,type PreviewResponse} from './financeAssessmentOutbox';
import {indexedScoreOutbox} from './financeAssessmentOutboxStorage';
/** Explicit disposable-account preview only. An online, authenticated read is
 * required to open a session. No persistent roster cache or production UI hook. */
export async function openFinanceAssessmentScoreOutbox(){
 if(IS_INDEPENDENT_RUNTIME||isIndependentPwaRoute())throw Error('Cloud preview is prohibited in Independent mode');
 const accountId=assertAccountId(),generation=getSessionGeneration(),selected=readFinancePortalMembership(accountId);
 if(!['branch_admin','teacher'].includes(selected.role)||!selected.schoolId||!selected.branchId)throw Error('Unable to load scores for the current session. Refresh the page.');
 const scope:Scope={accountId,membershipId:selected.membershipId,schoolId:selected.schoolId,branchId:selected.branchId,role:selected.role as Scope['role']};const key=scopeKey(scope);
 const guard=()=>{if(IS_INDEPENDENT_RUNTIME||isIndependentPwaRoute()||!isSessionGenerationCurrent(generation)||assertAccountId()!==accountId)throw Error('Preview session changed');const m=readFinancePortalMembership(accountId);if(scopeKey({accountId,membershipId:m.membershipId,schoolId:m.schoolId??'',branchId:m.branchId??'',role:m.role as Scope['role']})!==key||m.teacherId!==selected.teacherId)throw Error('Preview membership changed');};
 const read=async():Promise<PreviewResponse>=>{guard();const result=await readFinanceAssessmentPreview();guard();if(scopeKey(result as Scope)!==key)throw Error('Preview scope mismatch');return {...result,role:scope.role};};
 await read();guard();
 return createScoreOutbox({scope,guard,store:indexedScoreOutbox(),read,write:async command=>{guard();const response=await writeFinanceAssessmentPreview({...command,payload:{...command.payload}});guard();if(scopeKey(response as Scope)!==key)throw Error('Preview scope mismatch');return {...response,role:scope.role};},now:Date.now,newAttemptId:()=>crypto.randomUUID()});
}
