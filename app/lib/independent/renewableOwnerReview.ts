/** Read-only review transport. No writer lease, application or publication is authorized. */
import {apiClient} from '../api/apiClient';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {sameSummaryScope} from './renewableReadOnlySummary';
import type {StaffProposal} from './staffProposal';
type Plan=ReturnType<typeof planRenewablePortal>;
export type ReviewRequest={action:'list';page?:string}|{action:'verify';tag:string}|{action:'writer-status';writerSecret?:string};
export type ReviewEntry={tag:string;status:'accepted-unverified'|'origin-unavailable'};
export type ReviewList={entries:ReviewEntry[];nextPageToken:string|null;publicationEnabled:false};
export type ReviewedProposal={tag:string;scope:unknown[];mutation:StaffProposal;permissionCheckedAt:string;status:'verified-for-review';published:false;applicationEnabled:false};
export type WriterStatus={registered:boolean;credentialMatches:boolean;generation:number|null;leaseExpiresAt:string|null;pendingReservations:number;publicationEnabled:false};
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128;
const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid review response');return v as Record<string,unknown>;};
export async function validateReviewResult(request:ReviewRequest,raw:unknown,accountId:string):Promise<ReviewList|ReviewedProposal|WriterStatus>{
 const r=obj(raw);
 if(request.action==='list'){
  if(r.publicationEnabled!==false||!Array.isArray(r.entries)||r.entries.length>25||!(r.nextPageToken===null||typeof r.nextPageToken==='string'&&r.nextPageToken.length>0&&r.nextPageToken.length<=2048))throw Error('Invalid proposal list');
  const entries=r.entries.map((v):ReviewEntry=>{const e=obj(v);if(!hash(e.tag)||e.status!=='accepted-unverified'&&e.status!=='origin-unavailable')throw Error('Invalid proposal list entry');return {tag:e.tag,status:e.status};});
  if(new Set(entries.map(e=>e.tag)).size!==entries.length)throw Error('Duplicate proposal tag');return {entries,nextPageToken:r.nextPageToken,publicationEnabled:false};
 }
 if(request.action==='writer-status'){
  if(r.publicationEnabled!==false||typeof r.registered!=='boolean'||typeof r.credentialMatches!=='boolean'||r.credentialMatches&&(!r.registered||!request.writerSecret)||!Number.isSafeInteger(r.pendingReservations)||Number(r.pendingReservations)<0||!(r.registered?Number.isSafeInteger(r.generation)&&Number(r.generation)>0&&typeof r.leaseExpiresAt==='string'&&Number.isFinite(Date.parse(r.leaseExpiresAt)):r.generation===null&&r.leaseExpiresAt===null))throw Error('Invalid writer status');
  return {registered:r.registered,credentialMatches:r.credentialMatches,generation:r.generation as number|null,leaseExpiresAt:r.leaseExpiresAt as string|null,pendingReservations:r.pendingReservations as number,publicationEnabled:false};
 }
 if(r.applicationEnabled!==false||r.published!==false||r.status!=='verified-for-review'||r.tag!==request.tag||!hash(r.tag)||!Array.isArray(r.scope)||r.scope.length!==6||r.scope[0]!==accountId||!id(r.scope[1])||!id(r.scope[3])||!id(r.scope[4])||!(r.scope[2]==='teacher'&&id(r.scope[5])||r.scope[2]==='branch_admin'&&r.scope[5]===null)||typeof r.permissionCheckedAt!=='string')throw Error('Invalid proposal verification');
 const age=Date.now()-Date.parse(r.permissionCheckedAt);if(!Number.isFinite(age)||age< -5000||age>30000)throw Error('Proposal verification expired');
 const p=obj(r.mutation);if(typeof p.id!=='string'||!/^[a-f0-9-]{36}$/i.test(p.id)||!id(p.studentId)||!id(p.classId)||!(hash(p.baseRevision)||p.baseRevision==='missing'))throw Error('Invalid proposal mutation');
 if(!(p.kind==='score'&&r.scope[2]==='teacher'&&[p.subjectId,p.assessmentId,p.academicPeriodId,p.classSubjectId].every(id)&&typeof p.score==='number'&&Number.isFinite(p.score)&&p.score>=0&&p.score<=10000||p.kind==='attendance'&&r.scope[2]==='teacher'&&id(p.academicStructureId)&&id(p.academicPeriodId)&&typeof p.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&['present','absent','late'].includes(String(p.status))||p.kind==='student_name'&&r.scope[2]==='branch_admin'&&hash(p.baseRevision)&&typeof p.fullName==='string'&&p.fullName.trim().length>0&&p.fullName.length<=300))throw Error('Invalid proposal mutation');
 const bytes=new TextEncoder().encode(JSON.stringify([JSON.stringify(r.scope),p.id]));const tag=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(tag!==r.tag)throw Error('Proposal identity mismatch');
 return {tag,scope:r.scope,mutation:p as StaffProposal,permissionCheckedAt:r.permissionCheckedAt,status:'verified-for-review',published:false,applicationEnabled:false};
}
export async function readRenewableOwnerReview(plan:Plan,request:ReviewRequest,signal:AbortSignal,verify:()=>Promise<Plan>,current:()=>boolean){
 const guard=()=>{signal.throwIfAborted();if(!current()||!navigator.onLine||Date.now()>=plan.expiresAt*1000)throw Error('Owner authorization changed');};
 guard();const m=plan.membership;if(m.role!=='super_admin'||!m.accountId||!m.id||plan.databaseName!==`EleeveonIndependentDB_${plan.licenseId}_baseline_v1`)throw Error('Verified Owner required');
 if(request.action==='verify'&&!hash(request.tag)||request.action==='list'&&request.page!==undefined&&(!request.page||request.page.length>2048)||request.action==='writer-status'&&request.writerSecret!==undefined&&!hash(request.writerSecret))throw Error('Invalid review request');
 const binding={licenseId:plan.licenseId,installationId:plan.installationId,membershipId:m.id,subscriptionId:plan.subscriptionId,periodId:plan.periodId};
 const fresh=async()=>{const next=await verify();guard();if(!sameSummaryScope(plan,next)||Date.now()>=next.expiresAt*1000)throw Error('Owner authorization changed');};
 await fresh();const reply=await apiClient<Record<string,unknown>>('/drive-connection/staff-sync/renewable-owner-review',{method:'POST',body:{...binding,...request},signal,headers:{'Cache-Control':'no-store'}});await fresh();
 if(!reply||reply.accountId!==m.accountId||reply.userId!==plan.userId||reply.action!==request.action||Object.entries(binding).some(([k,v])=>reply[k]!==v))throw Error('Review response scope mismatch');
 const result=await validateReviewResult(request,reply.result,m.accountId);guard();return result;
}
