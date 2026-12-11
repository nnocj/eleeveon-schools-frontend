import {apiClient} from '../api/apiClient';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {sameSummaryScope} from './renewableReadOnlySummary';
import {renewableProposalScope} from './renewableStaffQueue';
import {staffRecoveryScope} from './staffRecoveryScope';
import {listStaffProposals,reconcileRenewableProposalQueue} from './staffProposalQueue';
import {recordRevision} from './recordRevision';
import type {StaffProposal} from './staffProposal';
type Plan=ReturnType<typeof planRenewablePortal>;
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export async function renewableReceiptFingerprint(scope:string,p:StaffProposal){const bytes=new TextEncoder().encode(JSON.stringify([scope,p.id]));const tag=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');return {tag,fingerprint:await recordRevision({tag,p})};}
export async function reconcileRenewableStaffAcknowledgements(plan:Plan,signal:AbortSignal,verify:()=>Promise<Plan>,current:()=>boolean){
 const guard=()=>{signal.throwIfAborted();if(!current()||!navigator.onLine||Date.now()>=plan.expiresAt*1000)throw Error('Staff authorization changed');};guard();const m=plan.membership;if(!['teacher','branch_admin'].includes(m.role)||!m.accountId||!m.id)throw Error('Verified staff required');
 const fresh=async()=>{const p=await verify();guard();if(!sameSummaryScope(plan,p)||Date.now()>=p.expiresAt*1000)throw Error('Staff authorization changed');};
 const scope=renewableProposalScope(plan),identity=staffRecoveryScope(m),ids=(await listStaffProposals(scope)).filter(e=>e.accepted&&!e.published).slice(0,100).map(e=>e.proposal.id);if(!ids.length)return 0;
 const binding={licenseId:plan.licenseId,installationId:plan.installationId,membershipId:m.id,subscriptionId:plan.subscriptionId,periodId:plan.periodId};await fresh();const r=await apiClient<Record<string,unknown>>('/drive-connection/staff-sync/renewable-acknowledgements',{method:'POST',body:{...binding,proposalIds:ids},signal,headers:{'Cache-Control':'no-store'}});await fresh();
 if(!r||r.accountId!==m.accountId||r.userId!==plan.userId||r.scope!==identity||Object.entries(binding).some(([k,v])=>r[k]!==v)||!Array.isArray(r.receipts)||r.receipts.length>ids.length)throw Error('Publication response binding mismatch');
 const receipts=r.receipts as {id:string;tag:string;fingerprint:string}[];if(receipts.some(x=>!x||!ids.includes(x.id)||!hash(x.tag)||!hash(x.fingerprint))||new Set(receipts.map(x=>x.id)).size!==receipts.length)throw Error('Invalid publication acknowledgement');
 return reconcileRenewableProposalQueue(scope,receipts,fresh,p=>renewableReceiptFingerprint(identity,p),signal);
}
