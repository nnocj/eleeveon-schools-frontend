import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {canAccessGroup,emptyFields,parseCommand,fieldsFor,prepareDocument,sameGroup,sameTenant,scopeKey,validPeriod,DOCUMENT_TABLE,DOCUMENT_PAGE_SIZE} from "../frontend/app/lib/documents/document-model.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const tenant={accountId:"a",schoolId:"s",branchId:"b"};
const teacher={...tenant,role:"teacher",membershipId:"m1",teacherId:"t1"};
const admin={...tenant,role:"branch_admin",membershipId:"m2",teacherId:""};
const incoming={...teacher,teacherId:"t2",membershipId:"m3"};
const group={classId:"c",subjectId:"math",kind:"test"};
const related=(fields)=>({...tenant,active:true,...fields});
const relations={classes:[related({id:"c"})],subjects:[related({id:"math"}),related({id:"eng"})],classSubjects:[related({id:"cs1",classId:"c",subjectId:"math",teacherId:"t1",academicStructureId:"year",academicPeriodId:"term"}),related({id:"cs2",classId:"c",subjectId:"eng",teacherId:"t2",academicStructureId:"year",academicPeriodId:"term"})],academicPeriods:[related({id:"term"}),related({id:"future"}),{...tenant,branchId:"other",id:"private"}],schoolBranchSettings:[related({id:"settings",currentAcademicStructureId:"year",currentAcademicPeriodId:"term"})]};
const cmd=(changes={})=>parseCommand({id:randomUUID(),mutationId:randomUUID(),expectedVersion:0,group,operation:"save",fields:{...emptyFields("test","term"),title:"End of term practice",body:"First question"},...changes});
test("shared protocol is byte identical between frontend and backend",()=>assert.equal(read("frontend/app/lib/documents/document-model.ts"),read("backend/src/sync/documents/document-model.ts")));
test("branch admin sees all class subjects; teacher only own class subject",()=>{
 assert.equal(canAccessGroup(teacher,group,relations),true);
 assert.equal(canAccessGroup(admin,{...group,subjectId:"eng"},relations),true);
 assert.equal(canAccessGroup(teacher,{...group,subjectId:"eng"},relations),false);
 assert.equal(canAccessGroup({...teacher,branchId:"other"},group,relations),false);
 assert.equal(canAccessGroup(admin,{...group,subjectId:"nonexistent"},relations),false);
});
test("current teacher assignment changes access; former teacher cannot keep access through authorship",()=>{
 const next={...relations,classSubjects:[{...relations.classSubjects[0],teacherId:"t2"},relations.classSubjects[1]]};
 assert.equal(canAccessGroup(teacher,group,next),false);assert.equal(canAccessGroup(incoming,group,next),true);
 const previous=prepareDocument(teacher,"formerUser",cmd(),undefined,1000);
 const edited=prepareDocument(incoming,"newUser",cmd({id:previous.id,expectedVersion:1,fields:{...previous,title:"Updated"}}),previous,2000);
 assert.equal(edited.createdByUserId,"formerUser");assert.equal(edited.createdByTeacherId,"t1");
 assert.equal(edited.updatedByUserId,"newUser");assert.equal(edited.version,2);assert.equal(edited.accountId,tenant.accountId);
});
test("stale and deleted teaching assignments do not grant teacher access",()=>{
 for(const patch of [{academicPeriodId:"previous"},{academicStructureId:"old"},{active:false},{isDeleted:true},{status:"revoked"},{branchId:"other"}]){
  assert.equal(canAccessGroup(teacher,group,{...relations,classSubjects:[{...relations.classSubjects[0],...patch}]}),false);
 }
});
test("records can be relabelled by term and duplicated into another term while keeping source",()=>{
 const initial=prepareDocument(teacher,"u",cmd(),undefined,1);
 const next=prepareDocument(teacher,"u",cmd({id:initial.id,expectedVersion:1,fields:{...initial,academicPeriodId:"future"}}),initial,2);
 assert.equal(next.id,initial.id);assert.equal(next.academicPeriodId,"future");
 const copied=prepareDocument(admin,"auser",cmd({fields:{...initial,academicPeriodId:"future",title:"Copy"}}),undefined,3);
 assert.notEqual(copied.id,initial.id);assert.equal(initial.academicPeriodId,"term");
 assert.equal(validPeriod(admin,"private",relations),false);assert.equal(validPeriod(admin,"future",relations),true);
});
test("delete retains source as a school-scoped tombstone; stale edits and destination changes fail",()=>{
 const initial=prepareDocument(teacher,"u",cmd(),undefined,1);
 assert.throws(()=>prepareDocument(teacher,"u",cmd({id:initial.id}),initial,2),/changed elsewhere/);
 assert.throws(()=>prepareDocument(teacher,"u",cmd({id:initial.id,expectedVersion:1,group:{...group,subjectId:"eng"}}),initial,2),/outside/);
 const deleted=prepareDocument(admin,"u",cmd({id:initial.id,expectedVersion:1,operation:"delete",fields:initial}),initial,3);
 assert.equal(deleted.isDeleted,true);assert.equal(deleted.body,initial.body);
 assert.throws(()=>prepareDocument(admin,"u",cmd({id:initial.id,expectedVersion:2}),deleted,4),/changed elsewhere/);
});
test("document fields are bounded, Unicode preserved and invalid links rejected",()=>{
 const testFields=fieldsFor("test",{...emptyFields("test"),title:"  Ga test  ",body:"Ɛ ɔ ŋ ɖ ƒ ɣ ʋ é è ç"});
 assert.equal(testFields.title,"Ga test");assert.equal(testFields.body,"Ɛ ɔ ŋ ɖ ƒ ɣ ʋ é è ç");
 assert.throws(()=>fieldsFor("test",{...testFields,body:"a".repeat(32001)}),/too long/);
 assert.throws(()=>fieldsFor("test",{...testFields,category:"other thing"}),/examination type/);
 for(const url of ["javascript:alert(1)","file:///test","https://user:password@site.com","not a link"])assert.throws(()=>fieldsFor("material",{...emptyFields("material"),title:"Resource",url}),/valid/);
 assert.equal(fieldsFor("material",{...emptyFields("material"),title:"Book",url:"https://example.com/book"}).url,"https://example.com/book");
});
test("workspace and group keys isolate accounts, schools, branches, members, roles, subjects and kinds",()=>{
 for(const patch of [{accountId:"another"},{schoolId:"another"},{branchId:"another"},{membershipId:"another"},{role:"branch_admin"},{teacherId:"another"}])assert.notEqual(scopeKey({...teacher,...patch}),scopeKey(teacher));
 assert.equal(sameGroup(group,{...group,kind:"material"}),false);assert.equal(sameTenant(tenant,{...tenant,branchId:"x"}),false);
});
test("backend uses existing JWT, active membership, sync policy, bounded group read and stable write replay",()=>{
 const controller=read("backend/src/sync/sync.controller.ts"),service=read("backend/src/sync/sync.service.ts");
 assert.match(controller,/@UseGuards\(JwtAuthGuard, RolesGuard\)/);
 assert.match(controller,/@Post\("documents\/read"\)/);assert.match(controller,/@Post\("documents\/write"\)/);
 const docs=service.slice(service.indexOf("private async verifiedDocumentScope"),service.indexOf("  async push(actor"));
 for(const field of ["userId:actor.id","active:true","endedAt:null","suspendedAt:null","assertCanPush","assertCanPull","canAccessGroup","sameTenant(previous,identity)","lastMutationFingerprint","command.expectedVersion","DOCUMENT_PAGE_SIZE+1","tableName:DOCUMENT_TABLE","validPeriod"])assert.ok(docs.includes(field),field);
 assert.equal(DOCUMENT_TABLE,"schoolDocuments");assert.equal(DOCUMENT_PAGE_SIZE,25);
});
test("local writes and queue commit before network, no additional token or network gate on editor",()=>{
 const store=read("frontend/app/lib/documents/documentStore.ts"),ui=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
 const local=store.slice(store.indexOf("export async function saveLocalDocument"),store.indexOf("const locks="));
 assert.match(local,/documentsDb.transaction\("rw"/);assert.match(local,/pending:\[\.\.\.\(old\?\.pending\?\?\[\]\),command\]/);
 assert.doesNotMatch(local,/syncHttp|navigator.onLine/);assert.match(store,/response=await syncHttp<DocumentWriteResponse>/);
 assert.match(store,/acknowledgeDocument\(latest,cmd,record\)/);assert.match(read("frontend/app/lib/documents/document-integration.ts"),/entry.pending.slice\(1\)/);assert.match(store,/getSessionGeneration/);assert.match(store,/readFinancePortalMembership/);
 assert.match(ui,/liveQuery\(\(\)=>listDocuments/);assert.match(ui,/await saveLocalDocumentRecord[\s\S]*?setEdit\(next\)[\s\S]*?void drainDocuments/);
 assert.match(ui,/onEscape=\{close\}/);assert.match(ui,/onClick=\{close\}/);assert.doesNotMatch(ui,/Loading assessments|Refresh before/);
});
test("both portals use the existing toolbar and route-specific academic dependencies",()=>{
 for(const role of ["teacher","branch-admin"]){
  const p=read("frontend/app/"+role+"/page.tsx");
  assert.match(p,/key: "documentsWorkspace", label: "Documents"/);assert.match(p,/documentsWorkspace: DocumentsWorkspace/);assert.match(p,/useDocumentsBackgroundSync\(\)/);assert.match(p,/IS_INDEPENDENT_RUNTIME \|\| isIndependentPwaRoute\(\)/);
 }
 assert.match(read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),/useRegisterBranchWorkspaceToolbar\("documentsWorkspace"/);
 assert.match(read("frontend/app/components/role-portals/shell/RolePortalShellContent.tsx"),/tab === "documentsWorkspace".*"classes".*"classSubjects".*"academicPeriods"/);
});
test("cumulative manifest has all previous files, new selected overlay, and no schema change or build",()=>{
 const m=JSON.parse(read("manifest-phase8k3.json"));
 assert.equal(m.phase,"8K.3");assert.equal(m.files.length,332);assert.equal(m.backendFiles.length,14);
 assert.equal(m.documentsPaths.length,268);assert.equal(m.documentsBackendPaths.length,11);
 for(const [folder,all] of [["frontend",m.files],["backend",m.backendFiles]])for(const f of all){
  assert.equal(f.targetHash,createHash("sha256").update(f.binary?readFileSync(new URL("../"+folder+"/"+f.path,import.meta.url)):read(folder+"/"+f.path).replace(/\r\n?/g,"\n").replace(/^\uFEFF/,"")).digest("hex"),f.path);
  assert.doesNotMatch(f.path,/schema\.prisma|migrations\//);
 }
 const push=read("Apply-and-Push-Phase8K3.ps1"),apply=read("Apply-Phase8K3.ps1");
 assert.match(push,/\$DocumentsOnly/);assert.match(apply,/\$manifest.documentsBackendPaths/);
 assert.doesNotMatch(push,/(npm|pnpm|yarn)\s+(run\s+)?build|prisma\s+(migrate|generate)/i);
});
