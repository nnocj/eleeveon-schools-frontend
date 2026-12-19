import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {wakWorkspaceInsets,wakDockGeometry} from "../frontend/app/lib/documents/wak1.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const workspace=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
test("all four document kinds are edited in an in-flow full-width page and only utilities use the portal",()=>{
 const editor=workspace.slice(workspace.indexOf('{modal==="edit"&&edit&&editAllowed&&<section'),workspace.indexOf('{modal==="export"&&edit&&editAllowed&&<section'));
 assert.match(editor,/className="docs-editor-page"/);
 for(const name of ["MaterialDetailsEditor","QuestionPaperEditor","LessonPlanEditor","RichDocumentEditor"])assert.ok(editor.includes("<"+name));
 assert.doesNotMatch(editor,/BranchViewportPortal|ba-modal|aria-modal/);
 assert.match(workspace,/\{!pageOpen&&<>\s*<nav className="docs-tabs/);
 assert.match(workspace,/\{modal&&!pageOpen&&<BranchViewportPortal/);
 assert.match(workspace,/\.docs-editor-page\{[^}]*width:100%/);
 assert.match(workspace,/\.docs-editor-bar\{position:sticky;top:0/);
});
test("properties and downloads can be expanded without replacing the active editor",()=>{
 for(const label of ["Details","Preview","Download","Save","Back to documents"])assert.ok(workspace.includes(label),label);
 assert.match(workspace,/\{propertiesOpen&&!pasteReviewOpen&&<section/);
 assert.match(workspace,/\{exportsOpen&&<section/);
 assert.match(workspace,/setPropertiesOpen\(key.startsWith\("copy:"\)\|\|key.startsWith\("recovered:"\)\|\|!group\)/);
 assert.match(workspace,/filter:\(\)=>\{if\(modal==="edit"\)toggleEditorPanel\("details"\)/);
 assert.match(workspace,/more:\(\)=>\{if\(modal==="edit"\)toggleEditorPanel\("downloads"\)/);
 assert.match(workspace,/add:\(\)=>\{if\(!pageOpen\)newDocument/);
 assert.match(workspace,/search:value=>\{if\(!pageOpen\)setSearch/);
 assert.match(workspace,/print:\(\)=>\{if\(pageOpen\)exportCurrent\("pdf"\);else sharedPrint/);
 assert.match(workspace,/e.key.toLowerCase\(\)==="s"/);
});
test("leaving the editor flushes local drafts and restores the catalogue position for the same subject",()=>{
 assert.match(workspace,/if\(!await queueDraft\(current,true\)\)/);
 assert.match(workspace,/editRef.current=null;setModal\(null\)/);
 assert.match(workspace,/mounted.current=false;clearDraftTimer\(\);const current=editRef.current;if\(current\?\.draftSession&&!savingRef.current&&!skipDraft.current\)queueDraft\(current,true\)/);
 assert.match(workspace,/returnScroll.current=\{group:groupId,top:pane.scrollTop\}/);
 assert.match(workspace,/pane.scrollTop=previous.group===groupId\?previous.top:0/);
 assert.match(workspace,/if\(pageOpen\)\{pane.scrollTop=0;return;\}/);
});
test("mobile question and lesson outlines collapse independently without hiding add actions",()=>{
 for(const [file,prefix] of [["QuestionPaperEditor","question"],["LessonPlanEditor","lesson"]]){
  const s=read("frontend/app/components/role-portals/documents/"+file+".tsx");
  assert.match(s,/\[outlineOpen,setOutlineOpen\]=useState\(false\)/);
  assert.ok(s.includes('aria-expanded={outlineOpen}'));
  assert.ok(s.includes('.'+prefix+'-outline-items:not(.is-open){display:none}'));
  assert.match(s,new RegExp('<RibbonSlot tab="content" label="Add (question|section)"[^>]*><div className="'+prefix+'-add"'));
 }
});
test("WAK dock reserves only its overlap with the role shell's scroll viewport",()=>{
 const d=wakDockGeometry({width:360,height:720});
 assert.deepEqual(wakWorkspaceInsets({top:110,bottom:720},d.top),{inset:310,available:300});
 assert.deepEqual(wakWorkspaceInsets({top:110,bottom:380},d.top),{inset:0,available:270});
 assert.deepEqual(wakWorkspaceInsets({top:150,bottom:200},100),{inset:50,available:0});
 assert.deepEqual(wakWorkspaceInsets({top:-50,bottom:550},400,20),{inset:150,available:380});
});
test("WAK page geometry restores the prior scroll padding when dismissed",()=>{
 const s=read("frontend/app/components/role-portals/documents/WakDocumentEditor.tsx");
 for(const value of ['closest<HTMLElement>(".docs-editor-page")','page?.closest<HTMLElement>(".app-content")','wakWorkspaceInsets(pane.getBoundingClientRect(),top,viewportTop)','page.style.removeProperty("--wak-dock-inset")','pane.style.setProperty("scroll-padding-bottom",priorPadding,priorPriority)','pane.style.removeProperty("scroll-padding-bottom")'])assert.ok(s.includes(value),value);
 assert.match(workspace,/padding:0 0 calc\(10px \+ var\(--wak-dock-inset,0px\)\)/);
});
test("8B is cumulative, including 8A and the 7J TypeScript fix, with both Phase 8C formatting protocol paths",()=>{
 const m=JSON.parse(read("manifest-phase8k3.json"));
 assert.equal(m.phase,"8K.3");assert.deepEqual(m.includes.slice(-19),["7J","8A","8B","8C","8D","8E","8F","8G","8G.1","8G.2","8G.3","8G.4","8G.5","8H","8I","8J","8K.1","8K.2","8K.3"]);
 assert.equal(m.files.length,332);assert.equal(m.backendFiles.length,14);assert.deepEqual(m.latestBackendPaths.sort(),["src/sync/documents/document-model.ts","src/sync/documents/lesson-plan.ts","src/sync/documents/page-layout.ts","src/sync/documents/question-set.ts","src/sync/documents/rich-document.ts"]);
 for(const p of ["app/components/role-portals/documents/DocumentsWorkspace.tsx","app/components/role-portals/documents/WakDocumentEditor.tsx","app/components/role-portals/documents/QuestionPaperEditor.tsx","app/components/role-portals/documents/LessonPlanEditor.tsx","app/lib/documents/wak1.ts","app/lib/documents/document-catalog.ts","app/lib/documents/documentStore.ts"])assert.ok(m.latestPaths.includes(p),p);
});
