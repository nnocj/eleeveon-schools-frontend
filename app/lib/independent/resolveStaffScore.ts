/** Fail-closed preflight. All context rows must be loaded from authoritative storage,
 * not from the proposal. Does not grant permission or commit a mutation. */
export type ScoreTarget = {studentId:string;classId:string;subjectId:string;assessmentId:string;academicPeriodId:string;classSubjectId:string;score:number};
type Row = Record<string,unknown>;
export function resolveStaffScore(p:ScoreTarget, scope:{accountId:string;schoolId:string;branchId:string}, subject:Row, applicability:Row, item:Row, entries:Row[]):Row|undefined {
 const scoped=(r:Row)=>r.accountId===scope.accountId&&r.schoolId===scope.schoolId&&r.branchId===scope.branchId&&r.isDeleted!==true&&r.active!==false;
 if(!scope.accountId||!scope.schoolId||!scope.branchId||![p.studentId,p.classId,p.subjectId,p.assessmentId,p.academicPeriodId,p.classSubjectId].every(x=>typeof x==='string'&&x.length>0))throw Error('Missing score context');
 if(![subject,applicability,item].every(scoped)||subject.id!==p.classSubjectId||subject.classId!==p.classId||subject.subjectId!==p.subjectId||subject.academicPeriodId!==p.academicPeriodId||applicability.classSubjectId!==subject.id||applicability.locked===true||!applicability.assessmentStructureId||item.assessmentStructureId!==applicability.assessmentStructureId||item.id!==p.assessmentId)throw Error('Assessment scope mismatch');
 if(item.entryMode!=='direct'||typeof item.maxScore!=='number'||!Number.isFinite(item.maxScore)||item.maxScore<=0||!Number.isFinite(p.score)||p.score<0||p.score>item.maxScore)throw Error('Unsupported assessment or score');
 const matches=entries.filter(r=>r.studentId===p.studentId&&r.subjectId===p.subjectId&&r.academicPeriodId===p.academicPeriodId&&r.assessmentStructureItemId===p.assessmentId);
 if(matches.length>1)throw Error('Ambiguous score record');
 const row=matches[0];
 if(row&&(!scoped(row)||row.classId!==p.classId||row.classSubjectId!==p.classSubjectId||row.assessmentStructureId!==item.assessmentStructureId||row.locked===true||row.published===true))throw Error('Score record unavailable');
 return row;
}
