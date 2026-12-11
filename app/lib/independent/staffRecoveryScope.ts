/** Namespace hints are NOT authorization. The Independent host checks the actual
 * signed membership against the selected database before it opens the portal. */
export type StaffRecoveryMembership={accountId?:string|null;id?:string|null;role?:string|null;schoolId?:string|null;branchId?:string|null;teacherId?:string|null};
export const staffRecoveryEnabled=(accountId:string)=>!!accountId&&process.env.NEXT_PUBLIC_ELEEVEON_MANAGED_RECOVERY_TEST_ACCOUNT===accountId&&process.env.NEXT_PUBLIC_ELEEVEON_STAFF_RECOVERY_TEST_ACCOUNT===accountId;
export function staffRecoveryScope(m:StaffRecoveryMembership){
 if(!['teacher','branch_admin'].includes(String(m.role))||!m.accountId||!m.id||!m.schoolId||!m.branchId||m.role==='teacher'&&!m.teacherId)throw new Error('Incomplete staff scope');
 return JSON.stringify([m.accountId,m.id,m.role,m.schoolId,m.branchId,m.role==='teacher'?m.teacherId:null]);
}
export function staffRecoverySuffix(m:StaffRecoveryMembership){return '_staff_recovery_v1_'+encodeURIComponent(staffRecoveryScope(m));}
export function staffDatabaseMatches(name:string,m:StaffRecoveryMembership){return name.startsWith('EleeveonIndependentDB')&&name.endsWith(staffRecoverySuffix(m));}
