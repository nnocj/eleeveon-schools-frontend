/** Explicit online pilot transport. Does not write records, mark publication or
 * create proposals from redacted data. Caller retains the same ID and revision
 * across retries; ordinary portal capture remains disabled. */
import {apiClient} from '../api/apiClient';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {sameSummaryScope} from './renewableReadOnlySummary';
import {staffRecoveryScope} from './staffRecoveryScope';
import type {StaffProposal} from './staffProposal';
type Plan=ReturnType<typeof planRenewablePortal>;
export async function submitRenewableStaffProposal(plan:Plan,proposal:StaffProposal,signal:AbortSignal,verify:()=>Promise<Plan>,current:()=>boolean){
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Renewable staff authorization changed');};
 guard();const m=plan.membership;
 if(!m.accountId||!m.id||!['teacher','branch_admin'].includes(m.role)||!proposal||! /^[a-f0-9-]{36}$/i.test(proposal.id)||!proposal.baseRevision||! /^(missing|[a-f0-9]{64})$/.test(proposal.baseRevision)||!proposal.studentId||!proposal.classId)throw Error('Verified staff proposal required');
 if(m.role==='teacher'&&proposal.kind!=='score'&&proposal.kind!=='attendance'||m.role==='branch_admin'&&(proposal.kind!=='student_name'||proposal.baseRevision==='missing')||proposal.kind==='attendance'&&!plan.features.attendance)throw Error('Proposal outside signed permissions');
 if(!navigator.onLine)throw Error('Online proposal submission required');
 const draft=structuredClone(proposal);
 const binding={licenseId:plan.licenseId,installationId:plan.installationId,membershipId:m.id,subscriptionId:plan.subscriptionId,periodId:plan.periodId};
 const assertFresh=async()=>{const fresh=await verify();guard();if(!sameSummaryScope(plan,fresh)||Date.now()>=fresh.expiresAt*1000)throw Error('Renewable staff authorization changed');};
 const bytes=new TextEncoder().encode(JSON.stringify([staffRecoveryScope(m),draft.id]));
 const tag=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 await assertFresh();
 const response=await apiClient<Record<string,unknown>>('/drive-connection/staff-sync/renewable-proposals',{method:'POST',body:{...binding,proposal:draft},signal,headers:{'Cache-Control':'no-store'}});
 await assertFresh();
 if(!response||response.accepted!==true||response.published!==false||response.id!==draft.id||response.tag!==tag||response.accountId!==m.accountId||response.userId!==plan.userId||Object.entries(binding).some(([k,v])=>response[k]!==v))throw Error('Renewable proposal receipt mismatch');
 return {accepted:true as const,published:false as const,id:draft.id,tag};
}
