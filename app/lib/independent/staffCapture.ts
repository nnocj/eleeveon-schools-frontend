import {enqueueStaffProposal} from './staffProposalQueue';
import type {StaffProposal} from './staffProposal';
/** Explicit form adapter. Scope must come from the verified staff session, never form input.
 * Await before reporting queued success. Does not write the ordinary portal database. */
export async function captureStaffMutation(scope:string, proposal:StaffProposal):Promise<string>{
 if(!scope||!proposal.id||!proposal.studentId||!proposal.classId||!proposal.baseRevision||!/^([a-f0-9]{64}|missing)$/.test(proposal.baseRevision))throw Error('Verified scope and base revision required');
 if(proposal.kind==='score'){
  if(!proposal.subjectId||!proposal.assessmentId||!Number.isFinite(proposal.score)||proposal.score<0)throw Error('Invalid score');
 }else if(proposal.kind==='student_name'){
  if(proposal.baseRevision==='missing'||!proposal.fullName.trim()||proposal.fullName.length>300)throw Error('Invalid name');
 }else throw Error('Unsupported mutation');
 return enqueueStaffProposal(scope,proposal);
}
