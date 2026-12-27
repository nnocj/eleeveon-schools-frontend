/** Read-only certificate eligibility, using exactly the report engines. */
import {buildClassReports,getClassSubjectsForReport} from "../reports/engine/report-engine";
import type {ReportEngineDataset,StudentSubjectResult} from "../reports/engine/report-types";
import {aggregateRanks,buildContextReport,reportChoices,type ReportData,type ContextReport} from "../../../lib/assessments/contextReportResults";
import {publishedReportChoices,readPublishedContextReport} from "../../../lib/assessments/publishedContextReport";
import {assessmentOptions} from "../../../lib/assessments/contextReportSelection";
import type {RecordRow} from "../../../lib/assessments/contextScoreEntry";
import type {Scope} from "../../../lib/sync/financeAssessmentOutbox";
export type Basis={assessment:string;period:string;metric:string;comparison:"atLeast"|"atMost"|"exact"|"between";minimum:string;maximum:string};
export const emptyBasis:Basis={assessment:"manual",period:"",metric:"average",comparison:"atLeast",minimum:"80",maximum:"100"};
export type BasisMetric={id:string;label:string};
export type BasisResult={metrics:BasisMetric[];values:Map<string,number>;population:number;warning:string};
const complete=(r:StudentSubjectResult)=>r.assessmentOutcomeStatus?r.assessmentOutcomeStatus==="complete":!!r.assessmentProjection?.roots.length&&r.assessmentProjection.roots.every(n=>n.complete);
const numeric=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const sum=(values:number[])=>Math.round(values.reduce((a,b)=>a+b,0)*100)/100;
export function reportData(d:ReportEngineDataset):ReportData{
 return {structures:d.assessmentStructures,items:d.assessmentStructureItems,gradeRules:d.gradeRules,students:d.students,enrollments:d.studentEnrollments,classes:d.classes,subjects:d.subjects,classSubjects:d.classSubjects,classTeachers:d.classTeachers} as unknown as ReportData;
}
export function certificateContextOptions(records:RecordRow[],scope:Scope,d:ReportEngineDataset,classIds:string[]){
 const data=reportData(d);return assessmentOptions([...reportChoices(records,scope,data).filter(c=>c.context.status!=="published"),...publishedReportChoices(records,scope,data)].filter(c=>classIds.includes(c.classId)));
}
export function certificateBasisResults(dataset:ReportEngineDataset,scope:Scope,records:RecordRow[],classIds:string[],basis:Basis):BasisResult{
 const metrics=new Map<string,string>([["total","Total score"],["average","Average (%)"],["position","Class position"],["gpa","Overall GPA"]]),values=new Map<string,number>(),seen=new Set<string>(),duplicates=new Set<string>();let warning="";
 const add=(id:string,v:unknown)=>{if(seen.has(id)){duplicates.add(id);values.delete(id);return;}seen.add(id);if(numeric(v))values.set(id,v);};
 if(basis.assessment==="manual")return {metrics:[],values,population:0,warning:""};
 if(basis.assessment==="continuous"){
  const period=dataset.academicPeriods.find(p=>p.id===basis.period);if(!period)return {metrics:[],values,population:0,warning:"Select an academic period."};
  for(const classId of classIds){
   const filter={branchId:scope.branchId,academicStructureId:period.academicStructureId,academicPeriodId:period.id,classId,sortMode:"position" as const};
   const subjects=getClassSubjectsForReport(dataset,filter);
   for(const cs of subjects){const sub=dataset.subjects.find(s=>s.id===cs.subjectId);metrics.set("subject:"+cs.subjectId,(sub?.name||cs.name||"Subject")+" (%)");}
   const reports=buildClassReports(dataset,filter);const full=reports.length>0&&reports.every(r=>r.subjectResults.length>0&&r.subjectResults.every(complete));
   for(const report of reports){
    const all=report.subjectResults.length>0&&report.subjectResults.every(complete);
    const subject=report.subjectResults.find(r=>"subject:"+r.subjectId===basis.metric);
    add(report.studentId,basis.metric.startsWith("subject:")?subject&&complete(subject)?subject.percentage:undefined:basis.metric==="position"?full?report.overallPosition:undefined:all?basis.metric==="total"?report.total:basis.metric==="average"?report.average:basis.metric==="gpa"?report.overallGPA:undefined:undefined);
   }
  }
 }else{
  metrics.delete("gpa");const data=reportData(dataset);
  const choices=[...reportChoices(records,scope,data).filter(c=>c.context.status!=="published"),...publishedReportChoices(records,scope,data)].filter(c=>c.context.id===basis.assessment&&classIds.includes(c.classId));
  if(!choices.length)return {metrics:[],values,population:0,warning:"Load the selected assessment results first."};
  for(const choice of choices){
   let report:ContextReport;try{report=choice.context.status==="published"?readPublishedContextReport(records,scope,data,basis.assessment,choice.classId):buildContextReport(records,scope,data,basis.assessment,choice.classId);}catch(e){warning=e instanceof Error?e.message:"Assessment results are unavailable.";continue;}
   for(const sub of report.subjectLabels)metrics.set("subject:"+sub.id,sub.name+" (%)");
   for(const rule of report.rules){const label=rule.rule.name||"Aggregate";metrics.set("aggregate:"+rule.id,label);metrics.set("aggregateRank:"+rule.id,label+" position");}
   const totals=report.rows.map(r=>{const subjects=r.results.filter(s=>s.status!=="not-applicable");return {id:r.studentId,total:subjects.length&&subjects.every(s=>s.status==="complete"&&numeric(s.percentage))?sum(subjects.map(s=>s.percentage!)):undefined,subjects:subjects.length};});
   const ranks=new Map<string,number>();if(totals.length&&totals.every(t=>numeric(t.total))){const sorted=[...totals].sort((a,b)=>b.total!-a.total!);let rank=0;sorted.forEach((r,i)=>{if(i===0||r.total!==sorted[i-1].total)rank=i+1;ranks.set(r.id,rank);});}
   const aggregateRank=basis.metric.startsWith("aggregateRank:")?aggregateRanks(report,basis.metric.slice(14)):undefined;
   for(const row of report.rows){const t=totals.find(a=>a.id===row.studentId),subject=row.results.find(r=>"subject:"+r.subjectId===basis.metric),agg=row.aggregates.find(a=>"aggregate:"+a.id===basis.metric);
    add(row.studentId,basis.metric==="total"?t?.total:basis.metric==="average"?numeric(t?.total)&&t!.subjects?Math.round(t!.total!/t!.subjects*100)/100:undefined:basis.metric==="position"?ranks.get(row.studentId):basis.metric.startsWith("subject:")?subject?.status==="complete"?subject.percentage:undefined:basis.metric.startsWith("aggregateRank:")?aggregateRank?.get(row.studentId):agg?.status==="complete"?agg.value:undefined);
   }
  }
 }
 if(duplicates.size)warning="Some students have conflicting class records and were excluded.";
 return {metrics:[...metrics].map(([id,label])=>({id,label})),values,population:seen.size,warning};
}
export function matchesCertificateBasis(basis:Basis,value:number|undefined){
 if(basis.assessment==="manual")return true;
 if(!numeric(value)||!basis.minimum.trim()||!Number.isFinite(Number(basis.minimum)))return false;
 const min=Number(basis.minimum),max=Number(basis.maximum);
 return basis.comparison==="atLeast"?value>=min:basis.comparison==="atMost"?value<=min:basis.comparison==="exact"?value===min:!!basis.maximum.trim()&&Number.isFinite(max)&&min<=max&&value>=min&&value<=max;
}
