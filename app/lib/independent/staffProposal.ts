import {apiClient} from '../api/apiClient';
export type StaffProposal={baseRevision?:string}&({id:string;studentId:string;classId:string;kind:'score';subjectId:string;assessmentId:string;academicPeriodId:string;classSubjectId:string;score:number}|{id:string;studentId:string;classId:string;kind:'student_name';fullName:string}|{id:string;studentId:string;classId:string;kind:'attendance';academicStructureId:string;academicPeriodId:string;date:string;status:'present'|'absent'|'late'});
/** Caller must retain the same proposal ID across retries. Acceptance is not application. */
export type ProposalInstallation={licenseId:string;installationId:string};
export async function submitStaffProposal(proposal:StaffProposal,signal?:AbortSignal,binding?:ProposalInstallation){
 const result=await apiClient<{accepted:boolean;id:string}>('/drive-connection/staff-sync/proposals',{method:'POST',body:binding?{...proposal,...binding}:proposal,signal});
 if(!result.accepted||result.id!==proposal.id)throw new Error('Proposal receipt mismatch');return result;
}
