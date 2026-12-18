import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {canAccessGroup,canCreateDocument,emptyFields,documentFields,parseCommand,prepareDocument,matchesHandoverFilter,documentAuthorName,documentAuthorLabel,readDocumentAttribution,handoverRegisterText,DOCUMENT_ATTRIBUTION_VERSION} from "../frontend/app/lib/documents/document-model.ts";
import {buildDocumentDocx} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const tenant={accountId:"acct",schoolId:"school",branchId:"branch"};
const admin={...tenant,role:"branch_admin",membershipId:"am",teacherId:""};
const former={...tenant,role:"teacher",membershipId:"fm",teacherId:"t1"};
const successor={...tenant,role:"teacher",membershipId:"sm",teacherId:"t2"};
const group={classId:"c6",subjectId:"ga",kind:"test"};
const rel=(data)=>({...tenant,active:true,...data});
const relations={classes:[rel({id:"c6",name:"Basic 6"})],subjects:[rel({id:"ga",name:"Ga"})],classSubjects:[rel({id:"cs",classId:"c6",subjectId:"ga",teacherId:"t2",academicPeriodId:"term"})],academicPeriods:[rel({id:"term"})],schoolBranchSettings:[rel({id:"set",currentAcademicPeriodId:"term"})]};
const cmd=(patch={})=>parseCommand({id:randomUUID(),mutationId:randomUUID(),expectedVersion:0,operation:"save",group,fields:{...emptyFields("test","term"),title:"Ga mock",body:"Confidential answer key Ɛŋɔ"},...patch});
const initial=()=>prepareDocument(former,"originalUser",cmd(),undefined,1700000000000,"Teacher Adɔ");
const update=(record,fields={...documentFields(record)},actor=successor,name="Teacher Aku")=>prepareDocument(actor,"newUser",cmd({id:record.id,expectedVersion:record.version,fields}),record,1700000100000,name);
test("new teacher inherits subject access, previous teacher loses access",()=>{
 assert.equal(canAccessGroup(successor,group,relations),true);
 assert.equal(canAccessGroup(former,group,relations),false);
 assert.equal(canAccessGroup(admin,group,relations),true);
});
test("school author snapshots follow records and are immutable after handover",()=>{
 const first=initial(),next=update(first,{...documentFields(first),title:"Ga mock revised",archived:true});
 assert.equal(first.createdByName,"Teacher Adɔ");
 assert.equal(next.createdByName,"Teacher Adɔ");
 assert.equal(next.createdByUserId,"originalUser");
 assert.equal(next.createdByTeacherId,"t1");
 assert.equal(next.createdAt,first.createdAt);
 assert.equal(next.updatedByName,"Teacher Aku");
 assert.equal(next.updatedByUserId,"newUser");
 assert.equal(next.attributionVersion,DOCUMENT_ATTRIBUTION_VERSION);
 assert.equal(first.archived,false);assert.equal(next.archived,true);
});
test("client-provided attribution metadata is stripped from commands",()=>{
 const first=initial();
 const forged=cmd({fields:{...first,createdByName:"Impostor",updatedByName:"Fake",createdByUserId:"fake",attributionVersion:99}});
 for(const k of ["createdByName","updatedByName","createdByUserId","attributionVersion"])assert.ok(!(k in forged.fields));
 const copy=prepareDocument(successor,"newUser",forged,undefined,1700000200000,"Teacher Aku");
 assert.equal(copy.createdByName,"Teacher Aku");
 assert.equal(copy.createdByUserId,"newUser");assert.notEqual(copy.id,first.id);
});
test("legacy records without names remain readable and safe to edit",()=>{
 const old={...initial(),createdByName:undefined,updatedByName:undefined,attributionVersion:undefined};
 assert.deepEqual(readDocumentAttribution(old),{});
 const next=update(old);
 assert.equal(next.createdByName,undefined);assert.equal(next.createdByUserId,old.createdByUserId);
 assert.equal(documentAuthorLabel(undefined,old.createdByUserId,"newUser"),"Staff member (name unavailable)");
 assert.equal(documentAuthorLabel(undefined,"newUser","newUser"),"You");
 assert.equal(documentAuthorName("  Ɛsi\u0000 A  "),"Ɛsi  A");
 assert.equal(documentAuthorName("x".repeat(400)).length,160);
});
test("handover filter shows work by other staff including archives, without attributing departure",()=>{
 const first=initial(),archived=update(first,{...documentFields(first),archived:true});
 assert.equal(matchesHandoverFilter(first,"newUser","others","all"),true);
 assert.equal(matchesHandoverFilter(archived,"newUser","others","all"),true);
 assert.equal(matchesHandoverFilter(archived,"newUser","others","active"),false);
 assert.equal(matchesHandoverFilter(archived,"originalUser","mine","archived"),true);
 assert.equal(matchesHandoverFilter(archived,"originalUser","others","all"),false);
});
test("historical class or subject access is confined to branch-admin and retained identities",()=>{
 for(const retired of [
  {...relations,classes:[rel({id:"c6",isDeleted:true})]},
  {...relations,subjects:[rel({id:"ga",active:false})]},
  {...relations,classSubjects:[rel({id:"cs",classId:"c6",subjectId:"ga",status:"archived",teacherId:"t2"})]}
 ]){
  assert.equal(canAccessGroup(admin,group,retired),true);
  assert.equal(canCreateDocument(admin,group,retired),false);
  assert.equal(canAccessGroup(successor,group,retired),false);
  assert.equal(canAccessGroup({...admin,branchId:"other"},group,retired),false);
 }
 assert.equal(canCreateDocument(admin,group,relations),true);
 assert.equal(canCreateDocument(successor,group,relations),true);
 assert.equal(canAccessGroup(admin,group,{...relations,classes:[]}),false);
 assert.equal(canAccessGroup(admin,group,{...relations,classSubjects:[]}),false);
});
test("document reuse is independent and archive remains reversible",()=>{
 const first=initial(),archived=update(first,{...documentFields(first),archived:true});
 const restored=update(archived,{...documentFields(archived),archived:false});
 const copy=prepareDocument(successor,"newUser",cmd({fields:{...documentFields(archived),title:"New Ga exam",academicPeriodId:"next",archived:false}}),undefined,1700000200000,"Teacher Aku");
 assert.equal(restored.archived,false);assert.equal(restored.createdByName,"Teacher Adɔ");
 assert.notEqual(copy.id,archived.id);assert.equal(copy.createdByName,"Teacher Aku");assert.equal(archived.title,"Ga mock");assert.equal(archived.archived,true);
});
test("handover register contains only listing metadata, marks pending records, excludes deleted and answers",()=>{
 const first=initial(),archived=update(first,{...documentFields(first),archived:true});
 const body=handoverRegisterText([{record:archived,pending:true},{record:{...first,title:"Hidden deleted record",isDeleted:true},pending:false}],"newUser",1700000200000,id=>id==="term"?"Term 1":"Other",time=>new Date(time).toISOString().slice(0,10));
 for(const phrase of ["Ga mock","Term 1","Archived","Teacher Adɔ","Teacher Aku","awaiting synchronisation","not a full backup"])assert.ok(body.includes(phrase),phrase);
 assert.doesNotMatch(body,/Confidential answer key|Hidden deleted record|originalUser|newUser/);
 const docx=Buffer.from(buildDocumentDocx({title:"Teaching handover register",body,school:"Eleeveon Example School",branch:"Main",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Handover Register"}));
 assert.equal(docx.subarray(0,2).toString(),"PK");assert.ok(docx.includes(Buffer.from("Teacher Adɔ")));assert.ok(!docx.includes(Buffer.from("Confidential answer key")));
 if(process.env.HANDOVER_DOCX_SAMPLE)writeFileSync(process.env.HANDOVER_DOCX_SAMPLE,docx);
});
test("server resolves author names within the authenticated account and accepts no client authorship fields",()=>{
 const service=read("backend/src/sync/sync.service.ts");
 assert.match(service,/tx.appUser.findMany\(\{where:\{accountId,id:\{in:\[\.\.\.ids\]\}\},select:\{id:true,fullName:true\}\}\)/);
 assert.ok(service.indexOf("await this.documentRelations(tx,identity,group)")<service.indexOf("this.documentAuthorNames(tx,identity.accountId,loaded)"));
 assert.match(service,/prepareDocument\(identity,actor.id,command,attributed,Date.now\(\),names.get\(actor.id\)/);
 assert.match(service,/!previous&&command.operation==="save"&&!canCreateDocument/);
 assert.match(service,/previous.academicPeriodId!==command.fields.academicPeriodId/);
 const store=read("frontend/app/lib/documents/documentStore.ts");
 assert.match(store,/record.attributionVersion===DOCUMENT_ATTRIBUTION_VERSION/);
 assert.match(store,/!existing&&operation==="save"&&!canCreateDocument/);
});
test("UI exposes school handover in the existing workspace and exports only permitted visible records",()=>{
 const ui=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
 assert.match(ui,/aria-pressed=\{handover\} onClick=\{toggleHandover\}>Handover/);
 assert.match(ui,/Created by \{authorName\(e.record\)\}/);
 assert.match(ui,/Last edited by/);
 assert.match(ui,/Download handover register/);
 assert.match(ui,/visible.filter\(e=>!e.record.isDeleted&&!e.issue\)/);
 assert.match(ui,/if\(!group\|\|!canAccessGroup\(scope,group,relations\)\)/);
 assert.match(ui,/activePairs.find/);
 assert.match(ui,/Archive it instead if it may be useful to another teacher/);
 assert.match(ui,/Previous period \(retained\)/);
});
