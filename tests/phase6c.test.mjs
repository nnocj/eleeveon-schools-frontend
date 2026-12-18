import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const fixtureDir = new URL("./fixtures/report-baseline/", import.meta.url);
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith(".") && context.parentURL && !specifier.endsWith(".ts")) {
    const target = new URL(specifier + ".ts", context.parentURL);
    if (existsSync(fileURLToPath(target))) return next(target.href, context);
    if (specifier.endsWith("/lib/assessments")) return next(new URL("assessments/index.ts",fixtureDir).href,context);
    const file = specifier.split("/").at(-1) + ".ts";
    for (const folder of ["assessments", "sync", "engine"]) {
      const fixture = new URL(folder + "/" + file, fixtureDir);
      if (existsSync(fileURLToPath(fixture))) return next(fixture.href, context);
    }
  }
  return next(specifier, context);
}});
const { buildAssessmentStudentCards, assessmentStudentTemplateSettings } =
  await import("../frontend/app/branch-admin/modules/reports/engine/context-student-report.ts");
const tenant = {accountId:"account",schoolId:"school",branchId:"branch"};
const scope={...tenant,membershipId:"admin",role:"branch_admin"};
const row=(r)=>({...tenant,...r,active:true,isDeleted:false});
const ctx=row({id:"mock",name:"Mock Examination",academicPeriodId:"term2",status:"open"});
const period=row({id:"term2",academicStructureId:"year",name:"Term 2",startDate:"2026-01-01",endDate:"2026-04-01",order:2});
const classes=[row({id:"basic7",name:"Basic 7"}),row({id:"basic8",name:"Basic 8"})];
const students=[row({id:"a",fullName:"Current Name One",admissionNumber:"NEW-A",photo:"/demo.png",gender:"Female"}),row({id:"b",fullName:"Current Name Two",admissionNumber:"NEW-B"}),row({id:"c",fullName:"Unselected Student"}),{...row({id:"a",fullName:"Foreign Student"}),branchId:"other"}];
const school=row({id:"school",name:"Example School",motto:"Learn and Grow",logo:"/logo.png"});
const branch=row({id:"branch",name:"Main Campus",address:"Example address",phone:"000"});
const setting=row({id:"branding",primaryColor:"#aa2277",fontFamily:"Georgia",logo:"/branch-logo.png"});
const ds={schools:[{...school,id:"foreign",name:"Foreign School"},school],branches:[branch],schoolBranchSettings:[setting],academicStructures:[row({id:"year",name:"2025/26"})],
  academicPeriods:[period],classes,students,teachers:[row({id:"teacher",fullName:"Demo Teacher"})],
  classSubjects:[row({id:"cs-math",classId:"basic7",subjectId:"math",academicPeriodId:"term2",teacherId:"teacher"})],
  classTeachers:[row({id:"ct",classId:"basic7",teacherId:"teacher"})],subjects:[],studentEnrollments:[],attendance:[],studentAttendanceSummaries:[],
  assessmentEntries:[row({studentId:"a",classSubjectId:"cs-math",score:100,academicPeriodId:"term2"})],reportCards:[],reportCardItems:[],computedResults:[],parents:[],studentParents:[],assessmentApplicabilities:[],assessmentStructures:[],assessmentStructureItems:[],gradingStructures:[],gradeRules:[]};
const s1={studentId:"a",name:"Stored Name One",admissionNumber:"DEMO-A",results:[{subjectId:"math",status:"complete",percentage:0,grade:"F",remark:"Needs improvement"},{subjectId:"eng",status:"absent"}],aggregates:[{id:"overall",value:0,selectedSubjectIds:["math"]}]};
const s2={studentId:"b",name:"Stored Name Two",admissionNumber:"DEMO-B",results:[{subjectId:"math",status:"complete",percentage:80,grade:"A"},{subjectId:"eng",status:"not-applicable"}],aggregates:[{id:"overall",value:80,selectedSubjectIds:["math"]}]};
const report={context:ctx,period:"term2",classId:"basic7",subjectLabels:[{id:"math",name:"Mathematics"},{id:"eng",name:"English"}],
  rules:[{id:"overall",rule:{name:"Configured Total",direction:"highest"}}],rows:[s2,s1]};
const settings={templateCode:"letterhead_premium",templateName:"Letterhead Premium",showAssessmentBreakdown:true,showAttendance:true,showGPA:true,showClassPosition:true,showNumberOnRoll:true,showStudentPhoto:true,showGrade:false,showAverage:true,showWatermark:true,showSubjectPosition:true};
const data={structures:[],items:[],gradeRules:[],students,enrollments:[],classes,subjects:[],classSubjects:ds.classSubjects,classTeachers:ds.classTeachers};
const args={report,scope,records:[],data,engineDataset:ds,settings,batch:false,selectedStudentId:"a",rankRuleId:"overall",generatedAt:1234};
test("uses existing engine header for the exact assessment period and branch branding",()=>{
 const [card]=buildAssessmentStudentCards(args);
 assert.equal(card.header.branding.schoolName,"Example School");
 assert.equal(card.header.branding.logo,"/branch-logo.png");
 assert.equal(card.header.branding.primaryColor,"#aa2277");
 assert.equal(card.header.branding.fontFamily,"Georgia");
 assert.equal(card.header.academicPeriod.name,"Term 2");
 assert.equal(card.header.academicStructure.name,"2025/26");
 assert.equal(card.report.className,"Basic 7");
 assert.equal(card.assessmentDocument.title,"Mock Examination");
 assert.equal(card.assessmentDocument.statusLabel,"Assessment preview");
});
test("real zero stays zero; absent is not converted to zero; continuous score is ignored",()=>{
 const [card]=buildAssessmentStudentCards(args);
 assert.equal(card.report.subjectResults[0].percentage,0);
 assert.equal(card.report.subjectResults[0].grade,"F");
 assert.equal(card.report.subjectResults[1].assessmentOutcomeStatus,"absent");
 assert.ok(Number.isNaN(card.report.subjectResults[1].percentage));
 assert.ok(Number.isNaN(card.report.total));assert.ok(Number.isNaN(card.report.average));
 assert.equal(card.assessmentDocument.aggregates[0].value,0);
 assert.equal(card.report.studentName,"Stored Name One");
 assert.equal(card.report.admissionNumber,"DEMO-A");
 assert.equal(card.report.studentPhoto,"/demo.png");
});
test("class batch is limited to the returned cohort; rank uses configured rule",()=>{
 const cards=buildAssessmentStudentCards({...args,batch:true});
 assert.deepEqual(cards.map(c=>c.report.studentId),["a","b"]);
 assert.deepEqual(cards.map(c=>c.report.overallPosition),[2,1]);
 assert.equal(cards[1].report.average,80);
 assert.equal(cards[1].report.subjectResults[1].assessmentOutcomeStatus,"not-applicable");
 assert.equal(cards[0].report.subjectResults[0].subjectPosition,2);
 assert.equal(cards[1].report.subjectResults[0].subjectPosition,1);
 assert.equal(cards[0].report.numberOnRoll,2);
 assert.equal(buildAssessmentStudentCards({...args,selectedStudentId:"c"}).length,0);
});
test("incomplete applicable cohort does not show partial or misleading class/subject rankings",()=>{
 const incomplete={...s2,results:[{subjectId:"math",status:"incomplete"},{subjectId:"eng",status:"exempt"}],aggregates:[{id:"overall",selectedSubjectIds:[]}]};
 const cards=buildAssessmentStudentCards({...args,report:{...report,rows:[s1,incomplete]},batch:true});
 assert.equal(cards[0].report.overallPosition,undefined);
 assert.equal(cards[0].report.subjectResults[0].subjectPosition,undefined);
 assert.ok(Number.isNaN(cards[1].report.average));
});
test("published result keeps original class, period, candidate identity and issue date",()=>{
 const frozen={...report,context:{...ctx,status:"published"},historical:{className:"Original Class",periodName:"Original Term",issuedAt:4567}};
 const [card]=buildAssessmentStudentCards({...args,report:frozen});
 assert.equal(card.header.academicPeriod.name,"Original Term");
 assert.equal(card.report.className,"Original Class");
 assert.equal(card.report.studentName,"Stored Name One");
 assert.equal(card.student.admissionNumber,"DEMO-A");
 assert.equal(card.generatedAt,4567);
 assert.equal(card.assessmentDocument.publishedAt,4567);
 assert.equal(card.report.subjectResults[0].teacherName,undefined);
 assert.equal(card.report.subjectResults[0].breakdown.length,0);
 assert.equal(buildAssessmentStudentCards({...args,report:{...report,context:{...ctx,status:"published"}}}).length,0);
 const [historical]=buildAssessmentStudentCards({...args,report:frozen,engineDataset:{...ds,academicPeriods:[],students:[]}});
 assert.equal(historical.header.academicPeriod.name,"Original Term");assert.equal(historical.report.studentName,"Stored Name One");
});
test("settings retain branch template and visibility, omit fields without examination source",()=>{
 const actual=assessmentStudentTemplateSettings(settings,false,true);
 assert.equal(actual.templateCode,"letterhead_premium");assert.equal(actual.showStudentPhoto,true);
 assert.equal(actual.showGrade,false);assert.equal(actual.showWatermark,true);
 assert.equal(actual.showNumberOnRoll,true);assert.equal(actual.numberOnRollLabel,"Candidates");
 assert.equal(actual.showAttendance,false);assert.equal(actual.showGPA,false);
 assert.equal(actual.showClassPosition,true);assert.equal(actual.showAssessmentBreakdown,true);
 const frozen=assessmentStudentTemplateSettings(settings,true,false);assert.equal(frozen.showAssessmentBreakdown,false);assert.equal(frozen.showClassPosition,false);
 assert.equal(settings.showAttendance,true);
});
test("cross-branch context or mismatched period cannot create reports",()=>{
 assert.deepEqual(buildAssessmentStudentCards({...args,scope:{...scope,branchId:"foreign"}}),[]);
 assert.deepEqual(buildAssessmentStudentCards({...args,report:{...report,period:"other-term"}}),[]);
});
const scoreStructure=row({id:"exam-structure",name:"Exam"});
const item=row({id:"paper-1",assessmentStructureId:"exam-structure",name:"Paper 1",entryMode:"direct",itemType:"scored_item",weight:100,maxScore:100,order:1,reportVisibility:"show",parentItemId:null});
const assignment=row({id:"assignment",contextId:"mock",academicPeriodId:"term2",classId:"basic7",classSubjectId:"cs-math",subjectId:"math",assessmentStructureId:"exam-structure",gradingStructureId:"grading",candidateMode:"all"});
const score=row({id:"score",contextId:"mock",contextSubjectId:"assignment",academicPeriodId:"term2",classId:"basic7",classSubjectId:"cs-math",subjectId:"math",studentId:"a",assessmentStructureItemId:"paper-1",status:"scored",score:0});
const table=(tableName,row)=>({tableName,row});
const records=[table("assessmentContexts",ctx),table("assessmentContextSubjects",assignment),table("contextScores",score)];
test("live paper marks use the exact saved context cells, never Continuous entries",()=>{
 const [card]=buildAssessmentStudentCards({...args,records,data:{...data,structures:[scoreStructure],items:[item]}});
 const math=card.report.subjectResults[0];
 assert.equal(math.breakdown.length,1);
 assert.equal(math.breakdown[0].rawScore,0);
 assert.equal(math.breakdown[0].maxScore,100);
 assert.equal(math.assessmentProjection.columns[0].name,"Paper 1");
});
test("paper drill-down is suppressed if score cells are absent or disagree with trusted totals",()=>{
 const base={...args,data:{...data,structures:[scoreStructure],items:[item]}};
 for(const changed of [{...score,status:"absent"},{...score,score:10},{...score,contextId:"another-exam"}]){
  const [card]=buildAssessmentStudentCards({...base,records:[...records.slice(0,2),table("contextScores",changed)]});
  assert.equal(card.report.subjectResults[0].breakdown.length,0);
  assert.equal(card.report.subjectResults[0].percentage,0);
 }
});
test("published paper marks are not reconstructed from changed live configuration",()=>{
 const [card]=buildAssessmentStudentCards({...args,report:{...report,context:{...ctx,status:"published"},historical:{className:"Original",periodName:"Original",issuedAt:4567}},records,data:{...data,structures:[scoreStructure],items:[item]}});
 assert.equal(card.report.subjectResults[0].breakdown.length,0);
 assert.equal(card.report.subjectResults[0].percentage,0);
});
const app=new URL("../frontend/app/",import.meta.url);
const templates=["ClassicFormal","ModernClean","CompactPrint","BorderedTraditional","LetterheadPremium","SideProfile","Cambridge","IB","Kindergarten","Montessori","UniversityTranscript"];
test("all eleven registered templates use the assessment title, missing-result text and printable aggregate section",()=>{
 for(const t of templates){
  const s=readFileSync(new URL("branch-admin/modules/reports/student-report-templates/"+t+"Template.tsx",app),"utf8");
  assert.match(s,/title=\{assessmentDocumentTitle\(dataset,/);
  assert.match(s,/\{assessmentSubjectPercent\(subject\)\}/);
  assert.match(s,/<AssessmentDocumentDetails dataset=\{dataset\}/);
  assert.match(s,/dataset.assessmentDocument \? "" :/);
 }
});
test("shared print action and both portal template settings are wired",()=>{
 const hook=readFileSync(new URL("components/role-portals/assessments/ContextReportWorkspace.tsx",app),"utf8");
 assert.match(hook,/useState<ReportLayout>\("branded"\)/);
 assert.match(hook,/whole-class-reports/);
 assert.match(hook,/cards.map\(\(card,index\)=><StudentReportCard/);
 for(const f of ["branch-admin/modules/reports/StudentReports.tsx","teacher/modules/Teacherreports.tsx"]){
  const src=readFileSync(new URL(f,app),"utf8");
  assert.match(src,/studentReport: \{ engineDataset: dataset, template: activeReportTemplate,/);
  assert.ok(src.indexOf("const activeReportTemplateSettings =")<src.indexOf("const assessmentView ="));
 }
});
