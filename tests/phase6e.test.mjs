import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const root = new URL("../",import.meta.url);
const reports = "frontend/app/branch-admin/modules/reports/";
const read = rel=>readFileSync(new URL(rel,root),"utf8");
const hash = s=>createHash("sha256").update(s.replaceAll("\r\n","\n").replaceAll("\r","\n")).digest("hex");
const { schoolResultNumber, schoolResultSubject, schoolResultSummary, schoolResultPublicationLabel, SCHOOL_RESULT_NOTICE } =
  await import(new URL(reports+"shared/school-exam-result.ts",root).href);
const { DEFAULT_STUDENT_REPORT_TEMPLATE_DEFINITIONS, ASSESSMENT_RESULT_TEMPLATE_DEFINITIONS,
  DEFAULT_STUDENT_REPORT_TEMPLATE_SETTINGS, getStudentReportTemplateDefinitions,
  getStudentReportTemplateDefinitionByCode, isSchoolExamResultTemplateCode, mergeStudentReportTemplateSettings } =
  await import(new URL(reports+"shared/ReportTemplateTypes.ts",root).href);

test("new templates are registered separately, with the original eleven defaults unchanged",()=>{
  assert.equal(DEFAULT_STUDENT_REPORT_TEMPLATE_DEFINITIONS.length,11);
  assert.equal(getStudentReportTemplateDefinitions().length,11);
  assert.equal(getStudentReportTemplateDefinitionByCode().code,"classic_formal");
  assert.deepEqual(ASSESSMENT_RESULT_TEMPLATE_DEFINITIONS.map(d=>d.code),["school_bece_results","school_wassce_results"]);
  for(const def of ASSESSMENT_RESULT_TEMPLATE_DEFINITIONS){
    assert.equal(getStudentReportTemplateDefinitionByCode(def.code),def);
    assert.equal(isSchoolExamResultTemplateCode(def.code),true);
    assert.equal(def.orientation,"portrait"); assert.equal(def.paperSize,"A4");
  }
  assert.equal(isSchoolExamResultTemplateCode("classic_formal"),false);
  const src=read(reports+"student-report-templates/index.ts");
  assert.match(src,/ALL_STUDENT_REPORT_TEMPLATES.find/);
  assert.match(src,/ALL_STUDENT_REPORT_TEMPLATES.some/);
  assert.match(src,/ASSESSMENT_RESULT_TEMPLATE_REGISTRY/);
  assert.match(src,/component: SchoolBeceResultsTemplate/);
  assert.match(src,/component: SchoolWassceResultsTemplate/);
});

test("real zero and custom grading codes are displayed without inventing external grades",()=>{
  assert.deepEqual(schoolResultSubject({assessmentOutcomeStatus:"complete",percentage:0,grade:"School grade Z",remark:"Configured remark",subjectPosition:2}),
    {result:"0%",grade:"School grade Z",remark:"Configured remark",position:"2"});
  assert.equal(schoolResultSubject({assessmentOutcomeStatus:"complete",percentage:86.1254,grade:"Custom 3"}).grade,"Custom 3");
  assert.equal(schoolResultSubject({assessmentOutcomeStatus:"complete",percentage:86.1254}).grade,"—");
  assert.equal(schoolResultNumber(0),"0");
  assert.equal(schoolResultNumber(NaN),"—"); assert.equal(schoolResultNumber(null),"—"); assert.equal(schoolResultNumber("6"),"—");
});
test("non-results do not accidentally become zero, a grade, a remark or rank",()=>{
  for(const [status,label] of [["absent","Absent"],["exempt","Exempt"],["not-applicable","N/A"],["incomplete","Incomplete"],[undefined,"Incomplete"]]){
    assert.deepEqual(schoolResultSubject({assessmentOutcomeStatus:status,percentage:0,grade:"F",remark:"Fail",subjectPosition:1}),
      {result:label,grade:"—",remark:"",position:"—"});
  }
  assert.equal(schoolResultSubject({assessmentOutcomeStatus:"complete",percentage:NaN}).result,"Incomplete");
});
test("original branch display switches are retained and summaries never fabricate values",()=>{
  const base={...DEFAULT_STUDENT_REPORT_TEMPLATE_SETTINGS,showTotal:false,showAverage:true,showNumberOnRoll:true,showClassPosition:true,showGrade:false,showStudentPhoto:false,showWatermark:false};
  const report={total:100,average:NaN,numberOnRoll:6,overallPosition:undefined};
  for(const template of ASSESSMENT_RESULT_TEMPLATE_DEFINITIONS){
    const settings=mergeStudentReportTemplateSettings(base,template);
    assert.equal(settings.templateCode,template.code);
    for(const key of ["showTotal","showAverage","showNumberOnRoll","showClassPosition","showGrade","showStudentPhoto","showWatermark"]) assert.equal(settings[key],base[key]);
    assert.deepEqual(schoolResultSummary(report,settings),[{label:"Average",value:"—"},{label:"Number On Roll",value:"6"}]);
    assert.equal(schoolResultSummary({...report,average:0},settings)[0].value,"0%");
  }
});
test("preview and published labels are unambiguous, with no implied official external certificate",()=>{
  assert.equal(schoolResultPublicationLabel({statusLabel:"Assessment preview"}),"Assessment preview");
  assert.equal(schoolResultPublicationLabel({statusLabel:"Published school results",publishedAt:123}),"Published school results");
  assert.equal(schoolResultPublicationLabel({statusLabel:"Published school results"}),"Assessment preview");
  assert.match(SCHOOL_RESULT_NOTICE,/Not an official external examination certificate/);
});
test("both visual variants share source marks, actual school identity, frozen status and actual aggregate rules",()=>{
  const s=read(reports+"student-report-templates/SchoolExaminationResultTemplate.tsx");
  assert.match(s,/code === "school_bece_results"/);
  assert.match(s,/code="school_wassce_results"/);
  assert.match(s,/branding.schoolName/);
  assert.match(s,/branding.primaryColor/);
  assert.match(s,/report.admissionNumber/);
  assert.match(s,/doc.title/);
  assert.match(s,/schoolResultSubject\(subject\)/);
  assert.match(s,/doc.aggregates.map/);
  assert.match(s,/a.countedSubjects.join/);
  assert.match(s,/settings.showGrade/);
  assert.match(s,/settings.showStudentPhoto/);
  assert.match(s,/settings.showAssessmentBreakdown/);
  assert.match(s,/!doc.publishedAt && <PaperDetails/);
  assert.match(s,/settings.showWatermark/);
  assert.match(s,/SCHOOL_RESULT_NOTICE/);
  assert.doesNotMatch(s,/reportCardSignatureImage|WAEC logo|certificateNumber|candidateIndexNumber/);
  assert.match(s,/return <ClassicFormalTemplate/);
});
test("shared Filter supports both individual and batch layouts, uses full-size report viewer, and preserves old snapshot shape",()=>{
  const s=read("frontend/app/components/role-portals/assessments/ContextReportWorkspace.tsx");
  assert.match(s,/useState<ReportLayout>\("branded"\)/);
  assert.match(s,/ASSESSMENT_RESULT_TEMPLATE_DEFINITIONS.map/);
  assert.match(s,/e.target.value==="class" && !isCardLayout\(layout\)/);
  assert.match(s,/template=\{activeCardTemplate \|\| p.studentReport!.template\}/);
  assert.match(s,/compact=\{false\} mobilePreview=\{false\}/);
  assert.match(s,/orientation:"portrait", paperSize:"A4"/);
  assert.match(s,/layout: p.mode === "student" \? statementLayout\(layout\) : "detailed"/);
  assert.match(s,/verifiedSnapshot\(snapshot\)/);
  const printed=read(reports+"components/ReportExportTools.ts");
  assert.match(printed,/\.school-examination-result-page \{\s*overflow: visible !important;\s*page-break-inside: auto !important;/);
  assert.match(read(reports+"student-report-templates/SchoolExaminationResultTemplate.tsx"),/width:"210mm", minHeight:"297mm"/);
});
test("all manifest paths exist and match, previous stage retained, no schema changes",()=>{
  const m=JSON.parse(read("manifest-phase8k3.json"));
  assert.equal(m.phase,"8K.3");
  assert.equal(m.files.length,332);
  assert.equal(m.backendFiles.length,14);
  assert.deepEqual(m.includes,["6A","6B","6C","6C.1","6D","6E","6F","6G","6G.1","6G.2","6G.3","7A","7B","7C","7D","7E","7F","7G","7H","7H.1","7I","7J","8A","8B","8C","8D","8E","8F","8G","8G.1","8G.2","8G.3","8G.4","8G.5","8H","8I","8J","8K.1","8K.2","8K.3"]);
  for(const [dir,entries] of [["frontend",m.files],["backend",m.backendFiles]]){
    for(const e of entries) assert.equal((e.binary?createHash("sha256").update(readFileSync(new URL("../"+dir+"/"+e.path,import.meta.url))).digest("hex"):hash(read(dir+"/"+e.path))),e.targetHash);
    assert.deepEqual(readdirSync(new URL(dir+"/",root),{recursive:true}).filter(s=>/\.(ts|tsx|css)$/.test(s)||s.startsWith("public/eleeveon-document-import/")&&entries.some(e=>e.path===s)).sort(),entries.map(e=>e.path).sort());
  }
  assert.ok(m.files.find(f=>f.path.endsWith("/ContextReportWorkspace.tsx")).previousHashes.length>0);
  assert.ok(!m.files.some(e=>e.path.includes("schema.prisma")));
});
