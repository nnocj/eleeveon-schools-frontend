import type {VerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {staffCacheScope} from './staffRosterCache';
import {listStaffProposals,markStaffProposalPublished} from './staffProposalQueue';
import {recordRevision} from './recordRevision';
import {staffProposalEnabled} from './managedStaffRevision';
export const managedProposalSyncEnabled=(accountId:string)=>staffProposalEnabled(accountId)&&process.env.NEXT_PUBLIC_ELEEVEON_STAFF_MANAGED_PROPOSAL_SYNC_TEST_ACCOUNT===accountId;
export async function pendingAcknowledgements(identity:VerifiedIndependentIdentity){
 const scope=staffCacheScope(identity.grant);
 return (await listStaffProposals(scope)).filter(e=>e.accepted&&!e.published).slice(0,100).map(e=>e.proposal.id);
}
/** No status from a mere submission response is considered publication. */
export async function applyStaffAcknowledgements(identity:VerifiedIndependentIdentity,ids:string[],raw:unknown,guard:()=>void){
 if(raw===undefined)return;
 if(!Array.isArray(raw)||raw.length>ids.length)throw Error('Invalid publication acknowledgements');
 const g=identity.grant,scope=staffCacheScope(g),serverScope=JSON.stringify([g.accountId,g.membershipId,g.role,g.schoolId,g.branchId,g.teacherId??null]);
 const entries=new Map((await listStaffProposals(scope)).filter(e=>e.accepted).map(e=>[e.proposal.id,e.proposal]));
 const seen=new Set<string>(),verified=[];
 for(const r of raw){guard();if(!r||typeof r.id!=='string'||!ids.includes(r.id)||seen.has(r.id)||!entries.has(r.id))throw Error('Unexpected publication acknowledgement');seen.add(r.id);
  const p=entries.get(r.id)!;const tag=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([serverScope,r.id])))),b=>b.toString(16).padStart(2,'0')).join('');
  if(r.tag!==tag||r.fingerprint!==await recordRevision({tag,p}))throw Error('Publication fingerprint mismatch');verified.push(p);
 }
 for(const p of verified){guard();await markStaffProposalPublished(scope,p);}
}
