import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {MATERIAL_MAX_BYTES,MATERIAL_FORMAT_VERSION,MATERIAL_ACCEPT,materialMime,safeMaterialName,validateMaterialAttachment,validateMaterialInfo,emptyMaterialInfo,materialStorageKey,validMaterialHeader,materialSearchText,materialSummary,sameMaterialFile} from "../frontend/app/lib/documents/material-model.ts";
import {fieldsFor,parseCommand,documentFields,emptyFields,prepareDocument,canAccessGroup} from "../frontend/app/lib/documents/document-model.ts";
import {documentPlainText,buildDocumentDocx,crc32} from "../frontend/app/lib/documents/documentExport.ts";
import {richFromPlain} from "../frontend/app/lib/documents/rich-document.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const bytes=Buffer.from("%PDF-1.7\nexample");
const attachment=()=>({id:randomUUID(),name:"Ɔkyeame – worksheet.pdf",mimeType:"application/pdf",sizeBytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});
const info=()=>({version:1,type:"Worksheet",topic:" Fractions ",tags:[" Ɛwe ","revision","revision"],attachment:attachment()});
const tenant={accountId:"acc",schoolId:"school",branchId:"branch"},scope={...tenant,membershipId:"membership",teacherId:"t1",role:"teacher"};
const group={kind:"material",classId:"c1",subjectId:"math"};
const relations={classes:[{...tenant,id:"c1"},{...tenant,id:"c2"}],subjects:[{...tenant,id:"math"}],classSubjects:[{...tenant,classId:"c1",subjectId:"math",teacherId:"t1"},{...tenant,classId:"c2",subjectId:"math",teacherId:"t2"}],academicPeriods:[]};
const fields=(m=info())=>({...emptyFields("material"),title:"Fraction practice",body:"Description",url:"https://example.test/lesson",materialInfo:m});
const command=(id,version,f,g=group,operation="save")=>parseCommand({id,mutationId:randomUUID(),expectedVersion:version,group:g,fields:f,operation});
test("material metadata model is identical on both sides, defaults accept file-less links and notes",()=>{
 assert.equal(read("frontend/app/lib/documents/material-model.ts"),read("backend/src/sync/documents/material-model.ts"));
 assert.equal(read("frontend/app/lib/documents/document-model.ts"),read("backend/src/sync/documents/document-model.ts"));
 assert.equal(MATERIAL_FORMAT_VERSION,1);
 assert.deepEqual(validateMaterialInfo(emptyMaterialInfo()),emptyMaterialInfo());
 assert.equal(fieldsFor("material",fields(emptyMaterialInfo())).url,"https://example.test/lesson");
 const m=validateMaterialInfo(info());assert.equal(m.topic,"Fractions");assert.deepEqual(m.tags,["Ɛwe","revision"]);
 assert.match(materialSearchText(m,"https://example.test"),/Ɛwe revision Ɔkyeame/);
 assert.match(materialSummary(m).join(" "),/Original file: Ɔkyeame/);
});
test("reject invalid attachment types, sizes, filenames, storage paths, and forged metadata",()=>{
 const a=attachment();assert.deepEqual(validateMaterialAttachment(a),a);
 for(const change of [{name:"../bad.pdf"},{name:"C:\\bad.pdf"},{name:"bad.exe"},{name:"bad.html"},{name:"bad.svg"},{name:"CON.pdf"},{name:"bad.pdf\r\n"},{sizeBytes:0},{sizeBytes:MATERIAL_MAX_BYTES+1},{sizeBytes:1.5},{mimeType:"text/html"},{sha256:"not-a-hash"},{id:"../../other"}])assert.throws(()=>validateMaterialAttachment({...a,...change}),undefined,JSON.stringify(change));
 assert.equal(materialMime("Test.DOCX"),"application/vnd.openxmlformats-officedocument.wordprocessingml.document");
 assert.match(MATERIAL_ACCEPT,/\.mp4/);assert.match(MATERIAL_ACCEPT,/\.pdf/);assert.doesNotMatch(MATERIAL_ACCEPT,/\.exe|\.html|\.svg/);
 assert.equal(safeMaterialName("Élève.pdf"),"Élève.pdf");
 for(const change of [{version:2},{type:"Dangerous"},{topic:"a".repeat(121)},{tags:Array(9).fill("tag")},{tags:[""]},{tags:["x".repeat(41)]},{attachment:null}])assert.throws(()=>validateMaterialInfo({...info(),...change}));
 assert.throws(()=>fieldsFor("test",{...fields(),category:"Class exercise"}),/material/);
 assert.throws(()=>fieldsFor("material",{...fields(),url:"javascript:alert(1)"}),/valid/);
});
test("allow supported binary signatures and valid UTF-8, reject disguised and empty payloads",()=>{
 assert.ok(validMaterialHeader("x.pdf",bytes));
 assert.ok(validMaterialHeader("x.docx",Uint8Array.from([80,75,3,4,0])));
 assert.ok(validMaterialHeader("x.png",Uint8Array.from([137,80,78,71,13,10,26,10])));
 assert.ok(validMaterialHeader("x.mp4",Buffer.from("0000ftypmp42")));
 assert.ok(validMaterialHeader("x.txt",Buffer.from("Ga: ɛ ŋ; français é")));
 for(const name of ["x.pdf","x.docx","x.png","x.mp4","x.exe","x.html"])assert.equal(validMaterialHeader(name,Buffer.from("<script>bad</script>")),false);
 assert.equal(validMaterialHeader("x.txt",Uint8Array.from([255,0,1])),false);
 assert.equal(validMaterialHeader("x.txt",new Uint8Array()),false);
});
test("separate immutable storage keys are tenant and document bound, with no path traversal",()=>{
 const a=attachment(),id=randomUUID(),key=materialStorageKey(tenant,id,a);
 assert.equal(key,"acc/school/branch/"+id+"/"+a.id+"-"+a.sha256);
 assert.equal(key,materialStorageKey(tenant,id,a));
 for(const patch of [{accountId:"other"},{schoolId:"other"},{branchId:"other"}])assert.notEqual(key,materialStorageKey({...tenant,...patch},id,a));
 assert.notEqual(key,materialStorageKey(tenant,randomUUID(),a));
 assert.notEqual(key,materialStorageKey(tenant,id,{...a,id:randomUUID()}));
 assert.throws(()=>materialStorageKey({...tenant,branchId:"../other"},id,a));
 assert.ok(sameMaterialFile(a,{...a}));assert.ok(!sameMaterialFile(a,{...a,sha256:"a".repeat(64)}));assert.ok(!sameMaterialFile(a,undefined));
});
test("canonical catalogue persists resource fields but discards unknown byte and URL fields; edit/archive/delete preserve metadata",()=>{
 const m=info(),base=fields({...m,attachment:{...m.attachment,blob:"base64-secrets",storageKey:"fake",signedUrl:"fake"}});
 const normalized=fieldsFor("material",base);
 assert.equal(normalized.materialInfo.attachment.blob,undefined);assert.equal(normalized.materialInfo.attachment.storageKey,undefined);assert.equal(normalized.materialInfo.attachment.signedUrl,undefined);
 const id=randomUUID(),first=prepareDocument(scope,"actor",command(id,0,base),undefined,1);
 const old=fieldsFor("material",{...emptyFields("material"),title:"Old resource",url:"https://example.test"}),
 legacy=prepareDocument(scope,"actor",command(randomUUID(),0,old),undefined,1);
 assert.equal(legacy.materialInfo,undefined);
 assert.throws(()=>prepareDocument(scope,"actor",command(id,1,old),first,2),/Update the app/);
 const updated=prepareDocument(scope,"actor",command(id,1,{...documentFields(first),title:"Updated"}),first,2);
 assert.equal(updated.createdByUserId,"actor");assert.deepEqual(updated.materialInfo,first.materialInfo);
 const archived=prepareDocument(scope,"actor",command(id,2,{...documentFields(updated),archived:true}),updated,3);
 assert.ok(archived.archived);assert.deepEqual(archived.materialInfo,first.materialInfo);
 const deleted=prepareDocument(scope,"actor",command(id,3,documentFields(archived),group,"delete"),archived,4);
 assert.ok(deleted.isDeleted);assert.deepEqual(deleted.materialInfo,first.materialInfo);
 const removed=prepareDocument(scope,"actor",command(id,1,{...documentFields(first),materialInfo:{...first.materialInfo,attachment:undefined}}),first,2);
 assert.equal(removed.materialInfo.attachment,undefined);
});
test("materials remain class-subject scoped and can be independently reused by authorized staff",()=>{
 const id=randomUUID(),first=prepareDocument(scope,"teacher",command(id,0,fields()),undefined,1);
 const destination={...group,classId:"c2"},admin={...scope,role:"branch_admin",teacherId:""};
 assert.ok(canAccessGroup(scope,group,relations));assert.ok(!canAccessGroup(scope,destination,relations));
 assert.ok(canAccessGroup(admin,destination,relations));assert.ok(canAccessGroup({...scope,teacherId:"t2"},destination,relations));
 assert.ok(!canAccessGroup({...scope,branchId:"other"},group,relations));
 const copy=prepareDocument(admin,"admin",command(randomUUID(),0,{...documentFields(first),title:"For Basic 7"},destination),undefined,2);
 assert.notEqual(copy.id,first.id);assert.equal(first.classId,"c1");assert.equal(copy.classId,"c2");
 assert.notEqual(materialStorageKey(first,first.id,first.materialInfo.attachment),materialStorageKey(copy,copy.id,copy.materialInfo.attachment));
});
test("resource description export is editable Word, uses school branding and metadata, does not expose storage paths or candidate fields",()=>{
 const source={title:"Revision – Ga & Mathematics",body:"",richContent:richFromPlain("Ɛ Ŋ ɣ; français é"),school:"Eleeveon Example School",branch:"Main Campus",className:"Basic 6",subjectName:"Mathematics",period:"Term 1",documentType:"Learning Material",materialInfo:validateMaterialInfo(info()),url:"https://example.test/lesson",examBranding:{primaryColor:"#8833BB",motto:"Arise and Shine",contact:"Accra"}};
 const txt=documentPlainText(source);
 for(const value of ["Eleeveon Example School","Main Campus","Fractions","Tags: Ɛwe, revision","Original file: Ɔkyeame","Ɛ Ŋ ɣ; français é","https://example.test/lesson"])assert.ok(txt.includes(value),value);
 assert.ok(!txt.includes("Candidate name"));assert.ok(!txt.includes(source.materialInfo.attachment.sha256));
 const b=new Uint8Array(buildDocumentDocx(source)),view=new DataView(b.buffer);let at=0,doc="";
 while(view.getUint32(at,true)===0x04034b50){const len=view.getUint32(at+18,true),n=view.getUint16(at+26,true),x=view.getUint16(at+28,true),start=at+30+n+x;const name=new TextDecoder().decode(b.subarray(at+30,at+30+n));const content=b.slice(start,start+len);assert.equal(crc32(content),view.getUint32(at+14,true));if(name==="word/document.xml")doc=new TextDecoder().decode(content);at=start+len;}
 for(const value of ["Eleeveon Example School","8833BB","Fractions","Original file: Ɔkyeame","Ɛ Ŋ ɣ; français é","https://example.test/lesson"])assert.ok(doc.includes(value),value);
 assert.ok(!doc.includes("Candidate name"));assert.ok(!doc.includes(source.materialInfo.attachment.sha256));
 if(process.env.ELEEVEON_MATERIAL_DOCX)writeFileSync(process.env.ELEEVEON_MATERIAL_DOCX,Buffer.from(b));
});
test("file routes reuse JWT and entitlement/class scope; private bucket, verified immutable upload and short signed download",()=>{
 const ctrl=read("backend/src/sync/sync.controller.ts"),service=read("backend/src/sync/sync.service.ts"),storage=read("backend/src/sync/documents/material-storage.ts");
 assert.match(ctrl,/@UseGuards\(JwtAuthGuard, RolesGuard\)/);assert.match(ctrl,/@Post\("documents\/file\/upload"\)/);assert.match(ctrl,/fileSize:MATERIAL_MAX_BYTES/);assert.match(ctrl,/@Post\("documents\/file\/download"\)/);
 const access=service.slice(service.indexOf("private async documentFileAccess"),service.indexOf("async documentsWrite"));
 for(const x of ["verifiedDocumentScope","accountId:identity.accountId","deviceId:\"school-documents-v1\"","isDeleted:false","sameTenant(record,identity)","documentRelations(tx,identity,record)","attachment.id!==dto.attachmentId","documentFileAccess(actor,dto,true)","documentFileAccess(actor,dto,false)"])assert.ok(access.includes(x),x);
 assert.match(storage,/createBucket\(BUCKET,\{public:false/);assert.match(storage,/result.data.public!==false/);assert.match(storage,/createHash\("sha256"\)/);assert.match(storage,/upsert:false/);assert.match(storage,/contentType:"application\/octet-stream"/);assert.match(storage,/createSignedUrl\(path,90,\{download:a.name\}\)/);assert.doesNotMatch(storage,/getPublicUrl/);
 assert.match(service,/materialFormatVersion:MATERIAL_FORMAT_VERSION/);
 const write=service.slice(service.indexOf("async documentsWrite"),service.indexOf("async push(actor"));
 assert.ok(write.indexOf("TransactionIsolationLevel.Serializable")<write.indexOf("removeMaterialBytes(result.record,result.removed)"));
});
test("local offline save/drafts/outbox cache original bytes separately; metadata refresh doesn't download files",()=>{
 const store=read("frontend/app/lib/documents/documentStore.ts");
 assert.match(store,/this.version\(3\).stores\(\{entries:.*files:"key,scope"/);assert.match(store,/scopeKey\(scope\),a.id,a.sha256/);
 assert.match(store,/cachedFile\(scope,a\)/);assert.match(store,/hashFile\(bytes\)!==a.sha256/);assert.match(store,/registerSessionAbortController\(controller\)/);
 assert.match(store,/if\(!navigator.onLine\)throw Error\("Connect once to download/);
 assert.match(store,/materialFormatVerified=capability.materialFormatVersion===MATERIAL_FORMAT_VERSION/);
 const save=store.slice(store.indexOf("export async function saveLocalDocument"),store.indexOf("const locks="));
 assert.match(save,/fileUploads:\[\.\.\.\(old\?\.fileUploads\?\?\[\]\),/);assert.doesNotMatch(save,/syncHttp/);
 const refresh=store.slice(store.indexOf("export async function refreshDocuments"),store.indexOf("export async function drainDocuments"));assert.doesNotMatch(refresh,/file\/download|ensureMaterialFile|fetch\(/);
 const drain=store.slice(store.indexOf("export async function drainDocuments"),store.indexOf("export async function useSchoolVersion"));
 assert.ok(drain.indexOf('"/sync/documents/write"')<drain.indexOf('"/sync/documents/file/upload"'));assert.ok(drain.indexOf('"/sync/documents/file/upload"')<drain.indexOf("acknowledgeDocument(latest,cmd,record)"));
 assert.match(drain,/!liveEntry.record.isDeleted&&sameMaterialFile\(cmd.fields.materialInfo/);
});
test("shared Materials UI uses class navigation, existing filter, rich editor, original downloads and copies",()=>{
 const ui=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),editor=read("frontend/app/components/role-portals/documents/MaterialDetailsEditor.tsx");
 for(const x of ["MaterialDetailsEditor","materialSearchText","Resource type","downloadOriginal","prepareMaterialCopy","sameMaterialFile","RichDocumentEditor","Export notes","Open link","Reuse","Delete","Archive"])assert.ok(ui.includes(x),x);
 assert.match(editor,/type="file" accept=\{MATERIAL_ACCEPT\}/);assert.match(editor,/8 MB/);assert.match(editor,/Remove file/);assert.match(editor,/Resource link/);
 assert.match(ui,/previewMaterialMedia/);assert.match(ui,/<video src=\{mediaPreview.url\} controls playsInline/);assert.match(ui,/URL.revokeObjectURL/);
 assert.match(ui,/safeResourceUrl\(e.record.url\)/);assert.match(ui,/rel="noopener noreferrer"/);
 assert.match(read("frontend/app/components/marketing/PremiumSchoolsShowcase.tsx"),/worksheets, PDFs, Word files, presentations, audio, video and resource links/);
});
