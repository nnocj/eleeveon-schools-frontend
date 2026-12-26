import type {ClassSubject} from "../../../../lib/db/db";

type SubjectFilters={
 branchId?:string; classId?:string; academicStructureId?:string;
 academicPeriodId?:string; classSubjectId?:string;
};
const offeringKey=(row:ClassSubject)=>JSON.stringify([row.accountId,row.schoolId,row.branchId,row.classId,row.academicStructureId,row.subjectId]);

/**
 * An unbound academicPeriodId means "All periods / not specific" in Subject
 * Setup. Match these offerings within their own academic structure. Preserve
 * existing term-specific overrides, including explicit inactive overrides.
 * Only use the selected subject ID after resolving overrides.
 */
export function reportClassSubjects(rows:readonly ClassSubject[],filters:SubjectFilters):ClassSubject[]{
 const scoped=rows.filter(row=>!row.isDeleted&&
  (!filters.branchId||row.branchId===filters.branchId)&&
  (!filters.classId||row.classId===filters.classId)&&
  (!filters.academicStructureId||row.academicStructureId===filters.academicStructureId)&&
  (!filters.academicPeriodId||row.academicPeriodId===filters.academicPeriodId||(!row.academicPeriodId&&!!filters.academicStructureId)));
 const overrides=new Set(filters.academicPeriodId?scoped.filter(r=>r.academicPeriodId===filters.academicPeriodId).map(offeringKey):[]);
 return scoped.filter(row=>row.active!==false&&
  (!filters.academicPeriodId||row.academicPeriodId||!overrides.has(offeringKey(row)))&&
  (!filters.classSubjectId||row.id===filters.classSubjectId));
}
