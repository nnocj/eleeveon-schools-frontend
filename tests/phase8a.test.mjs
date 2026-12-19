import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {activeDocumentCatalogue,activeDocumentSelection} from "../frontend/app/lib/documents/document-catalog.ts";
import {canAccessGroup} from "../frontend/app/lib/documents/document-model.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const tenant={accountId:"a",schoolId:"s",branchId:"b"};
const admin={...tenant,role:"branch_admin",membershipId:"admin",teacherId:""};
const teacher={...tenant,role:"teacher",membershipId:"teacher",teacherId:"t1"};
const row=(r)=>({...tenant,active:true,...r});
const relations={
 classes:[row({id:"c8",name:"Basic 8"}),row({id:"c6",name:"Basic 6"}),row({id:"c7",name:"Basic 7"}),row({id:"old1",name:"Basic 1",isDeleted:true}),row({id:"old2",name:"Basic 2",active:false}),row({id:"old6",name:"Basic 6",status:"archived"}),row({id:"foreign",name:"KG 1",branchId:"other"}),row({id:"ended",name:"JHS 3",status:"ended"})],
 subjects:[row({id:"ga",name:"Ga"}),row({id:"eng",name:"English"}),row({id:"oldsub",name:"Old subject",active:false}),row({id:"foreignsub",name:"Other subject",branchId:"other"})],
 classSubjects:[row({classId:"c6",subjectId:"ga",teacherId:"t1",academicPeriodId:"term1"}),row({classId:"c6",subjectId:"ga",teacherId:"t1",academicPeriodId:"term0"}),row({classId:"c7",subjectId:"eng",teacherId:"t2",academicPeriodId:"term1"}),
  row({classId:"old1",subjectId:"ga",teacherId:"t1"}),row({classId:"old2",subjectId:"ga",teacherId:"t1"}),row({classId:"old6",subjectId:"ga",teacherId:"t1"}),row({classId:"ended",subjectId:"ga",teacherId:"t1"}),row({classId:"foreign",subjectId:"ga",teacherId:"t1"}),
  row({classId:"c6",subjectId:"oldsub",teacherId:"t1"}),row({classId:"c6",subjectId:"foreignsub",teacherId:"t1"}),row({classId:"c8",subjectId:"eng",teacherId:"t1",isDeleted:true}),row({classId:"c6",subjectId:"eng",teacherId:"t1",branchId:"other"}),
  row({classId:"c7",subjectId:"ga",teacherId:"t1",academicPeriodId:"term0"}),row({classId:"missing",subjectId:"ga",teacherId:"t1"})],
 academicPeriods:[row({id:"term1"}),row({id:"term0"})],
 schoolBranchSettings:[row({currentAcademicPeriodId:"term1",updatedAt:100})]
};
test("branch admin sees only the three active branch classes, in order, without synthetic or duplicate historical cards",()=>{
 const c=activeDocumentCatalogue(admin,relations);
 assert.deepEqual(c.classes,[["c6","Basic 6"],["c7","Basic 7"],["c8","Basic 8"]]);
 assert.deepEqual(c.pairs.map(p=>[p.classId,p.subjectId]),[["c6","ga"],["c7","eng"],["c7","ga"]]);
 assert.ok(c.pairs.every(p=>!Object.hasOwn(p,"historical")));
});
test("teacher only sees classes with current subject assignments, not a prior period or another teacher's class",()=>{
 const c=activeDocumentCatalogue(teacher,relations);
 assert.deepEqual(c.classes,[["c6","Basic 6"]]);
 assert.deepEqual(c.pairs.map(p=>[p.classId,p.subjectId]),[["c6","ga"]]);
 assert.deepEqual(activeDocumentCatalogue({...teacher,teacherId:"t2"},relations).classes,[["c7","Basic 7"]]);
 assert.deepEqual(activeDocumentCatalogue({...teacher,teacherId:"missing"},relations),{classes:[],pairs:[]});
});
test("branch and school boundaries apply even if inconsistent or foreign relationship rows were cached",()=>{
 for(const s of [{...admin,branchId:"no-branch"},{...admin,schoolId:"other"},{...admin,accountId:"other"}]){
  assert.deepEqual(activeDocumentCatalogue(s,relations),{classes:[],pairs:[]});
 }
});
test("a newly added active class shows for the administrator even before subjects are assigned",()=>{
 const modified={...relations,classes:[...relations.classes,row({id:"c10",name:"Basic 10"})]};
 assert.deepEqual(activeDocumentCatalogue(admin,modified).classes.map(([id])=>id),["c6","c7","c8","c10"]);
 assert.ok(!activeDocumentCatalogue(teacher,modified).classes.some(([id])=>id==="c10"));
});
test("stale selection disappears synchronously when class or subject is removed",()=>{
 const c=activeDocumentCatalogue(admin,relations);
 assert.deepEqual(activeDocumentSelection(c,"c6","ga"),{classId:"c6",subjectId:"ga"});
 assert.deepEqual(activeDocumentSelection(c,"old6","ga"),{classId:"",subjectId:""});
 assert.deepEqual(activeDocumentSelection(c,"c6","oldsub"),{classId:"c6",subjectId:""});
 assert.deepEqual(activeDocumentSelection(c,"c8","eng"),{classId:"c8",subjectId:""});
 const removed={...relations,classes:relations.classes.map(c=>c.id==="c6"?{...c,isDeleted:true}:c)};
 assert.deepEqual(activeDocumentSelection(activeDocumentCatalogue(admin,removed),"c6","ga"),{classId:"",subjectId:""});
});
test("hiding retired groups does not mutate retained relations or old authorization rules",()=>{
 const oldGroup={classId:"old1",subjectId:"ga",kind:"test"};
 const before=JSON.stringify(relations);
 assert.equal(canAccessGroup(admin,oldGroup,relations),true);
 assert.ok(!activeDocumentCatalogue(admin,relations).pairs.some(p=>p.classId==="old1"));
 assert.equal(JSON.stringify(relations),before);
});
test("one compact tab row, same dimensions as Reports and immediately scoped draft list",()=>{
 const w=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
 const labels=[...w.matchAll(/\{kind:"[^"]+",label:"([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(labels,["Test Papers","Question Bank","Lesson Notes","Materials"]);
 assert.match(w,/\{kinds.map\(k=>/);
 assert.match(w,/aria-pressed=\{kind===k.kind\}/);
 assert.doesNotMatch(w,/docs-test-tabs|Previous class|Previous subject|classIsHistorical|\.historical/);
 assert.match(w,/activeDocumentSelection\(catalogue,selectedClassId,selectedSubjectId\)/);
 assert.match(w,/visibleDrafts=group&&!documentGroupDenied\(scope,group\)\?localDrafts.filter\(d=>groupKey\(d.group\)===groupId\)/);
 const geometry=/min-height:31px;\s*border-radius:7px;\s*padding:4px 9px/;
 assert.match(w,geometry);
 assert.match(read("frontend/app/branch-admin/page.tsx"),geometry);
 assert.match(read("frontend/app/teacher/page.tsx"),geometry);
 assert.match(w,/overflow-x:auto/);
 assert.match(w,/\.docs-subtab-list button.is-active\{border-color:var\(--primary-color,#2563eb\)/);
});
test("Phase 7J deployed Web Locks fix remains included, with formatting backend upgrades and no schema change",()=>{
 const s=read("frontend/app/lib/documents/documentStore.ts");
 assert.match(s,/then\(async \(\):Promise<T>=>\{/);
 assert.match(s,/return manager\?await manager.request\("eleeveon-documents:"\+key,\{mode:"exclusive"\},work\):await work\(\)/);
 const m=JSON.parse(read("manifest-phase8k3.json"));
 assert.equal(m.phase,"8K.3");assert.ok(m.includes.includes("7J"));
 assert.ok(m.latestPaths.includes("app/components/role-portals/documents/DocumentsWorkspace.tsx"));assert.ok(m.latestPaths.includes("app/lib/documents/documentStore.ts"));assert.deepEqual(m.latestBackendPaths.sort(),["src/sync/documents/document-model.ts","src/sync/documents/lesson-plan.ts","src/sync/documents/page-layout.ts","src/sync/documents/question-set.ts","src/sync/documents/rich-document.ts"]);
 assert.ok(m.latestPaths.includes("app/lib/documents/document-catalog.ts"));
 assert.ok(m.documentsPaths.includes("app/lib/documents/document-catalog.ts"));
});
