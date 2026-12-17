import { requirementBalance } from './requirementPlanning';
import type { StudentRequirement, StudentRequirementReceipt } from '../db/modules/finance-assessment.tables';

type Scope = {accountId:string;schoolId:string;branchId:string;classId:string;academicPeriodId:string;studentId:string};
export type DedicatedNoticeLine = {itemKey:string;name:string;kind:'requirement';amount:0;quantity:number;unit:string;required:boolean;instructions:string};
/** Explicit dedicated-only material projection for one recipient and upcoming period.
 * Does not merge legacy supplies, alter money, or write an issued notice. */
export function projectDedicatedNotice(scope:Scope, requirements:readonly StudentRequirement[], receipts:readonly StudentRequirementReceipt[]) {
 if(Object.values(scope).some(v=>typeof v!=='string'||!v.trim()))throw Error('Incomplete notice scope');
 const tenant=(r:{accountId:string;schoolId:string;branchId:string})=>r.accountId===scope.accountId&&r.schoolId===scope.schoolId&&r.branchId===scope.branchId;
 const rows=requirements.filter(r=>!r.isDeleted&&tenant(r)&&r.studentId===scope.studentId&&r.academicPeriodId===scope.academicPeriodId);
 if(!rows.length)throw Error('No dedicated requirements for this student in the upcoming period.');
 if(rows.some(r=>r.classId!==scope.classId))throw Error('Upcoming class differs from the selected class. Review enrolment before printing.');
 const ids=new Set<string>(), lines:DedicatedNoticeLine[]=[];
 let fulfilled=0, inactive=0;
 for(const r of rows){
  if(!r.id||ids.has(r.id)||!r.name?.trim()||!r.unit?.trim()||typeof r.required!=='boolean'||!Number.isSafeInteger(r.quantity)||r.quantity<=0||!['active','waived','cancelled'].includes(r.status))throw Error('Invalid or duplicate requirement record.');
  ids.add(r.id);
  const history=receipts.filter(h=>!h.isDeleted&&h.studentRequirementId===r.id);
  if(history.some(h=>!tenant(h)||h.studentId!==scope.studentId||!Number.isSafeInteger(h.quantity)))throw Error('Receipt scope or quantity mismatch.');
  const balance=requirementBalance(r.quantity,history,r.status);
  if(balance.excess||balance.received<0)throw Error('Receipt balance needs review.');
  if(r.status!=='active'){inactive++;continue;}
  if(!balance.outstanding){fulfilled++;continue;}
  lines.push({itemKey:r.id,name:r.name,kind:'requirement',amount:0,quantity:balance.outstanding,unit:r.unit,required:r.required,instructions:[r.instructions,`Assigned: ${r.quantity}; received: ${balance.received}.`].filter(Boolean).join(' ')});
 }
 return {lines,fulfilled,inactive,assigned:rows.length};
}
