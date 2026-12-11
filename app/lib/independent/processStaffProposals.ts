import {reconcileProposalReceipts} from './reconcileProposalReceipts';
import {auditProposalReceipts} from './auditProposalReceipts';
import {proposalReceiptId,verifyProposalReceipt} from "./proposalReceipt";
import { rememberSyncFailure, clearSyncFailure } from "./syncFailures";
import {claimJournalWriter} from './journalWriter';
import {flushAtomicJournalQueue} from './flushAtomicJournalQueue';
import {listAtomicJournalEntries} from './atomicJournalQueue';
import type Dexie from 'dexie';
import {apiClient} from '../api/apiClient';
import {applyStaffStudentName} from './applyStaffProposal';
import {applyStaffAttendance} from './applyStaffAttendance';
import {applyExistingStaffScore} from './applyExistingStaffScore';
import {recordRevision} from './recordRevision';
import type {StaffProposal} from './staffProposal';
import type {Context} from './staffMutationPlan';

type Inbox = {proposals: {tag:string;scope:unknown[];mutation:StaffProposal;permissionStatus:string;permissionCheckedAt:string}[];nextPageToken:string|null};
/** Experimental Owner-only cycle. Caller must supply verified active Owner session,
 * reconciled authoritative database and journal key. Never invoke on staff devices. */
export async function processStaffProposals(db:Dexie,accountId:string,deviceId:string,key:CryptoKey,signal:AbortSignal,page?:string){
 if(!db.name.startsWith('EleeveonIndependentDB')||!accountId||!deviceId||!navigator.onLine)throw Error('Online Independent Owner required');
 if(!navigator.locks)throw Error('Web Locks required');
 return navigator.locks.request('eleeveon-proposal-apply:'+accountId,{signal},async()=>{
  await claimJournalWriter(accountId,signal);
  if((await listAtomicJournalEntries(db,accountId)).length)throw Error("Pending authoritative uploads must be reconciled before processing proposals");
  let receiptIssues=await auditProposalReceipts(db,accountId);
  if(receiptIssues.length){await reconcileProposalReceipts(db,accountId,key,signal);receiptIssues=await auditProposalReceipts(db,accountId);}
  if(receiptIssues.length)throw Error(`Historical receipt reconciliation required (${receiptIssues.length} inconsistent receipts): ${receiptIssues[0].reason}`);
  const inbox=await apiClient<Inbox>('/drive-connection/staff-sync/proposals'+(page?'?page='+encodeURIComponent(page):''),{method:'GET',signal});
  const results:{tag:string;status:'applied'|'already-applied'|'blocked';reason?:string}[]=[];
  for(const entry of inbox.proposals){
   signal.throwIfAborted();
   const {tag,scope,mutation:p}=entry;
   try{
    if(entry.permissionStatus!=='verified'||!Array.isArray(scope)||scope.length!==6||scope[0]!==accountId||! /^[a-f0-9]{64}$/.test(tag))throw Error('Permission or scope unavailable');
    const age=Date.now()-Date.parse(entry.permissionCheckedAt);
    if(!Number.isFinite(age)||age< -5000||age>30000)throw Error('Permission verification stale');
    const [,membership,role,schoolId,branchId,teacherId]=scope;
    if(![membership,schoolId,branchId].every(v=>typeof v==='string'&&v.length>0)||typeof schoolId!=='string'||typeof branchId!=='string'||typeof role!=='string')throw Error('Invalid scope');
    if(!p||!p.baseRevision||!p.studentId||!p.classId)throw Error('Invalid mutation');
    const fingerprint=await recordRevision({tag,p});
    const receipt=await db.table('independentAppliedJournals').get(proposalReceiptId(accountId,tag));
    if(receipt){verifyProposalReceipt(receipt,accountId,tag,fingerprint);results.push({tag,status:'already-applied'});continue;}
    const verify=async()=>{
     const fresh=await apiClient<{tag:string;scope:unknown[];mutation:StaffProposal;permissionCheckedAt:string}>('/drive-connection/staff-sync/proposals/verify',{method:'POST',body:{tag},signal});
     if(fresh.tag!==tag||await recordRevision(fresh.scope)!==await recordRevision(scope)||await recordRevision({tag,p:fresh.mutation})!==fingerprint)throw Error('Proposal changed during verification');
     await claimJournalWriter(accountId,signal);
     signal.throwIfAborted();
    };
    const context:Context={accountId,schoolId,branchId,role,...(typeof teacherId==='string'?{teacherId}:{}),studentId:p.studentId,classId:p.classId,currentRevision:p.baseRevision,authorized:true};
    signal.throwIfAborted();
    if(p.kind==='student_name'&&role==='branch_admin'){await verify();await applyStaffStudentName(db,accountId,deviceId,key,tag,p,context);}
    else if(p.kind==='score'&&role==='teacher'){
     const subject=await db.table('classSubjects').get(p.classSubjectId);
     const item=await db.table('assessmentStructureItems').get(p.assessmentId);
     const matches=await db.table('assessmentApplicabilities').filter(r=>r.accountId===accountId&&r.schoolId===schoolId&&r.branchId===branchId&&r.classSubjectId===p.classSubjectId&&r.isDeleted!==true&&r.active!==false).toArray();
     if(!subject||!item||matches.length!==1)throw Error('Authoritative assessment context unavailable or ambiguous');
     signal.throwIfAborted();
     if(Date.now()-Date.parse(entry.permissionCheckedAt)>30000)throw Error('Permission verification stale');
     await verify();
     await applyExistingStaffScore(db,deviceId,key,tag,{...p,baseRevision:p.baseRevision},context,subject,matches[0],item);
    }else if(p.kind==='attendance'&&role==='teacher'){await verify();await applyStaffAttendance(db,deviceId,key,tag,{...p,baseRevision:p.baseRevision},context);}
    else throw Error('Unsupported mutation');
    await flushAtomicJournalQueue(db,accountId,signal);
    if((await listAtomicJournalEntries(db,accountId)).length)throw Error('Authoritative publication pending');
    await clearSyncFailure(db,accountId,'proposal',tag);
    results.push({tag,status:'applied'});
   }catch(e){if(signal.aborted)throw e;if(/^[a-f0-9]{64}$/.test(tag))await rememberSyncFailure(db,accountId,'proposal',tag,e);results.push({tag,status:'blocked',reason:e instanceof Error?e.message:'Application failed'});if((await listAtomicJournalEntries(db,accountId)).length)break;}
  }
  return {results,nextPageToken:inbox.nextPageToken};
 });
}
