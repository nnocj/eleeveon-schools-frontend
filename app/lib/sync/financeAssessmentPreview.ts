import { getSessionGeneration, isSessionGenerationCurrent, subscribeToSessionGeneration } from '../auth/sessionGeneration';
import { assertAccountId } from './syncConfig';
import { readFinancePortalMembership } from './financePortalMembership';
import { syncHttp } from './syncHttp';
import {recoverFinanceRequest} from './financePortalRequests';
import {IS_INDEPENDENT_RUNTIME,isIndependentPwaRoute} from '../independent/runtimeMode';
import {createAssessmentEntryCache,entryIdentityKey,ASSESSMENT_ENTRY_CATALOGUE_KEY,type EntryIdentity,type EntryScope,type EntrySnapshot} from '../assessments/assessmentEntryCache';

const entryCache=createAssessmentEntryCache({
 read:()=>{try{return typeof window==="undefined"?null:window.localStorage.getItem(ASSESSMENT_ENTRY_CATALOGUE_KEY);}catch{return null;}},
 write:raw=>{if(typeof window!=="undefined")window.localStorage.setItem(ASSESSMENT_ENTRY_CATALOGUE_KEY,raw);},
 clear:()=>{if(typeof window!=="undefined")window.localStorage.removeItem(ASSESSMENT_ENTRY_CATALOGUE_KEY);},
});
if(typeof window!=="undefined")subscribeToSessionGeneration(()=>entryCache.clear());
const entryRequests=new Map<string,Promise<EntrySnapshot|undefined>>();
const PREWARM_FRESH_MS=30_000;
function currentEntryIdentity(expected?:EntryScope):EntryIdentity|undefined {
 if(typeof window==="undefined"||IS_INDEPENDENT_RUNTIME||isIndependentPwaRoute())return;
 try{
  const accountId=assertAccountId(),generation=getSessionGeneration(),member=readFinancePortalMembership(accountId);
  if(!isSessionGenerationCurrent(generation)||!member.schoolId||!member.branchId)return;
  const identity:EntryIdentity={accountId,generation,membershipId:member.membershipId,role:member.role,schoolId:member.schoolId,branchId:member.branchId,teacherId:member.teacherId||""};
  entryIdentityKey(identity);
  if(expected&&(["accountId","membershipId","schoolId","branchId","role"] as const).some(k=>identity[k]!==expected[k]))return;
  return identity;
 }catch{return;}
}
export function readCachedAssessmentEntry(scope:EntryScope):EntrySnapshot|undefined {
 const identity=currentEntryIdentity(scope);
 return identity?entryCache.peek(identity):undefined;
}
/** Start the same authenticated read before subject navigation, coalescing
 * background requests. The ordinary read/write methods remain authoritative. */
export function prefetchAssessmentEntry(scope:EntryScope,force=false):Promise<EntrySnapshot|undefined>{
 const identity=currentEntryIdentity(scope);
 if(!identity)return Promise.resolve(undefined);
 const key=entryIdentityKey(identity),cached=entryCache.peek(identity);
 if(!force&&cached?.complete&&Date.now()-cached.capturedAt<PREWARM_FRESH_MS)return Promise.resolve(cached);
 if(typeof navigator!=="undefined"&&!navigator.onLine)return Promise.resolve(cached);
 const existing=entryRequests.get(key);
 if(existing)return existing;
 const work=readFinanceAssessmentPreview().then(()=>readCachedAssessmentEntry(scope));
 entryRequests.set(key,work);
 const done=()=>{if(entryRequests.get(key)===work)entryRequests.delete(key);};
 void work.then(done,done);
 return work;
}


/** Cloud assessment transport using the same authenticated client as ordinary sync. */
export type FinanceAssessmentPreviewTable = 'assessmentContexts'|'assessmentContextSubjects'|'assessmentContextCandidates'|'contextScores'|'aggregateRuleSets';
export type FinanceAssessmentPreviewCommand = {tableName:FinanceAssessmentPreviewTable;localId:string;expectedVersion:number;payload:Record<string,unknown>};
export type FinanceAssessmentPreviewResponse = {accountId:string;membershipId:string;schoolId:string;branchId:string;role:string;records:{tableName:FinanceAssessmentPreviewTable|'contextReportSnapshots'|'publishedSubjectBroadsheets';row:Record<string,unknown>}[]};
async function preview(command?:FinanceAssessmentPreviewCommand):Promise<FinanceAssessmentPreviewResponse>{
 const accountId=assertAccountId(), generation=getSessionGeneration(), selected=readFinancePortalMembership(accountId);
 if(!isSessionGenerationCurrent(generation)||!['branch_admin','teacher'].includes(selected.role)||!selected.schoolId||!selected.branchId)throw Error('Unable to load assessments for the current session.');
 const guard=()=>{const current=readFinancePortalMembership(assertAccountId());
 if(!isSessionGenerationCurrent(generation)||assertAccountId()!==accountId||['membershipId','role','schoolId','branchId','teacherId'].some(k=>current[k as keyof typeof current]!==selected[k as keyof typeof selected]))throw Error('Session changed.');};
 const identity=currentEntryIdentity({accountId,membershipId:selected.membershipId,role:selected.role,schoolId:selected.schoolId,branchId:selected.branchId});
 const request=async(c?:FinanceAssessmentPreviewCommand)=>{
  guard();const ticket=!c&&identity?entryCache.begin(identity):undefined;
  let response:FinanceAssessmentPreviewResponse;
  try{response=await syncHttp<FinanceAssessmentPreviewResponse>(`/sync/finance-assessment-preview/${c?'write':'read'}`,{method:'POST',body:{...c,accountId,membershipId:selected.membershipId}});
  }catch(error){
   const status=Number((error as {status?:number;statusCode?:number})?.status??(error as {statusCode?:number})?.statusCode);
   if(identity&&(status===401||status===403))entryCache.clear(identity);
   throw error;
  }
  guard();if(response.accountId!==accountId||response.membershipId!==selected.membershipId||response.role!==selected.role||response.schoolId!==selected.schoolId||response.branchId!==selected.branchId)throw Error('Session changed.');
  if(identity&&ticket)try{entryCache.commit(identity,ticket,response);}catch{/* Cache is never a transport requirement. */}
  return response;
 };
 if(!command)return request();
 const result=await recoverFinanceRequest(()=>request(command),guard,{relations:selected.role==='branch_admin'&&!(command.tableName==='assessmentContexts'&&command.payload.status==='closed'),reconcile:async()=>{
  const response=await request(),matches=response.records.filter(r=>r.tableName===command.tableName&&r.row.id===command.localId);
  if(command.payload.delete===true)return command.expectedVersion>0&&matches.length===0?{...response,records:[]}:undefined;
  const row=matches[0]?.row;
  const canonical=(value:unknown)=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  if(matches.length===1&&row&&row.version===command.expectedVersion+1&&Object.entries(command.payload).every(([key,value])=>canonical(row[key]??null)===canonical(value??null)))return {...response,records:matches};
  return undefined;
 }});
 guard();
 if(identity)try{entryCache.applyWrite(identity,command,result);}catch{/* A confirmed server write remains successful. */}
 return result;
}
export const readFinanceAssessmentPreview=()=>preview();
export const writeFinanceAssessmentPreview=(command:FinanceAssessmentPreviewCommand)=>preview(command);
