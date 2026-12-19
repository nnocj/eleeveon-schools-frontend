import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {emptyFields,parseCommand,prepareDocument,documentFields} from "../frontend/app/lib/documents/document-model.ts";
import {matchesDocumentAcknowledgement,acknowledgeDocument,issueForCurrentHead,draftWriteDecision,shouldRefreshDocumentVisit} from "../frontend/app/lib/documents/document-integration.ts";
import {buildDocumentDocx,openDocumentPrint} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const scope={accountId:"a",schoolId:"s",branchId:"b",membershipId:"m",role:"teacher",teacherId:"t"};
const group={classId:"c6",subjectId:"ga",kind:"test"};
const fields={...emptyFields("test","term"),title:"Ga examination",body:"Ɛŋɔ é"};
const cmd=(patch={})=>parseCommand({id:randomUUID(),mutationId:randomUUID(),expectedVersion:0,operation:"save",group,fields,...patch});
const record=(command,previous)=>prepareDocument(scope,"u",command,previous,Date.now(),"Teacher A");
test("canonical acknowledgement checks all document fields and version before clearing the queue",()=>{
 const first=cmd(),remote=record(first);
 assert.equal(matchesDocumentAcknowledgement(first,remote),true);
 for(const change of [{title:"different"},{body:"different"},{archived:true},{academicPeriodId:"other"},{category:"Other"},{subjectId:"other"},{isDeleted:true},{version:2},{id:randomUUID()}]){
  assert.equal(matchesDocumentAcknowledgement(first,{...remote,...change}),false,JSON.stringify(change));
 }
 const deletion=cmd({id:remote.id,expectedVersion:remote.version,operation:"delete"});
 assert.equal(matchesDocumentAcknowledgement(deletion,record(deletion,remote)),true);
 assert.equal(matchesDocumentAcknowledgement(deletion,{...record(deletion,remote),isDeleted:false}),false);
});
test("first response preserves a later optimistic edit and removes only its own upload marker",()=>{
 const first=cmd(),confirmed=record(first),second=cmd({id:first.id,expectedVersion:1,fields:{...fields,body:"Newer"}});
 const optimistic=record(second,confirmed);
 const queue={record:optimistic,pending:[first,second],fileUploads:[first.mutationId,second.mutationId]};
 const next=acknowledgeDocument(queue,first,confirmed);
 assert.equal(next.record,optimistic);assert.equal(next.confirmed,confirmed);
 assert.deepEqual(next.pending,[second]);assert.deepEqual(next.fileUploads,[second.mutationId]);
 assert.equal(acknowledgeDocument(next,first,confirmed),undefined);
 assert.equal(issueForCurrentHead(next,first,"Late error"),undefined);
 assert.equal(issueForCurrentHead(next,second,"Conflict").issue,"Conflict");
});
test("older response cannot replace a newer confirmed school version",()=>{
 const first=cmd(),remote=record(first),newer=record(cmd({id:first.id,expectedVersion:1,fields:{...fields,title:"Updated"}}),remote);
 const next=acknowledgeDocument({record:remote,confirmed:newer,pending:[first]},first,remote);
 assert.equal(next.confirmed,newer);assert.equal(next.record,newer);assert.equal(next.pending.length,0);
 assert.equal(acknowledgeDocument({record:remote,pending:[first]},first,{...remote,body:"Changed"}),undefined);
});
test("draft compare-and-swap retains distinct fast-close and simultaneous-tab drafts",()=>{
 const old={group,fields,sourceVersion:1,updatedAt:10};
 const next={group,fields:{...fields,body:"Another draft"},sourceVersion:1};
 assert.equal(draftWriteDecision(undefined,next,undefined),"replace");
 assert.equal(draftWriteDecision(old,old,undefined),"same");
 assert.equal(draftWriteDecision(old,next,10),"replace");
 assert.equal(draftWriteDecision(old,next,9),"fork");
 assert.equal(draftWriteDecision(old,next,undefined),"fork");
 assert.equal(draftWriteDecision(old,{...next,sourceVersion:2},undefined),"fork");
});
test("document visits refresh only while online and visible, coalescing repeated visits",()=>{
 assert.equal(shouldRefreshDocumentVisit(undefined,100,true,true),true);
 assert.equal(shouldRefreshDocumentVisit(100,101,true,true),false);
 assert.equal(shouldRefreshDocumentVisit(100,60100,true,true),true);
 assert.equal(shouldRefreshDocumentVisit(100,101,true,true,true),true);
 assert.equal(shouldRefreshDocumentVisit(undefined,100,false,true,true),false);
 assert.equal(shouldRefreshDocumentVisit(undefined,100,true,false,true),false);
});
test("store protects draft transactions and pending queue; refresh never discards after offline failure",()=>{
 const s=read("frontend/app/lib/documents/documentStore.ts"),hook=read("frontend/app/lib/documents/useDocumentScope.ts");
 for(const value of ["draftWriteDecision(existing,next,expectedUpdatedAt)","current.updatedAt===expectedUpdatedAt","navigator.locks","runningDrains","drainAgain","runningVisitRefresh","isDocumentQueueHead(liveEntry,cmd)","acknowledgeDocument(latest,cmd,record)","if(!refreshed)throw Error","issueForCurrentHead(latest,command,issue)"])assert.ok(s.includes(value),value);
 assert.match(hook,/visibilitychange/);
 assert.match(s,/filter\(e=>e.pending.length>0&&!e.issue\)/);
 assert.ok(s.indexOf('"/sync/documents/file/upload"')<s.indexOf("acknowledgeDocument(latest,cmd,record)"));
});
test("draft recovery and local save work in the same editor without a network prerequisite",()=>{
 const w=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),k=read("frontend/app/components/role-portals/documents/WakDocumentEditor.tsx");
 for(const value of ["listDocumentDrafts(scope,group)","queueDraft(edit)","Save as copy","refreshDocumentsOnVisit","resumeDraft(d)","Discard draft","author-titlebar","position:sticky;top:0","disabled={saving||closing}","session.expectedUpdatedAt","session.key!==key"])assert.ok(w.includes(value),value);
 assert.match(k,/matches\(":disabled"\)/);
 const save=w.slice(w.indexOf("async function save(asCopy"),w.indexOf("async function change("));
 assert.ok(save.indexOf("queueDraft(edit)")<save.indexOf("saveLocalDocumentRecord("));
 assert.ok(save.indexOf("saveLocalDocumentRecord(")<save.indexOf("deleteDocumentDraft("));
});
const source={title:"Ga and French",school:"Example School",branch:"Main Campus",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Mock examination",body:"Ɛŋɔ é",examBranding:{primaryColor:"#8428b5"}};
test("older plain examination papers adopt school branding and candidate fields; question collections do not",()=>{
 const bytes=buildDocumentDocx(source),raw=new TextDecoder().decode(bytes);
 for(const value of ["Example School","8428B5","Candidate name","Ɛŋɔ é","word/footer1.xml"])assert.ok(raw.includes(value),value);
 const collection=new TextDecoder().decode(buildDocumentDocx({...source,documentType:"Question collection"}));
 assert.ok(collection.includes("Example School"));assert.ok(collection.includes("8428B5"));assert.ok(!collection.includes("Candidate name"));
 if(process.env.PHASE7J_LEGACY_DOCX)writeFileSync(process.env.PHASE7J_LEGACY_DOCX,Buffer.from(bytes));
});
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.style={};this.text="";}
 appendChild(child){this.children.push(child);return child;}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 set textContent(text){this.text=text;this.children=[];}
 get textContent(){return this.text+this.children.map(n=>n.textContent).join("");}
 all(tag){return [...(this.tag===tag?[this]:[]),...this.children.flatMap(n=>n.all(tag))];}
}
function fakePreview(){
 const body=new Element("body"),head=new Element("head");
 const doc={body,head,fonts:{ready:Promise.resolve()},createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element("#text"),{text}),querySelectorAll:tag=>body.all(tag)};
 const preview={document:doc,closed:false,prints:0,focus(){},print(){this.prints++;},close(){this.closed=true;}};
 return preview;
}
test("print preview uses actual table-header groups and working manual print and close controls",()=>{
 const preview=fakePreview();globalThis.window={open:()=>preview};
 try{
  openDocumentPrint({...source,richContent:{version:1,blocks:[{id:"table",type:"table",header:true,rows:[["Subject","Mark"],["Ga","95"]]}]}},false);
  assert.equal(preview.document.body.all("thead")[0].textContent,"SubjectMark");
  assert.equal(preview.document.body.all("tbody")[0].textContent,"Ga95");
  assert.match(preview.document.head.textContent,/table-header-group/);
  assert.equal(preview.prints,0);const [print,close]=preview.document.body.all("button");print.onclick();assert.equal(preview.prints,1);close.onclick();assert.equal(preview.closed,true);
 }finally{delete globalThis.window;}
});
test("automatic printing completes after font readiness and does not run against a closed window",async()=>{
 const preview=fakePreview();globalThis.window={open:()=>preview};
 try{
  openDocumentPrint(source,true);await new Promise(resolve=>setImmediate(resolve));assert.equal(preview.prints,1);
  const next=fakePreview();globalThis.window.open=()=>next;openDocumentPrint(source,true);next.close();await new Promise(resolve=>setImmediate(resolve));assert.equal(next.prints,0);
 }finally{delete globalThis.window;}
});
