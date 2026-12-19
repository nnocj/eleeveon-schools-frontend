import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {emptyFields,parseCommand,prepareDocument,documentFields} from "../frontend/app/lib/documents/document-model.ts";
import {documentEditSignature,rebaseSavedDocument,sameDocumentRevision} from "../frontend/app/lib/documents/document-integration.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const scope={accountId:"a",schoolId:"s",branchId:"b",membershipId:"m",role:"teacher",teacherId:"t"};
const group={classId:"c6",subjectId:"ga",kind:"test"};
const fields={...emptyFields("test","term"),title:"Ga examination",body:"Ɛŋɔ é"};
const commit=(f=fields,old)=>prepareDocument(scope,"u",parseCommand({id:old?.id??randomUUID(),mutationId:randomUUID(),expectedVersion:old?.version??0,operation:"save",group,fields:f}),old,Date.now(),"Teacher A");
test("save rebases the same editor on its exact committed identity and version",()=>{
 const first=commit(),start={group,fields},next=rebaseSavedDocument(start,start,first);
 assert.equal(next.dirty,false);assert.equal(next.base,documentEditSignature(next));
 const updated={group,fields:{...next.fields,body:"New Ɛŋɔ é"}},second=commit(updated.fields,first);
 assert.equal(second.id,first.id);assert.equal(second.version,2);
 assert.equal(rebaseSavedDocument(updated,updated,second).dirty,false);
 assert.equal(sameDocumentRevision(first,{...first,updatedAt:first.updatedAt+1}),true);
});
test("save-as-copy keeps canonical title and newer edits made during save",()=>{
 const start={group,fields},saved=commit({...fields,title:"Ga examination (copy)"});
 const current={group,fields:{...fields,body:"Later typing"}};
 const next=rebaseSavedDocument(start,current,saved);
 assert.equal(next.fields.title,"Ga examination (copy)");assert.equal(next.fields.body,"Later typing");
 assert.equal(next.dirty,true);
 assert.equal(next.base,documentEditSignature({group,fields:documentFields(saved)}));
 assert.equal(rebaseSavedDocument(start,{...current,group:{...group,classId:"c7"}},saved),undefined);
});
test("phone record grids are single-column including wider landscape touch phones",()=>{
 const card="frontend/app/components/role-portals/assessments/WorkspacePickerCards.tsx";
 const s=read(card),mobile=s.slice(s.indexOf("@media(max-width:759px)"));
 assert.match(s,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
 assert.match(mobile,/max-width:1100px.*any-pointer:coarse.*max-height:600px/);
 assert.match(mobile,/\.workspace-picker-grid\{grid-template-columns:minmax\(0,1fr\)/);
 assert.doesNotMatch(mobile,/grid-template-columns:repeat\(2/);
 for(const [f,sel] of [
 ["app/branch-admin/modules/AssessmentEntries.tsx",".ae-list.ae-entry-list"],
 ["app/teacher/modules/Assessmententry.tsx",".ae-list.ae-entry-list"],
 ["app/components/role-portals/documents/DocumentsWorkspace.tsx",".docs-grid"],
 ["app/branch-admin/modules/Fees.tsx",".finance-grid"],
 ["app/branch-admin/modules/finance/TermFeesRequirements.tsx",".ef-cards"],
 ["app/components/role-portals/shell/RolePortalShellContent.tsx",".ba-list"]]){
  const source=read("frontend/"+f),rule=source.slice(source.lastIndexOf("@media"));
  assert.ok(rule.includes(sel),f);assert.ok(rule.includes("grid-template-columns:minmax(0,1fr)"),f);
 }
});
test("save stays in editor and retains newer drafts before consuming old draft",()=>{
 const w=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
 const s=w.slice(w.indexOf("async function save(asCopy"),w.indexOf("async function change("));
 assert.match(s,/saveLocalDocumentRecord\(/);assert.match(s,/newSlot="edit:"\+committed.id/);
 assert.match(s,/existing:committed,draftSession:nextSession/);assert.match(s,/editRef.current=next;setEdit\(next\)/);
 assert.ok(s.indexOf("queueDraft(next,true)")<s.indexOf("deleteDocumentDraft("));
 assert.doesNotMatch(s,/finishClose\(/);
});
test("paper editor maintains the WAK text input and formatted document context",()=>{
 const r=read("frontend/app/components/role-portals/documents/RichDocumentEditor.tsx");
 const w=read("frontend/app/components/role-portals/documents/WakDocumentEditor.tsx");
 assert.match(r,/rich-paper-surface/);assert.match(r,/order:\(index\+1\)\*2/);
 assert.match(r,/paperTitleHost/);assert.match(r,/inlineObjectPreview/);assert.match(r,/rich-paper-watermark/);
 assert.match(w,/createPortal\(titleField,paperTitleHost\)/);assert.match(w,/paperBodyStyle/);
});
