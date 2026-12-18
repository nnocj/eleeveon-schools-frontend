/** Subject broadsheets use only the assessment subject and eligible roster.
 * A subject-teacher entitlement is separate from the class-report entitlement. */
import { assessmentChoices, eligibleRoster, inScope, text, type RecordRow, type Row, type Choice } from "./contextScoreEntry";
import { computeSubject, type ContextReport, type ReportData, type SubjectResult } from "./contextReportResults";
import { readPublishedContextReport, type PublishedContextReport } from "./publishedContextReport";
import type { Scope } from "../sync/financeAssessmentOutbox";

export type SubjectBroadsheetChoice = Choice & { classId:string; classSubjectId:string; subjectId:string; subjectName:string };
const scoped=(rows:readonly unknown[],scope:Scope)=>rows.filter(r=>inScope(r as Row,scope)) as Row[];
const validStatus=(r:SubjectResult|undefined)=>!!r&&["complete","incomplete","absent","exempt","not-applicable"].includes(r.status)&&
 (r.status!=="complete"||typeof r.percentage==="number"&&Number.isFinite(r.percentage)&&r.percentage>=0&&r.percentage<=100);
function publishedProjection(records:RecordRow[],scope:Scope,choice:Choice){
 const a=choice.assignment;
 const hits=records.filter(r=>r.tableName==="publishedSubjectBroadsheets"&&inScope(r.row,scope)&&
   r.row.id===a.id&&["contextId","classId","classSubjectId","subjectId","academicPeriodId"].every(k=>r.row[k]===a[k])&&
   r.row.configurationRevision===choice.context.revision);
 return hits.length===1?hits[0].row:undefined;
}
export function subjectBroadsheetChoices(records:RecordRow[],scope:Scope,data:ReportData,teacherId?:string):SubjectBroadsheetChoice[]{
 const classes=new Set(scoped(data.classes,scope).map(c=>c.id));
 const cs=scoped(data.classSubjects,scope);
 const assignments=records.filter(r=>r.tableName==="assessmentContextSubjects"&&inScope(r.row,scope)).map(r=>r.row);
 return assignments.flatMap(a=>{
  const matches=cs.filter(c=>c.id===a.classSubjectId&&c.classId===a.classId&&c.subjectId===a.subjectId&&(!c.academicPeriodId||c.academicPeriodId===a.academicPeriodId));
  const choices=assessmentChoices(records,scope,{classId:text(a.classId),classSubjectId:text(a.classSubjectId),subjectId:text(a.subjectId),academicPeriodId:text(a.academicPeriodId)}).filter(c=>c.assignment.id===a.id);
  if(choices.length!==1)return [];
  const choice=choices[0];
  const historicalAdmin=choice.context.status==="published"&&scope.role==="branch_admin";
  if(!historicalAdmin&&(!classes.has(a.classId)||matches.length!==1||
    !(scope.role==="branch_admin"||scope.role==="teacher"&&!!teacherId&&matches[0].teacherId===teacherId)))return [];
  if(assignments.filter(x=>x.contextId===a.contextId&&x.classId===a.classId&&x.academicPeriodId===a.academicPeriodId&&x.subjectId===a.subjectId).length!==1)return [];
  const projection=choice.context.status==="published"&&scope.role==="teacher"?publishedProjection(records,scope,choice):undefined;
  if(choice.context.status==="published"&&(scope.role==="teacher"?!projection:!records.some(r=>r.tableName==="contextReportSnapshots"&&inScope(r.row,scope)&&r.row.contextId===a.contextId&&r.row.classId===a.classId&&r.row.academicPeriodId===a.academicPeriodId)))return [];
  const frozen=historicalAdmin?records.find(r=>r.tableName==="contextReportSnapshots"&&inScope(r.row,scope)&&r.row.contextId===a.contextId&&r.row.classId===a.classId&&r.row.academicPeriodId===a.academicPeriodId)?.row.payload as Row|undefined:undefined;
  const frozenLabels=Array.isArray(frozen?.subjectLabels)?frozen.subjectLabels as Row[]:[];
  return [{...choice,classId:text(a.classId),classSubjectId:text(a.classSubjectId),subjectId:text(a.subjectId),
    subjectName:text(projection?.subjectName)||text(frozenLabels.find(s=>s.id===a.subjectId)?.name)||text(scoped(data.subjects,scope).find(s=>s.id===a.subjectId)?.name)||text(a.subjectId)}];
 });
}
export function buildSubjectContextReport(records:RecordRow[],scope:Scope,data:ReportData,contextId:string,classId:string,classSubjectId:string,teacherId?:string):ContextReport|PublishedContextReport{
 const matches=subjectBroadsheetChoices(records,scope,data,teacherId).filter(c=>c.context.id===contextId&&c.classId===classId&&c.classSubjectId===classSubjectId);
 if(matches.length!==1)throw Error("Choose an assigned assessment subject.");
 const choice=matches[0],{context,subjectId}=choice,period=text(context.academicPeriodId);
 const base={context,period,classId,subjectLabels:[{id:subjectId,name:choice.subjectName}],rules:[] as ContextReport["rules"]};
 if(context.status==="published"){
  if(scope.role==="branch_admin"){
   const frozen=readPublishedContextReport(records,scope,data,contextId,classId);
   const label=frozen.subjectLabels.filter(s=>s.id===subjectId);
   if(label.length!==1)throw Error("Published subject unavailable.");
   const rows=frozen.rows.flatMap(r=>{
    const results=r.results.filter(s=>s.subjectId===subjectId);
    if(results.length!==1||!validStatus(results[0]))throw Error("Published subject results are incomplete.");
    return results[0].status==="not-applicable"?[]:[{studentId:r.studentId,name:r.name,admissionNumber:r.admissionNumber,results,aggregates:[]}];
   });
   return {...base,subjectLabels:label,rows,historical:frozen.historical};
  }
  const r=publishedProjection(records,scope,choice);
  if(!r||!Array.isArray(r.candidates)||r.cohortSize!==r.candidates.length||!r.candidates.length||typeof r.issuedAt!=="number"||!Number.isSafeInteger(r.issuedAt)||r.issuedAt<=0||!text(r.className)||!text(r.periodName)||!text(r.subjectName))throw Error("Published subject unavailable.");
  const seen=new Set<string>();
  const rows=r.candidates.map((raw:unknown)=>{
   const candidate=raw as Row,result=candidate?.result as SubjectResult|undefined,id=text(candidate?.studentId);
   if(!id||seen.has(id)||!validStatus(result)||result!.subjectId!==subjectId||result!.status==="not-applicable")throw Error("Published subject results are incomplete.");
   seen.add(id);
   return {studentId:id,name:text(candidate.name)||id,admissionNumber:text(candidate.admissionNumber),results:[result!],aggregates:[]};
  });
  return {...base,subjectLabels:[{id:subjectId,name:text(r.subjectName)}],rows,historical:{issuedAt:r.issuedAt,className:text(r.className),periodName:text(r.periodName)}};
 }
 const enrolled=new Set(scoped(data.enrollments,scope).filter(e=>e.classId===classId&&e.academicPeriodId===period&&["active","completed","promoted"].includes(text(e.status))).map(e=>e.studentId));
 const students=scoped(data.students,scope).filter(s=>enrolled.has(s.id)&&!!text(s.id));
 const roster=eligibleRoster(students as (Row&{id:unknown})[],records,scope,choice);
 if(new Set(roster.map(r=>r.id)).size!==roster.length)throw Error("Duplicate candidates.");
 const rows=roster.map(s=>({studentId:text(s.id),name:text(s.fullName)||text(s.id),admissionNumber:text(s.admissionNumber),
  results:[computeSubject(choice,text(s.id),records,scope,data)],aggregates:[]}));
 return {...base,rows};
}
