import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as p from "../frontend/app/lib/assessments/contextReportPreferences.ts";
import {validAssessmentPreference,assessmentDocumentPreferenceId,assessmentDocumentPreferenceIdentity} from "../backend/src/sync/assessment-report-preferences.ts";
const scope={accountId:"account-1",schoolId:"school-1",branchId:"branch-1"};
const ctx={id:"mock-1",name:"Mock examination",periodId:"term-1"};
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const row=(kind,preference,extra={})=>({...p.preferencePayload(scope,ctx,kind,preference),id:"one",version:1,updatedAt:1,...extra});
test("named preferences retain explicit false and omit unsupported values",()=>{
 const result=p.cleanPreference("student",{templateCode:"school_bece_results",overrides:{showStudentPhoto:false,showTeacherNames:true,numberOnRollLabel:" Candidates ",assessmentMaximumVisibleDepth:0,showAttendance:true,grade:"A",density:"random"}});
 assert.deepEqual(result,{templateCode:"school_bece_results",overrides:{showStudentPhoto:false,showTeacherNames:true,numberOnRollLabel:"Candidates",assessmentMaximumVisibleDepth:0}});
});
test("per-kind template choices and depth are distinguished",()=>{
 assert.deepEqual(p.cleanPreference("class",{templateCode:"school_bece_results",overrides:{showBroadsheetGrade:false,assessmentMaximumVisibleDepth:2}}),{templateCode:"",overrides:{showBroadsheetGrade:false}});
 assert.deepEqual(p.cleanPreference("subject",{templateCode:"broadsheet_compact",overrides:{broadsheetMaximumAssessmentDepth:null,broadsheetAssessmentHierarchyDisplay:"children_only"}}),{templateCode:"broadsheet_compact",overrides:{broadsheetMaximumAssessmentDepth:null,broadsheetAssessmentHierarchyDisplay:"children_only"}});
});
test("template preference rows never borrow another account, branch, period or document",()=>{
 const wanted={templateCode:"modern_clean",overrides:{showAverage:false}};
 const rows=[row("student",wanted),row("student",{templateCode:"classic_formal",overrides:{}},{branchId:"other",updatedAt:99}),row("class",{templateCode:"broadsheet_modern",overrides:{}}),row("student",wanted,{reportType:"student_report",updatedAt:100}),row("student",wanted,{isDeleted:true,updatedAt:200})];
 assert.deepEqual(p.findPreference(rows,scope,ctx,"student"),wanted);
 assert.deepEqual(p.findPreference(rows,{...scope,accountId:"other"},ctx,"student"),p.emptyPreference());
 assert.deepEqual(p.findPreference(rows,scope,{...ctx,periodId:"term-2"},"student"),p.emptyPreference());
 assert.equal(p.findPreference(rows,scope,ctx,"class").templateCode,"broadsheet_modern");
 assert.deepEqual(p.findPreference(rows,scope,ctx,"subject"),p.emptyPreference());
});
test("reset and explicit overrides preserve inheritance",()=>{
 const original=p.emptyPreference();
 const hidden=p.setOverride(original,"showGrade",false);
 assert.equal(hidden.overrides.showGrade,false);
 assert.deepEqual(original.overrides,{});
 assert.deepEqual(p.setOverride(hidden,"showGrade",undefined),original);
 assert.deepEqual(p.findPreference([row("student",hidden),row("student",original,{updatedAt:2})],scope,ctx,"student"),original);
});
test("client and backend agree on stable distinct scope IDs and narrow validation",async()=>{
 const pref={templateCode:"school_wassce_results",overrides:{showGrade:false,density:"comfortable",assessmentMaximumVisibleDepth:null}};
 const payload=p.preferencePayload(scope,ctx,"student",pref);
 const id=await p.preferenceId(scope,ctx,"student");
 assert.match(id,/^[0-9a-f-]{14}8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.equal(id,assessmentDocumentPreferenceId(payload));
 assert.equal(validAssessmentPreference(payload,id,false),true);
 assert.equal(validAssessmentPreference(payload,id,true),false);
 const variants=await Promise.all([p.preferenceId({...scope,branchId:"b2"},ctx,"student"),p.preferenceId(scope,{...ctx,periodId:"term-2"},"student"),p.preferenceId(scope,ctx,"class"),p.preferenceId(scope,ctx,"subject")]);
 assert.equal(new Set([id,...variants]).size,5);
 assert.equal(validAssessmentPreference({...payload,branchId:"other"},id,false),false);
 assert.equal(validAssessmentPreference({...payload,metadata:{...payload.metadata,preference:{...pref,overrides:{score:97}}}},id,false),false);
 assert.notEqual(assessmentDocumentPreferenceIdentity(payload),assessmentDocumentPreferenceIdentity({...payload,branchId:"other"}));
});
test("client and backend allowlists remain aligned for each exposed control",async()=>{
 for(const kind of p.documentKinds){
  for(const code of p.templateCodes(kind)){
   const overrides=Object.fromEntries([...Object.keys(p.displayControls[kind]).map(k=>[k,false]),...Object.keys(p.labelControls[kind]).map(k=>[k,"Label"])]);
   const payload=p.preferencePayload(scope,ctx,kind,{templateCode:code,overrides});
   assert.ok(validAssessmentPreference(payload,await p.preferenceId(scope,ctx,kind),false),kind+" "+code);
  }
 }
});
test("catalog excludes deleted, foreign and unrecognized contexts; offline cache stays scoped",()=>{
 const records=[{tableName:"assessmentContexts",row:{...scope,id:ctx.id,name:ctx.name,academicPeriodId:ctx.periodId,status:"open"}},{tableName:"assessmentContexts",row:{...scope,id:"foreign",name:"Other",academicPeriodId:"p",status:"open",branchId:"other"}},{tableName:"assessmentContexts",row:{...scope,id:"deleted",name:"Deleted",academicPeriodId:"p",status:"draft",isDeleted:true}}];
 assert.deepEqual(p.preferenceContextList(records,scope),[ctx]);
 assert.deepEqual(p.cachedPreferenceContexts([row("student",p.emptyPreference()),row("class",p.emptyPreference(),{branchId:"other"})],scope),[ctx]);
});
test("existing settings modal, local sync and authenticated report selection are integrated",()=>{
 const modal=read("frontend/app/branch-admin/modules/Branchsettings.tsx");
 assert.match(modal,/<AssessmentReportPreferencePanel/);
 const panel=read("frontend/app/branch-admin/modules/reports/components/AssessmentReportPreferencePanel.tsx");
 assert.match(panel,/Continuous Assessment/);assert.match(panel,/Use branch defaults/);assert.match(panel,/saveAssessmentPreference/);
 const store=read("frontend/app/lib/assessments/contextReportPreferenceStore.ts");
 assert.match(store,/liveQuery/);assert.match(store,/createLocal\("reportCardTemplateSettings"/);assert.match(store,/updateLocal\("reportCardTemplateSettings"/);assert.match(store,/member.role!=="branch_admin"/);
 const workspace=read("frontend/app/components/role-portals/assessments/ContextReportWorkspace.tsx");
 assert.match(workspace,/report \? \{id:text\(report.context.id\)/);assert.match(workspace,/\.\.\.studentPreference.overrides/);assert.match(workspace,/\.\.\.sheetPreference.overrides/);assert.match(workspace,/activeCardTemplate = selectedExamTemplate \|\| configuredStudentTemplate/);
 const backend=read("backend/src/sync/sync.service.ts");
 assert.match(backend,/memberships.find\(m => normalizeRole\(m.role\) === "branch_admin"\)/);
 assert.match(backend,/c.academicPeriodId !== metadata.periodId/);
 assert.match(backend,/assessmentDocumentPreferenceIdentity\(existing.payload\)/);
});
