import { getSessionGeneration, isSessionGenerationCurrent } from '../auth/sessionGeneration';
import { assertAccountId } from './syncConfig';
import { readFinancePortalMembership } from './financePortalMembership';
import { syncHttp } from './syncHttp';
import {recoverFinanceRequest} from './financePortalRequests';

/** Cloud assessment transport using the same authenticated client as ordinary sync. */
export type FinanceAssessmentPreviewTable = 'assessmentContexts'|'assessmentContextSubjects'|'assessmentContextCandidates'|'contextScores'|'aggregateRuleSets';
export type FinanceAssessmentPreviewCommand = {tableName:FinanceAssessmentPreviewTable;localId:string;expectedVersion:number;payload:Record<string,unknown>};
export type FinanceAssessmentPreviewResponse = {accountId:string;membershipId:string;schoolId:string;branchId:string;role:string;records:{tableName:FinanceAssessmentPreviewTable|'contextReportSnapshots';row:Record<string,unknown>}[]};
async function preview(command?:FinanceAssessmentPreviewCommand):Promise<FinanceAssessmentPreviewResponse>{
 const accountId=assertAccountId(), generation=getSessionGeneration(), selected=readFinancePortalMembership(accountId);
 if(!isSessionGenerationCurrent(generation)||!['branch_admin','teacher'].includes(selected.role)||!selected.schoolId||!selected.branchId)throw Error('Unable to load assessments for the current session.');
 const guard=()=>{const current=readFinancePortalMembership(assertAccountId());
 if(!isSessionGenerationCurrent(generation)||assertAccountId()!==accountId||['membershipId','role','schoolId','branchId','teacherId'].some(k=>current[k as keyof typeof current]!==selected[k as keyof typeof selected]))throw Error('Session changed.');};
 const request=async(c?:FinanceAssessmentPreviewCommand)=>{
  guard();const response=await syncHttp<FinanceAssessmentPreviewResponse>(`/sync/finance-assessment-preview/${c?'write':'read'}`,{method:'POST',body:{...c,accountId,membershipId:selected.membershipId}});
  guard();if(response.accountId!==accountId||response.membershipId!==selected.membershipId||response.role!==selected.role||response.schoolId!==selected.schoolId||response.branchId!==selected.branchId)throw Error('Session changed.');
  return response;
 };
 if(!command)return request();
 return recoverFinanceRequest(()=>request(command),guard,{relations:selected.role==='branch_admin',reconcile:async()=>{
  const response=await request(),matches=response.records.filter(r=>r.tableName===command.tableName&&r.row.id===command.localId);
  if(command.payload.delete===true)return command.expectedVersion>0&&matches.length===0?{...response,records:[]}:undefined;
  const row=matches[0]?.row;
  const canonical=(value:unknown)=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  if(matches.length===1&&row&&row.version===command.expectedVersion+1&&Object.entries(command.payload).every(([key,value])=>canonical(row[key]??null)===canonical(value??null)))return {...response,records:matches};
  return undefined;
 }});

}
export const readFinanceAssessmentPreview=()=>preview();
export const writeFinanceAssessmentPreview=(command:FinanceAssessmentPreviewCommand)=>preview(command);
