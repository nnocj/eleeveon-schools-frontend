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
    const file = specifier.split("/").at(-1) + ".ts";
    for (const folder of ["assessments", "sync"]) {
      const fixture = new URL(folder + "/" + file, fixtureDir);
      if (existsSync(fileURLToPath(fixture))) return next(fixture.href, context);
    }
  }
  return next(specifier, context);
}});
const { assessmentOptions, resolveReportSelection, sameReportScope, CONTINUOUS_ASSESSMENT } =
  await import("../frontend/app/lib/assessments/contextReportSelection.ts");
const { buildContextReportPresentation } = await import("../frontend/app/lib/assessments/contextReportPresentation.ts");
const { reportChoices } = await import("./fixtures/report-baseline/assessments/contextReportResults.ts");
const { publishedReportChoices, readPublishedContextReport } =
  await import("./fixtures/report-baseline/assessments/publishedContextReport.ts");
const { defaultFormalStatementSettings } = await import("./fixtures/report-baseline/assessments/formalStatement.ts");
const admin = { accountId: "account", schoolId: "school", branchId: "branch", membershipId: "admin", role: "branch_admin" };
const teacher = { ...admin, membershipId: "teacher-member", role: "teacher" };
const tenant = { accountId: admin.accountId, schoolId: admin.schoolId, branchId: admin.branchId };
const context = { ...tenant, id: "mock-term3", name: "Mock Exam", academicPeriodId: "term3", status: "open", revision: 2 };
const pastContext = { ...context, id: "mock-term2", academicPeriodId: "term2", status: "published" };
const classes = [{ ...tenant, id: "basic7", name: "Basic 7" }, { ...tenant, id: "basic8", name: "Basic 8" }];
const periods = [{ ...tenant, id: "term3", name: "Term 3" }, { ...tenant, id: "term2", name: "Term 2" }];
const students = [{ ...tenant, id: "student1", fullName: "Sample Student One" }, { ...tenant, id: "student2", fullName: "Sample Student Two" }];
const data = { classes, students, classTeachers: [{ ...tenant, id: "assignment", teacherId: "teacher1", classId: "basic7" }], structures: [], items: [], gradeRules: [], enrollments: [], subjects: [], classSubjects: [] };
const table = (tableName, row) => ({ tableName, row });
const assignments = classes.map(c => table("assessmentContextSubjects", { ...tenant, contextId: context.id, classId: c.id, academicPeriodId: "term3" }));
const records = [
  table("assessmentContexts", context),
  table("assessmentContexts", { ...context, id:"other-branch", branchId:"elsewhere" }),
  table("assessmentContexts", { ...context, id:"unopened", status:"draft" }),
  ...assignments,
  table("assessmentContextSubjects", { ...tenant, contextId:"unopened", classId:"basic7", academicPeriodId:"term3" }),
  table("assessmentContextSubjects", { ...tenant, contextId:"other-branch", classId:"basic7", academicPeriodId:"term3" })
];
const subjectLabels = [{ id: "math", name: "Mathematics" }, { id: "eng", name: "English" }];
const rows = [
  { studentId: "student1", name: "Sample Student One", admissionNumber: "DEMO-001",
    results: [{ subjectId:"math", status:"complete", percentage:0, grade:"F", remark:"Needs improvement" }, { subjectId:"eng", status:"absent" }],
    aggregates: [{ id:"total", value:0, selectedSubjectIds:["math"] }] },
  { studentId: "student2", name: "Sample Student Two", admissionNumber: "DEMO-002",
    results: [{ subjectId:"math", status:"incomplete" }, { subjectId:"eng", status:"exempt" }],
    aggregates: [{ id:"total", value:undefined, selectedSubjectIds:[] }] }
];
const rules = [{ id:"total", rule: { name:"Overall", direction:"highest" } }];
const report = { context, period:"term3", classId:"basic7", subjectLabels, rules, rows };
const args = { report, scope:admin, data, periods, schoolName:"Sample School", branchName:"Main Campus", studentId:"student1", mode:"student", layout:"detailed", formalSettings:defaultFormalStatementSettings, ruleId:"" };
const publishedRecords = [
  table("assessmentContexts", pastContext),
  ...rows.map(row => table("contextReportSnapshots", { ...tenant, contextId:pastContext.id, academicPeriodId:"term2", classId:"basic7", studentId:row.studentId,
    issuedAt:123456789, configurationRevision:2, payload:{ format:"eleeveon-published-assessment-v1", cohortSize:2, className:"Original Basic 7", periodName:"Original Term 2", subjectLabels,rules,row } }))
];
test("Continuous is the default sentinel; same-name assessments in different terms remain distinct", () => {
  assert.equal(CONTINUOUS_ASSESSMENT, "");
  const opts = assessmentOptions([...reportChoices(records,admin,data), ...publishedReportChoices(publishedRecords,admin,data)]);
  assert.deepEqual(opts.map(o=>o.id), ["mock-term2","mock-term3"]);
  assert.deepEqual(opts[1].classIds, ["basic7","basic8"]);
});
test("branch admin sees only available assessments in the selected tenant", () => {
  const opts = assessmentOptions(reportChoices(records,admin,data));
  assert.equal(opts.length,1);
  assert.deepEqual(opts[0].classIds, ["basic7","basic8"]);
});
test("teacher class report choices retain existing homeroom assignments", () => {
  const opts = assessmentOptions(reportChoices(records,teacher,data,"teacher1"));
  assert.deepEqual(opts[0].classIds, ["basic7"]);
  assert.equal(assessmentOptions(reportChoices(records,teacher,data,"teacher2")).length, 0);
});
test("deduplicates classes and rejects conflicting context identities", () => {
  const c={context,classId:"basic7"};
  assert.deepEqual(assessmentOptions([c,c])[0].classIds,["basic7"]);
  assert.deepEqual(assessmentOptions([c,{...c,context:{...context,academicPeriodId:"wrong"}}]),[]);
});
test("new context defaults to preferred valid class or first available; stale selection never falls through", () => {
  assert.equal(resolveReportSelection(["basic7","basic8"],"","basic8"),"basic8");
  assert.equal(resolveReportSelection(["basic7","basic8"],"","unassigned"),"basic7");
  assert.equal(resolveReportSelection(["basic7"],"basic8","basic7"),"");
  assert.equal(resolveReportSelection([],"","basic7"),"");
});
test("rejects stale tenant, membership and role snapshots", () => {
  assert.equal(sameReportScope(admin,{...admin}),true);
  for (const key of ["accountId","schoolId","branchId","membershipId","role"]) {
    assert.equal(sameReportScope(admin,{...admin,[key]:"other"}),false);
  }
});
test("student print projection preserves explicit zero, absent and grade labels; not another student", () => {
  const paper=buildContextReportPresentation(args);
  assert.equal(paper.rows[0].result,"0% · F");
  assert.equal(paper.rows[1].result,"Absent");
  assert.match(paper.subtitle,/DEMO-001/);
  assert.ok(!paper.subtitle.includes("DEMO-002"));
  assert.equal(buildContextReportPresentation({...args,studentId:"unknown"}),undefined);
});
test("grades layout shows grade and status instead of converting missing marks to zero", () => {
  const paper=buildContextReportPresentation({...args,studentId:"student2",layout:"grades"});
  assert.equal(paper.rows[0].result,"Incomplete");
  assert.equal(paper.rows[1].result,"Exempt");
});
test("class broadsheet contains class rows and no misleading incomplete-cohort ranks", () => {
  const paper=buildContextReportPresentation({...args,mode:"class",ruleId:"total"});
  assert.equal(paper.orientation,"landscape");
  assert.equal(paper.rows.length,2);
  assert.equal(paper.rows[1]["subject:math"],"Incomplete");
  assert.ok(!paper.columns.some(c=>c.key==="rank"));
});
test("complete cohort ranks according to configured direction, not a hard-coded rule", () => {
  const ranked={...report, rules:[{ id:"total",rule:{name:"Overall",direction:"lowest"} }],
    rows:[rows[0],{...rows[1],aggregates:[{id:"total",value:2,selectedSubjectIds:["math"]}]}]};
  const paper=buildContextReportPresentation({...args,report:ranked,mode:"class",ruleId:"total"});
  assert.deepEqual(paper.rows.map(r=>r.rank),[1,2]);
});
test("published selection reads frozen names and results and rejects incomplete cohorts", () => {
  const frozen=readPublishedContextReport(publishedRecords,admin,data,pastContext.id,"basic7");
  const paper=buildContextReportPresentation({...args,report:frozen});
  assert.match(paper.subtitle,/Original Basic 7/);
  assert.match(paper.subtitle,/Original Term 2/);
  assert.match(paper.subtitle,/Published school results/);
  assert.equal(paper.rows[0].result,"0% · F");
  assert.throws(()=>readPublishedContextReport(publishedRecords.slice(0,2),admin,data,pastContext.id,"basic7"));
  assert.equal(publishedReportChoices(publishedRecords,teacher,data,"teacher2").length,0);
});
test("formal statement retains configurable privacy and published metadata", () => {
  const frozen=readPublishedContextReport(publishedRecords,admin,data,pastContext.id,"basic7");
  const paper=buildContextReportPresentation({...args,report:frozen,layout:"formal",
    formalSettings:{...defaultFormalStatementSettings,showAdmissionNumber:false,showLogo:false},schoolLogo:"https://example.test/logo.png"});
  assert.equal(paper.formalStatement.admissionNumber,undefined);
  assert.equal(paper.formalStatement.logo,undefined);
  assert.equal(paper.formalStatement.publishedAt,123456789);
  assert.equal(paper.formalStatement.candidateName,"Sample Student One");
});
test("presentation refuses a different tenant context", () => {
  assert.equal(buildContextReportPresentation({...args,scope:{...admin,branchId:"other"}}),undefined);
});
for (const file of [
  "branch-admin/modules/reports/StudentReports.tsx",
  "branch-admin/modules/reports/Broadsheets.tsx",
  "teacher/modules/Teacherreports.tsx",
  "teacher/modules/Teacherbroadsheets.tsx"
]) test("existing filter, preview and print integration: "+file, () => {
  const src=readFileSync(new URL("../frontend/app/"+file,import.meta.url),"utf8");
  assert.match(src,/assessmentControls=\{assessmentView.controls\}/);
  assert.match(src,/assessmentView.active \? assessmentView.preview : <>/);
  assert.match(src,/if \(assessmentView.active\) \{ assessmentView.print\(\); return; \}/);
  assert.match(src,/!assessmentActive && <>/);
  assert.match(src,/printReportTarget\(/);
  assert.doesNotMatch(src,/onContextReport|contextReportOpen/);
});
