import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {emptyFields,prepareDocument,parseCommand} from "../frontend/app/lib/documents/document-model.ts";
import {draftMatchesSource,draftNeedsWrite,draftWriteDecision,sameDocumentRevision} from "../frontend/app/lib/documents/document-integration.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const scope={accountId:randomUUID(),schoolId:randomUUID(),branchId:randomUUID(),membershipId:randomUUID(),role:"branch_admin",teacherId:""};
const group={classId:randomUUID(),subjectId:randomUUID(),kind:"test"};
const fields={...emptyFields("test"),title:"Ga and French",body:"Ɛŋɔ é"};
const record=prepareDocument(scope,randomUUID(),parseCommand({id:randomUUID(),mutationId:randomUUID(),expectedVersion:0,operation:"save",group,fields}),undefined,100);
const draft={group,fields,sourceVersion:record.version,sourceUpdatedAt:100,updatedAt:200};
test("editing a same-version different school record is rejected",()=>{
 assert.equal(sameDocumentRevision(record,{...record,body:"Different content"}),false);
 assert.equal(sameDocumentRevision(record,{...record,version:2}),false);
 assert.equal(sameDocumentRevision(record,{...record,branchId:randomUUID()}),false);
 assert.equal(sameDocumentRevision(record,{...record,isDeleted:true}),false);
});
test("same content at the acknowledged version does not become a false edit conflict",()=>{
 assert.equal(sameDocumentRevision(record,{...record,updatedAt:999,updatedByName:"Teacher"}),true);
});
test("draft recovery requires the source version, timestamp and group",()=>{
 assert.equal(draftMatchesSource(draft,record),true);
 assert.equal(draftMatchesSource(draft,{...record,updatedAt:101}),false);
 assert.equal(draftMatchesSource(draft,{...record,subjectId:randomUUID()}),false);
 assert.equal(draftMatchesSource(draft,{...record,isDeleted:true}),false);
 assert.equal(draftMatchesSource({...draft,sourceVersion:2},record),false);
});
test("legacy editing drafts are recoverable as copies rather than silently replacing a school version",()=>{
 assert.equal(draftMatchesSource({...draft,sourceUpdatedAt:undefined},record),false);
 assert.equal(draftMatchesSource({...draft,sourceVersion:0},undefined),true);
});
test("same revision draft autosave skips identical content but saves a revert",()=>{
 assert.equal(draftNeedsWrite("start","start"),false);
 assert.equal(draftNeedsWrite("changed","start"),true);
 assert.equal(draftNeedsWrite("changed","start","changed"),false);
 assert.equal(draftNeedsWrite("start","start","changed"),true);
});
test("opening a recovered or generated copy requires an initial write even before editing",()=>{
 assert.equal(draftNeedsWrite("copy","copy",undefined,true),true);
 assert.equal(draftNeedsWrite("copy","copy","copy"),false);
});
test("draft write decisions distinguish different editing bases even at equal version",()=>{
 assert.equal(draftWriteDecision(draft,{...draft,sourceUpdatedAt:101},undefined),"fork");
 assert.equal(draftWriteDecision(draft,{...draft,sourceUpdatedAt:101},draft.updatedAt),"replace");
});
const ui=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),store=read("frontend/app/lib/documents/documentStore.ts");
test("Back waits for durable draft write and does not close on failure or newer edits",()=>{
 const close=ui.slice(ui.indexOf("async function close()"),ui.indexOf("const refresh=async"));
 assert.ok(close.includes("if(!await queueDraft(current,true))"));
 assert.ok(close.includes("if(editRef.current!==current)"));
 assert.ok(close.indexOf("if(!await queueDraft(current,true))")<close.lastIndexOf("finishClose()"));
 assert.match(ui,/Leave without saving the latest changes\?/);
});
test("switching to a recovered draft or generated exam copy awaits preservation of the original",()=>{
 assert.match(ui,/if\(current&&!await queueDraft\(current,true\)\)/);
 assert.match(ui,/original&&!await queueDraft\(original,true\)/);
 assert.match(ui,/if\(!await deleteDocumentDraft\(scope,documentDraftLogicalKey\(recovery\),recovery.updatedAt\)\)/);
});
test("draft retry decision happens within the serial write chain, with a dirty browser-close warning",()=>{
 assert.match(ui,/draftWrites.current.catch\(\(\)=>\{\}\).then\(async\(\)=>\{\s*if\(!draftNeedsWrite/);
 assert.match(ui,/addEventListener\("pagehide",flush\)/);
 assert.match(ui,/addEventListener\("beforeunload",warn\)/);
});
test("known server denial closes local access until an authorised refresh succeeds",()=>{
 assert.match(store,/if\(statusOf\(error\)===403\)\{\s*setDocumentGroupDenied\(scope,group,true\)/);
 assert.match(store,/guard\(\);setDocumentGroupDenied\(scope,group,false\)/);
 assert.match(store,/assertDocumentGroupAllowed\(scope,group\)/);
 assert.match(ui,/const editAllowed=!edit\|\|!documentGroupDenied\(scope,edit.group\)/);
 assert.match(ui,/group&&!documentGroupDenied\(scope,group\)\?entries.filter/);
});
test("print preview uses a mobile viewport without changing the print geometry",()=>{
 const exports=read("frontend/app/lib/documents/documentExport.ts");
 assert.match(exports,/viewport.content="width=device-width, initial-scale=1"/);
 assert.match(exports,/@media screen and \(max-width:600px\)/);
 assert.match(exports,/@media print\{[^}]*body\{/);
});
