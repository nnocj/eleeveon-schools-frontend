/** Separate-assessment adapter for the existing landscape broadsheet engine.
 * No Continuous marks, GPA, attendance or subject results are copied. */
import { aggregateRanks, type ContextReport, type ReportData, type SubjectResult } from "../../../../lib/assessments/contextReportResults";
import type { PublishedContextReport } from "../../../../lib/assessments/publishedContextReport";
import { inScope, text, type RecordRow, type Row } from "../../../../lib/assessments/contextScoreEntry";
import type { Scope } from "../../../../lib/sync/financeAssessmentOutbox";
import { resolveBroadsheetAssessmentReportSettings } from "../../../../lib/assessments/assessmentReportSettings";
import { assessmentHeader, liveBreakdown, subjectPositions } from "./context-student-report";
import { reportBreakdownFromProjection, reportColumnsFromProjection } from "./report-utils";
import type { AssessmentOutcomeStatus, ComputedClassBroadsheet, ComputedSubjectBroadsheet, ReportEngineDataset, ReportHeaderData } from "./report-types";
import type { BroadsheetTemplateSettings } from "../broadsheet-templates/broadsheet-template-types";
type Report = ContextReport|PublishedContextReport;
type Candidate = ContextReport["rows"][number];
export type ContextBroadsheetInput = {
 report:Report; scope:Scope; data:ReportData; records:RecordRow[]; engineDataset:ReportEngineDataset;
 settings:BroadsheetTemplateSettings; rankRuleId:string; generatedAt:number;
};
const missing=Number.NaN;
const round=(n:number)=>Math.round(n*100)/100;
const valid=(r:SubjectResult|undefined):r is SubjectResult & {percentage:number}=>r?.status==="complete"&&typeof r.percentage==="number"&&Number.isFinite(r.percentage)&&r.percentage>=0&&r.percentage<=100;
const status=(r:SubjectResult|undefined):AssessmentOutcomeStatus=>valid(r)?"complete":r&&["absent","exempt","not-applicable"].includes(r.status)?r.status:"incomplete";
const scoped=<T,>(rows:readonly T[],scope:Scope)=>rows.filter(r=>inScope(r as unknown as Row,scope));
function validate(input:ContextBroadsheetInput){
 const {report,scope}=input;
 if(!inScope(report.context,scope)||report.context.academicPeriodId!==report.period||!["open","closed","published"].includes(text(report.context.status))||report.context.status==="published"&&!("historical" in report))throw Error("Assessment unavailable.");
 if(new Set(report.rows.map(r=>r.studentId)).size!==report.rows.length||new Set(report.subjectLabels.map(s=>s.id)).size!==report.subjectLabels.length)throw Error("Duplicate assessment identities.");
}
const stats=(values:number[])=>values.length&&values.every(Number.isFinite)?{highest:Math.max(...values),lowest:Math.min(...values),average:round(values.reduce((a,b)=>a+b,0)/values.length)}:{highest:missing,lowest:missing,average:missing};
function headerInfo(input:ContextBroadsheetInput,kind:"class"|"subject"){
 const report=input.report,history="historical" in report?report.historical:undefined;
 const header=assessmentHeader(input);
 // Signatures stored for Continuous reports must not be reused as approval.
 const clean:ReportHeaderData={...header,resolvedReportCardSignatureImageUrl:undefined,
  schoolBranchSetting:header.schoolBranchSetting?{...header.schoolBranchSetting,reportCardSignatureImage:undefined}:undefined,
  branding:{...header.branding,reportCardSignatureImage:undefined,resolvedReportCardSignatureImageUrl:undefined}};
 const title=(text(report.context.name)||"Assessment")+" — "+(kind==="class"?"Class Broadsheet":"Subject Broadsheet");
 return {header:clean,className:history?.className||header.classData?.name||report.classId,generatedAt:history?.issuedAt||input.generatedAt,
  document:{assessmentDocumentTitle:title,assessmentStatusLabel:history?"Published results":"Assessment preview"},published:!!history};
}
function identity(input:ContextBroadsheetInput,r:Candidate){
 const person=scoped(input.engineDataset.students,input.scope).find(s=>s.id===r.studentId);
 return {studentId:r.studentId,studentName:r.name,admissionNumber:r.admissionNumber,
  resolvedStudentPhotoUrl:text((person as unknown as Row|undefined)?.resolvedStudentPhotoUrl)||person?.photo};
}
const ordered=(rows:Candidate[])=>[...rows].sort((a,b)=>a.name.localeCompare(b.name)||a.studentId.localeCompare(b.studentId));
function rankValues(report:Report,ruleId:string){
 if(!ruleId||!report.rows.every(r=>{const v=r.aggregates.find(a=>a.id===ruleId)?.value;return typeof v==="number"&&Number.isFinite(v);}))return new Map<string,number>();
 return aggregateRanks(report,ruleId);
}
export function buildAssessmentClassBroadsheet(input:ContextBroadsheetInput){
 validate(input);const {report,settings}=input;
 const info=headerInfo(input,"class");
 const columns=report.subjectLabels.map(s=>({classSubjectId:s.id,subjectId:s.id,subjectName:s.name}));
 const rule=report.rules.find(r=>r.id===input.rankRuleId);
 const ranks=rankValues(report,input.rankRuleId);
 const rows=ordered(report.rows).map(r=>{
  const subjects=columns.map(s=>{
   const result=r.results.find(v=>v.subjectId===s.subjectId);
   return {...s,percentage:valid(result)?result.percentage:missing,weightedTotal:missing,
    grade:valid(result)?result.grade||"":"",remark:valid(result)?result.remark||"":"",
    assessmentOutcomeStatus:status(result)};
  });
  const applicable=subjects.filter(s=>s.assessmentOutcomeStatus!=="not-applicable");
  const complete=applicable.length>0&&applicable.every(s=>s.assessmentOutcomeStatus==="complete");
  const total=complete?round(applicable.reduce((n,s)=>n+s.percentage,0)):missing;
  const value=r.aggregates.find(a=>a.id===rule?.id)?.value;
  return {...identity(input,r),subjects,total,average:complete?round(total/applicable.length):missing,attendancePercent:missing,
   position:ranks.get(r.studentId),assessmentAggregateValue:typeof value==="number"&&Number.isFinite(value)?value:undefined};
 });
 const metrics=stats(rows.map(r=>r.average));
 const broadsheet:ComputedClassBroadsheet={...info.document,classId:report.classId,className:info.className,subjectColumns:columns,students:rows,
  assessmentAggregateLabel:rule?.rule.name,highestAverage:metrics.highest,lowestAverage:metrics.lowest,classAverage:metrics.average};
 const resolved:BroadsheetTemplateSettings={...settings,showBroadsheetGPA:false,showBroadsheetAttendance:false,
  showBroadsheetClassPosition:settings.showBroadsheetClassPosition!==false&&ranks.size>0,
  broadsheetGeneratedDateLabel:info.published?"Published on":settings.broadsheetGeneratedDateLabel};
 return {kind:"class" as const,broadsheet,header:info.header,settings:resolved,generatedAt:info.generatedAt,rankAvailable:ranks.size>0};
}
export function buildAssessmentSubjectBroadsheet(input:ContextBroadsheetInput,classSubjectId:string){
 validate(input);const {report,scope,settings}=input;
 if(report.subjectLabels.length!==1||!classSubjectId)throw Error("Choose one subject.");
 const label=report.subjectLabels[0],info=headerInfo(input,"subject");
 const assignment=scoped(input.engineDataset.classSubjects,scope).find(s=>s.id===classSubjectId&&s.classId===report.classId&&s.subjectId===label.id&&(!s.academicPeriodId||s.academicPeriodId===report.period));
 const teacher=!info.published?scoped(input.engineDataset.teachers,scope).find(t=>!!assignment?.teacherId&&t.id===assignment.teacherId):undefined;
 const ranks=subjectPositions(report,label.id);
 const showPapers=settings.showBroadsheetAssessmentBreakdown!==false;
 const showWeighted=settings.showBroadsheetWeightedTotal!==false;
 const reportSettings=resolveBroadsheetAssessmentReportSettings(settings,{enabled:!info.published&&(showPapers||showWeighted)});
 const candidates=ordered(report.rows).filter(r=>r.results.find(s=>s.subjectId===label.id)?.status!=="not-applicable");
 const papers=candidates.map(r=>{
  const result=r.results.find(s=>s.subjectId===label.id);
  return result?liveBreakdown(input,result,r.studentId,reportSettings):undefined;
 });
 const projection=papers.find(p=>p?.computed.reportProjection)?.computed.reportProjection;
 const rows=candidates.map((r,i)=>{
  const result=r.results.find(s=>s.subjectId===label.id),paper=papers[i]?.computed.reportProjection;
  const weighted=paper?.roots.length?round(paper.roots.reduce((n,s)=>n+s.weightedScore,0)):missing;
  return {...identity(input,r),assessmentOutcomeStatus:status(result),breakdown:reportBreakdownFromProjection(paper),weightedTotal:weighted,
   percentage:valid(result)?result.percentage:missing,grade:valid(result)?result.grade||"":"",remark:valid(result)?result.remark||"":"",
   position:ranks.get(r.studentId)};
 });
 const metrics=stats(rows.map(r=>r.percentage));
 const broadsheet:ComputedSubjectBroadsheet={...info.document,classId:report.classId,className:info.className,classSubjectId,subjectId:label.id,subjectName:label.name,teacherName:teacher?.fullName,
  assessmentColumns:showPapers?reportColumnsFromProjection(projection):[],assessmentProjection:showPapers?projection:undefined,assessmentReportSettings:reportSettings,students:rows,
  highestScore:metrics.highest,lowestScore:metrics.lowest,classAverage:metrics.average};
 const resolved:BroadsheetTemplateSettings={...settings,showBroadsheetGPA:false,
  showBroadsheetAssessmentBreakdown:showPapers&&!!projection,
  showBroadsheetWeightedTotal:showWeighted&&!!projection,
  showBroadsheetPosition:settings.showBroadsheetPosition!==false&&ranks.size>0,
  broadsheetGeneratedDateLabel:info.published?"Published on":settings.broadsheetGeneratedDateLabel};
 return {kind:"subject" as const,broadsheet,header:info.header,settings:resolved,generatedAt:info.generatedAt,rankAvailable:ranks.size>0};
}
