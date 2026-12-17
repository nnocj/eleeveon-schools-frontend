import { getSessionGeneration, isSessionGenerationCurrent } from '../auth/sessionGeneration';
import { IS_INDEPENDENT_RUNTIME,isIndependentPwaRoute } from '../independent/runtimeMode';
import { assertAccountId } from './syncConfig';
import { readFinancePortalMembership } from './financePortalMembership';
import { syncHttp } from './syncHttp';
import {recoverFinanceRequest} from './financePortalRequests';
import type {RequirementTarget} from '../finance/requirementPlanning';
import type {ProspectusTemplate} from '../finance/prospectusTemplates';
import type {FinanceAssessmentTables} from '../db/modules/finance-assessment.tables';
export const financeRequirementsPreviewEnabled=!IS_INDEPENDENT_RUNTIME;
export type FinanceScope={accountId:string;schoolId:string;branchId:string};
export type FinanceCommand={requestId:string}&({action:'assign';payload:{academicPeriodId:string;target:RequirementTarget}&({template:ProspectusTemplate}|{templateId:string})}|{action:'receipt';payload:{requirementId:string;quantity:number;note?:string}}|{action:'reverse';payload:{requirementId:string;reversalOfId:string;note?:string}}|{action:'delete';payload:{tableName:'requirementTemplates'|'studentRequirements';id:string;expectedVersion:number}});
const tables=['requirementTemplates','requirementTemplateItems','requirementAssignments','requirementAssignmentRecipients','studentRequirements','studentRequirementReceipts'] as const;
export type FinancePreviewRow={ [K in typeof tables[number]]:{tableName:K;row:FinanceAssessmentTables[K]} }[typeof tables[number]];
export type FinancePreviewResponse=FinanceScope&{membershipId:string;role:'branch_admin';records:FinancePreviewRow[];replayed?:boolean};
export function openFinanceRequirementsPreview(expected:FinanceScope){
 const generation=getSessionGeneration(),accountId=assertAccountId(),m=readFinancePortalMembership(accountId);
 const guard=()=>{if(!financeRequirementsPreviewEnabled||IS_INDEPENDENT_RUNTIME||isIndependentPwaRoute()||!isSessionGenerationCurrent(generation)||assertAccountId()!==accountId||accountId!==expected.accountId||m.role!=='branch_admin'||m.schoolId!==expected.schoolId||m.branchId!==expected.branchId)throw Error('Dedicated requirements preview is unavailable in this workspace.');const current=readFinancePortalMembership(accountId);if(current.membershipId!==m.membershipId||current.role!==m.role||current.schoolId!==m.schoolId||current.branchId!==m.branchId)throw Error('Workspace changed.');};
 async function request(command?:FinanceCommand){guard();const result=await syncHttp<FinancePreviewResponse>(`/sync/finance-requirements-preview/${command?'write':'read'}`,{method:'POST',body:{...command,accountId,membershipId:m.membershipId}});guard();if(result.accountId!==accountId||result.membershipId!==m.membershipId||result.role!=='branch_admin'||result.schoolId!==expected.schoolId||result.branchId!==expected.branchId||!Array.isArray(result.records)||result.records.some(r=>!tables.includes(r.tableName)||r.row.accountId!==accountId||r.row.schoolId!==expected.schoolId||r.row.branchId!==expected.branchId||r.row.isDeleted))throw Error('Unexpected requirements response.');return result;}
 guard();return {guard,read:()=>request(),write:(c:FinanceCommand)=>recoverFinanceRequest(()=>request(c),guard,{relations:c.action==='assign'})};
}
