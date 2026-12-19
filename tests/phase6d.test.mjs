import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const fixtureDir=new URL("./fixtures/report-baseline/",import.meta.url);
registerHooks({resolve(specifier,context,next){
 if(specifier.startsWith(".")&&context.parentURL&&!specifier.endsWith(".ts")){
  const target=new URL(specifier+".ts",context.parentURL);
  if(existsSync(fileURLToPath(target)))return next(target.href,context);
  if(specifier.endsWith("/lib/assessments"))return next(new URL("assessments/index.ts",fixtureDir).href,context);
  const file=specifier.split("/").at(-1)+".ts";
  for(const folder of ["assessments","sync","engine","backend"]){
   const fixture=new URL(folder+"/"+file,fixtureDir);
   if(existsSync(fileURLToPath(fixture)))return next(fixture.href,context);
  }
 }
 return next(specifier,context);
}});
const {subjectBroadsheetChoices,buildSubjectContextReport}=await import("../frontend/app/lib/assessments/contextSubjectBroadsheet.ts");
const {buildAssessmentClassBroadsheet,buildAssessmentSubjectBroadsheet}=await import("../frontend/app/branch-admin/modules/reports/engine/context-broadsheet.ts");
const {assessmentBroadsheetScore}=await import("../frontend/app/branch-admin/modules/reports/broadsheet-templates/broadsheet-template-utils.ts");
const {visiblePreviewRows,PREVIEW_TABLES,publishedSubjectPreviewRows}=await import("../backend/src/sync/finance-assessment-preview.ts");
const {reportChoices}=await import("./fixtures/report-baseline/assessments/contextReportResults.ts");
const tenant={accountId:"account",schoolId:"school",branchId:"branch"};
const row=r=>({...tenant,active:true,isDeleted:false,...r});
const admin={...tenant,membershipId:"admin",role:"branch_admin"};
const teacher={...tenant,membershipId:"teacher-m",role:"teacher"};
const membership={...tenant,id:"teacher-m",userId:"user",teacherId:"teacher",role:"teacher",active:true,status:"active"};
const context=row({id:"mock",name:"Mock 1",academicPeriodId:"term",status:"open",revision:2});
const classes=[row({id:"class",name:"Basic 9"})];
const students=[row({id:"a",fullName:"Current A",admissionNumber:"NEW-A",photo:"/a.png"}),row({id:"b",fullName:"Current B"}),row({id:"c",fullName:"Current C"}),row({id:"foreign",branchId:"foreign",fullName:"Foreign"})];
const classSubjects=[row({id:"cs-m",classId:"class",subjectId:"math",teacherId:"teacher",academicPeriodId:"term"}),row({id:"cs-e",classId:"class",subjectId:"english",teacherId:"other",academicPeriodId:"term"})];
const subjects=[row({id:"math",name:"Mathematics"}),row({id:"english",name:"English"})];
const enrollments=students.slice(0,3).map(s=>row({id:"e-"+s.id,studentId:s.id,classId:"class",academicPeriodId:"term",status:"active"}));
const structures=[row({id:"exam",name:"Exam"})];
const items=[row({id:"paper",assessmentStructureId:"exam",name:"Paper 1",entryMode:"direct",itemType:"scored_item",weight:100,maxScore:100,order:1,reportVisibility:"show",parentItemId:null})];
const assignments=classSubjects.map(c=>row({id:"assignment-"+c.subjectId,contextId:"mock",academicPeriodId:"term",classId:"class",classSubjectId:c.id,subjectId:c.subjectId,assessmentStructureId:"exam",gradingStructureId:"grading",candidateMode:c.subjectId==="math"?"selected":"all"}));
const candidates=["a","b"].map(studentId=>row({id:"candidate-"+studentId,contextId:"mock",academicPeriodId:"term",classId:"class",studentId}));
const scores=[row({id:"score-a",contextId:"mock",contextSubjectId:"assignment-math",academicPeriodId:"term",classId:"class",classSubjectId:"cs-m",subjectId:"math",studentId:"a",assessmentStructureItemId:"paper",status:"scored",score:0}),row({id:"score-b",contextId:"mock",contextSubjectId:"assignment-math",academicPeriodId:"term",classId:"class",classSubjectId:"cs-m",subjectId:"math",studentId:"b",assessmentStructureItemId:"paper",status:"absent"})];
const table=(tableName,row)=>({tableName,row});
const records=[table("assessmentContexts",context),...assignments.map(r=>table("assessmentContextSubjects",r)),...candidates.map(r=>table("assessmentContextCandidates",r)),...scores.map(r=>table("contextScores",r))];
const data={classes,subjects,students,classSubjects,enrollments,classTeachers:[],structures,items,gradeRules:[]};
const period=row({id:"term",name:"Term 2",academicStructureId:"year",startDate:"2026-01-01",endDate:"2026-04-01",order:2});
const engineDataset={schools:[row({id:"school",name:"Example School"})],branches:[row({id:"branch",name:"Campus"})],
 schoolBranchSettings:[row({id:"branding",primaryColor:"#662299",logo:"/logo.png",fontFamily:"Georgia"})],
 academicPeriods:[period],academicStructures:[row({id:"year",name:"2026"})],students,teachers:[row({id:"teacher",fullName:"Current teacher"})],classes,subjects,classSubjects,classTeachers:[],studentEnrollments:enrollments,
 assessmentStructures:structures,assessmentStructureItems:items,assessmentEntries:[row({studentId:"a",classSubjectId:"cs-m",score:100})],assessmentApplicabilities:[],gradingStructures:[],gradeRules:[],attendance:[],studentAttendanceSummaries:[],computedResults:[],reportCards:[],reportCardItems:[],parents:[],studentParents:[]};
const report={context,period:"term",classId:"class",subjectLabels:[{id:"math",name:"Frozen Mathematics"},{id:"english",name:"Frozen English"}],
 rules:[{id:"best",rule:{name:"Best aggregate",direction:"lowest"}}],
 rows:[{studentId:"a",name:"Original A",admissionNumber:"OLD-A",results:[{subjectId:"math",status:"complete",percentage:0,grade:"F"},{subjectId:"english",status:"complete",percentage:80,grade:"A"}],aggregates:[{id:"best",value:6}]},
 {studentId:"b",name:"Original B",admissionNumber:"OLD-B",results:[{subjectId:"math",status:"absent"},{subjectId:"english",status:"exempt"}],aggregates:[{id:"best",value:12}]},
 {studentId:"c",name:"Original C",admissionNumber:"OLD-C",results:[{subjectId:"math",status:"not-applicable"},{subjectId:"english",status:"complete",percentage:70}],aggregates:[{id:"best",value:3}]}]};
const settings={showBroadsheetPosition:true,showBroadsheetClassPosition:true,showBroadsheetAssessmentBreakdown:true,showBroadsheetWeightedTotal:true,showBroadsheetGPA:true,showBroadsheetAttendance:true,showBroadsheetGrade:true,showBroadsheetStudentPhoto:true,showBroadsheetLogo:true};
const input={report,scope:admin,data,records,engineDataset,settings,rankRuleId:"best",generatedAt:123};
const pubContext={...context,status:"published"};
const snapshots=report.rows.map(r=>row({id:"snap-"+r.studentId,contextId:"mock",academicPeriodId:"term",classId:"class",studentId:r.studentId,configurationRevision:2,issuedAt:456,
 payload:{format:"eleeveon-published-assessment-v1",cohortSize:3,className:"Original Basic 9",periodName:"Original Term",subjectLabels:report.subjectLabels,rules:report.rules,row:r}}));
const stored={assessmentContexts:[pubContext],assessmentContextSubjects:assignments,assessmentContextCandidates:candidates,contextScores:scores,contextReportSnapshots:snapshots,classSubjects,classTeachers:[],studentEnrollments:enrollments};
test("assigned subject teacher sees own subject, not another teacher's or full class",()=>{
 assert.deepEqual(subjectBroadsheetChoices(records,teacher,data,"teacher").map(c=>c.classSubjectId),["cs-m"]);
 assert.equal(reportChoices(records,teacher,data,"teacher").length,0);
 assert.equal(subjectBroadsheetChoices(records,teacher,data,"other")[0].classSubjectId,"cs-e");
 assert.throws(()=>buildSubjectContextReport(records,teacher,data,"mock","class","cs-e","teacher"));
 assert.equal(subjectBroadsheetChoices(records,admin,data).length,2);
 assert.equal(subjectBroadsheetChoices(records,{...teacher,branchId:"foreign"},data,"teacher").length,0);
});
test("subject computation uses selected candidate roster, explicit zero and absence",()=>{
 const r=buildSubjectContextReport(records,teacher,data,"mock","class","cs-m","teacher");
 assert.deepEqual(r.rows.map(r=>r.studentId),["a","b"]);
 assert.equal(r.rows[0].results[0].percentage,0);assert.equal(r.rows[0].results[0].status,"complete");
 assert.equal(r.rows[1].results[0].status,"absent");
 assert.equal(r.rules.length,0);assert.equal(r.rows[0].aggregates.length,0);
});
test("class template dataset keeps status, real zero, scoped branding, aggregate label and optional ranking",()=>{
 const sheet=buildAssessmentClassBroadsheet(input);
 assert.equal(sheet.header.branding.logo,"/logo.png");assert.equal(sheet.header.branding.primaryColor,"#662299");
 assert.equal(sheet.broadsheet.assessmentDocumentTitle,"Mock 1 — Class Broadsheet");
 assert.equal(sheet.broadsheet.students[0].subjects[0].percentage,0);
 assert.equal(sheet.broadsheet.students[0].total,80);assert.equal(sheet.broadsheet.students[0].average,40);
 assert.equal(sheet.broadsheet.students[1].subjects[0].assessmentOutcomeStatus,"absent");
 assert.equal(sheet.broadsheet.students[1].subjects[1].assessmentOutcomeStatus,"exempt");
 assert.equal(sheet.broadsheet.students[2].subjects[0].assessmentOutcomeStatus,"not-applicable");
 assert.ok(Number.isNaN(sheet.broadsheet.students[1].average));assert.ok(Number.isNaN(sheet.broadsheet.classAverage));
 assert.equal(sheet.broadsheet.students[2].average,70);
 assert.equal(sheet.broadsheet.assessmentAggregateLabel,"Best aggregate");assert.equal(sheet.broadsheet.students[2].assessmentAggregateValue,3);
 assert.equal(sheet.broadsheet.students[2].position,1);assert.equal(sheet.broadsheet.students[0].position,2);
 assert.equal(sheet.settings.showBroadsheetAttendance,false);assert.equal(sheet.settings.showBroadsheetGPA,false);
 assert.equal(sheet.settings.showBroadsheetLogo,true);assert.equal(sheet.settings.showBroadsheetStudentPhoto,true);
});
test("missing aggregate prevents cohort ranking and rank column; unknown context is rejected",()=>{
 const missing={...report,rows:report.rows.map((r,i)=>i===0?{...r,aggregates:[]}:r)};
 assert.equal(buildAssessmentClassBroadsheet({...input,report:missing}).settings.showBroadsheetClassPosition,false);
 assert.equal(buildAssessmentClassBroadsheet({...input,rankRuleId:""}).broadsheet.assessmentAggregateLabel,undefined);
 assert.throws(()=>buildAssessmentClassBroadsheet({...input,scope:{...admin,branchId:"x"}}));
 assert.throws(()=>buildAssessmentClassBroadsheet({...input,report:{...report,context:pubContext}}));
});
test("subject broadsheet reuses paper breakdown, no rank or stats with absent candidate",()=>{
 const r=buildSubjectContextReport(records,teacher,data,"mock","class","cs-m","teacher");
 const sheet=buildAssessmentSubjectBroadsheet({...input,scope:teacher,report:r},"cs-m");
 assert.equal(sheet.broadsheet.assessmentColumns[0].name,"Paper 1");
 assert.equal(sheet.broadsheet.students[0].breakdown[0].rawScore,0);
 assert.equal(sheet.broadsheet.students[0].percentage,0);
 assert.equal(sheet.broadsheet.students[1].breakdown.length,0);
 assert.equal(sheet.broadsheet.students[1].assessmentOutcomeStatus,"absent");
 assert.ok(Number.isNaN(sheet.broadsheet.classAverage));
 assert.equal(sheet.settings.showBroadsheetPosition,false);
 assert.equal(sheet.broadsheet.teacherName,"Current teacher");
 const off=buildAssessmentSubjectBroadsheet({...input,scope:teacher,report:r,settings:{...settings,showBroadsheetAssessmentBreakdown:false}},"cs-m");
 assert.equal(off.broadsheet.assessmentColumns.length,0);assert.equal(off.settings.showBroadsheetAssessmentBreakdown,false);
});
test("score labels keep zero distinct from all non-scored states",()=>{
 assert.equal(assessmentBroadsheetScore({percentage:0,assessmentOutcomeStatus:"complete"},true),"0.0%");
 for(const [status,label] of [["incomplete","Incomplete"],["absent","Absent"],["exempt","Exempt"],["not-applicable","N/A"]]){
  assert.equal(assessmentBroadsheetScore({percentage:NaN,assessmentOutcomeStatus:status},true),label);
 }
 assert.equal(assessmentBroadsheetScore({percentage:88},true),"88.0%");
});
test("backend sends a frozen subject-only projection with no other scores, class aggregates or full snapshots",()=>{
 const visible=visiblePreviewRows(membership,"user",stored,999);
 assert.equal(visible.filter(r=>r.tableName==="contextReportSnapshots").length,0);
 const [projection]=visible.filter(r=>r.tableName==="publishedSubjectBroadsheets");
 assert.ok(projection);assert.equal(projection.row.subjectId,"math");assert.equal(projection.row.cohortSize,2);
 assert.deepEqual(projection.row.candidates.map(r=>r.studentId),["a","b"]);
 assert.equal(projection.row.candidates[0].result.percentage,0);assert.equal(projection.row.candidates[0].name,"Original A");
 assert.equal(projection.row.candidates[0].aggregates,undefined);assert.equal(projection.row.candidates[0].results,undefined);
 assert.doesNotMatch(JSON.stringify(projection),/English|Best aggregate|Original C/);
 assert.equal(PREVIEW_TABLES.includes("publishedSubjectBroadsheets"),false);
});
test("backend own assignment, exact tenant, full valid cohort and publication revision all required",()=>{
 assert.equal(publishedSubjectPreviewRows({...membership,teacherId:"unassigned"},"user",stored,999).length,0);
 assert.equal(publishedSubjectPreviewRows({...membership,branchId:"different"},"user",stored,999).length,0);
 assert.throws(()=>publishedSubjectPreviewRows(membership,"intruder",stored,999));
 assert.equal(publishedSubjectPreviewRows(membership,"user",{...stored,contextReportSnapshots:snapshots.slice(0,2)},999).length,0);
 assert.equal(publishedSubjectPreviewRows(membership,"user",{...stored,contextReportSnapshots:[{...snapshots[0],configurationRevision:99},...snapshots.slice(1)]},999).length,0);
 assert.equal(publishedSubjectPreviewRows(membership,"user",{...stored,studentEnrollments:enrollments.filter(e=>e.studentId!=="a")},999).length,0);
 assert.equal(publishedSubjectPreviewRows(membership,"user",{...stored,assessmentContexts:[context]},999).length,0);
});
test("published subject teacher renders frozen grades and original labels without reconstructing paper columns",()=>{
 const visible=visiblePreviewRows(membership,"user",stored,999);
 const r=buildSubjectContextReport(visible,teacher,data,"mock","class","cs-m","teacher");
 assert.equal(r.historical.className,"Original Basic 9");assert.equal(r.historical.periodName,"Original Term");
 assert.equal(r.rows[0].name,"Original A");assert.equal(r.rows[0].admissionNumber,"OLD-A");assert.equal(r.rows[0].results[0].grade,"F");
 const sheet=buildAssessmentSubjectBroadsheet({...input,report:r,scope:teacher},"cs-m");
 assert.equal(sheet.generatedAt,456);assert.equal(sheet.broadsheet.assessmentStatusLabel,"Published results");
 assert.equal(sheet.header.academicPeriod.name,"Original Term");assert.equal(sheet.broadsheet.subjectName,"Frozen Mathematics");
 assert.equal(sheet.broadsheet.assessmentColumns.length,0);assert.equal(sheet.settings.showBroadsheetWeightedTotal,false);
 assert.throws(()=>buildSubjectContextReport(visible,teacher,data,"mock","class","cs-e","teacher"));
});
test("admin can build published subject from full snapshots without relying on current grade labels or class rows",()=>{
 const member={...membership,role:"branch_admin"};
 const visible=visiblePreviewRows(member,"user",stored,999);
 const r=buildSubjectContextReport(visible,admin,{...data,classes:[],classSubjects:[]},"mock","class","cs-m");
 assert.equal(r.subjectLabels[0].name,"Frozen Mathematics");assert.equal(r.rows[0].results[0].grade,"F");
 assert.equal(r.rows.length,2);assert.equal(r.rows[0].aggregates.length,0);
});
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("both portals retain existing selector, per-kind branch settings, one landscape preview and normal sizing",()=>{
 for(const path of ["branch-admin/modules/reports/Broadsheets.tsx","teacher/modules/Teacherbroadsheets.tsx"]){
  const s=read("frontend/app/"+path);
  assert.match(s,/broadsheetConfigs\[broadsheetKindFromMode\(mode\)\]/);
  assert.match(s,/return \{subject:config\("subject"\),class:config\("class"\),annual:config\("annual"\)\}/);
  assert.match(s,/assessmentControls=\{assessmentView.controls\}/);
  assert.match(s,/assessmentView.active \? assessmentView.preview/);
 }
 const hook=read("frontend/app/components/role-portals/assessments/ContextReportWorkspace.tsx");
 assert.match(hook,/current\.contextId/);assert.match(hook,/Continuous Assessment/);
 assert.match(hook,/<SubjectBroadsheet/);assert.match(hook,/<ClassBroadsheet/);
 assert.match(hook,/mode:"current-view",orientation:"landscape",pageSize:"A4"/);
 assert.match(hook,/availableKinds.includes\("subject"\)/);
 assert.match(hook,/availableKinds.includes\("class"\)/);
});
test("all four actual renderers retain assessment title and missing-score states",()=>{
 for(const name of ["Classic","Modern","Compact","Executive"]){
  const s=read("frontend/app/branch-admin/modules/reports/broadsheet-templates/"+name+"BroadsheetTemplate.tsx");
  assert.match(s,/assessmentDocumentTitle/);
  assert.match(s,/assessmentStatusLabel/);
  assert.match(s,/assessmentBroadsheetScore\(student,true\)/);
  assert.match(s,/assessmentBroadsheetScore\(cell\)/);
  assert.match(s,/assessmentAggregateLabel/);
 }
});
test("backend manifest contains exact verified source and no schema change",()=>{
 const m=JSON.parse(read("manifest-phase8k3.json"));
 assert.equal(m.backendFiles.length,14);assert.equal(m.backendBranch,"master");
 for(const f of m.backendFiles)assert.equal(createHash("sha256").update(read("backend/"+f.path)).digest("hex"),f.targetHash);
});
test("unimplemented registry entries keep the complete Classic named-assessment table",()=>{
 const router=read("frontend/app/branch-admin/modules/reports/components/BroadsheetCard.tsx");
 assert.match(router,/requestedTemplate \|\| \(namedAssessment \? getBroadsheetTemplateComponent\("broadsheet_classic"\) : undefined\)/);
 assert.match(router,/<SelectedTemplate/);
});
test("weighted-only subject configuration retains saved weighted score without displaying paper columns",()=>{
 const r=buildSubjectContextReport(records,teacher,data,"mock","class","cs-m","teacher");
 const sheet=buildAssessmentSubjectBroadsheet({...input,report:r,scope:teacher,settings:{...settings,showBroadsheetAssessmentBreakdown:false,showBroadsheetWeightedTotal:true}},"cs-m");
 assert.equal(sheet.broadsheet.assessmentColumns.length,0);
 assert.equal(sheet.broadsheet.students[0].weightedTotal,0);
 assert.equal(sheet.settings.showBroadsheetWeightedTotal,true);
});
