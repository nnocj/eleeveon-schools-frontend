import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {emptyLessonPlan,emptyLessonSection,lessonHasWork,lessonSectionHasContent,lessonScheduledMinutes,lessonMetadata,lessonExportParts,lessonPlanPlainText,validateLessonPlan,organizeLesson,reuseLessonPlan,MAX_LESSON_SECTIONS} from "../frontend/app/lib/documents/lesson-plan.ts";
import {richFromPlain,jpegDimensions} from "../frontend/app/lib/documents/rich-document.ts";
import {fieldsFor,emptyFields,parseCommand,prepareDocument,documentFields,canAccessGroup,validPeriod} from "../frontend/app/lib/documents/document-model.ts";
import {buildDocumentDocx,documentPlainText,crc32} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const photo=readFileSync(new URL("./fixtures/rich-diagram.jpeg",import.meta.url));
const logo={data:"data:image/jpeg;base64,"+photo.toString("base64"),...jpegDimensions(photo)};
const rich=(text,extras=[])=>({version:1,blocks:[...richFromPlain(text).blocks,...extras]});
const richLesson=()=>rich("Ɣa, Twi ɛ, français é.",[{id:"table",type:"table",header:true,rows:[["Teacher activity","Learner activity"],["Demonstrate","Practise"]]},{id:"equation",type:"equation",mode:"fraction",expression:"",numerator:"1",denominator:"2"},{id:"diagram",type:"image",...logo,caption:"Example diagram"}]);
const sample=()=>validateLessonPlan({version:1,week:4,date:"2026-12-18",durationMinutes:60,sections:[
 {...emptyLessonSection("curriculum","Curriculum references"),content:richFromPlain("Strand: Fractions\nIndicator: Compare fractions")},
 {...emptyLessonSection("goals","Learning objectives"),content:richFromPlain("Compare common fractions.")},
 {...emptyLessonSection("starter","Starter / introduction"),minutes:10,content:richFromPlain("Review prior knowledge.")},
 {...emptyLessonSection("main","Main lesson / activities"),minutes:35,content:richLesson()},
 {...emptyLessonSection("assessment","Assessment"),minutes:15,content:richFromPlain("Explain your answer.")},
 emptyLessonSection("reflection","Teacher reflection")
]});
const tenant={accountId:"a",schoolId:"school",branchId:"branch"},
 scope={...tenant,role:"teacher",membershipId:"member",teacherId:"teacher"};
const group={classId:"c1",subjectId:"math",kind:"lesson_note"},newGroup={...group,classId:"c2"};
const relations={classes:[{...tenant,id:"c1"},{...tenant,id:"c2"}],subjects:[{...tenant,id:"math"}],classSubjects:[{...tenant,classId:"c1",subjectId:"math",teacherId:"teacher",academicPeriodId:"term2"},{...tenant,classId:"c2",subjectId:"math",teacherId:"replacement",academicPeriodId:"term2"}],academicPeriods:[{...tenant,id:"term1"},{...tenant,id:"term2"}],schoolBranchSettings:[{...tenant,currentAcademicPeriodId:"term2",updatedAt:1}]};
const source=(plan=sample())=>({title:"Teaching fractions",body:"",school:"Example School",branch:"Main Campus",className:"Basic 6",subjectName:"Mathematics",period:"2026/2027 · Term 1",documentType:"Lesson Note",lessonPlan:plan,examBranding:{primaryColor:"#9222B6",motto:"Arise and Shine",contact:"Accra · school@example.test",logo}});
function unpack(buffer){
 const b=new Uint8Array(buffer),d=new DataView(buffer),out={};let at=0;
 while(d.getUint32(at,true)===0x04034b50){
  const len=d.getUint32(at+18,true),nameLen=d.getUint16(at+26,true),extra=d.getUint16(at+28,true),start=at+30+nameLen+extra;
  const name=new TextDecoder().decode(b.subarray(at+30,at+30+nameLen)),data=b.slice(start,start+len);
  assert.equal(crc32(data),d.getUint32(at+14,true));out[name]=data;at=start+len;
 }return out;
}
const xml=(files,name="word/document.xml")=>new TextDecoder().decode(files[name]);
test("lesson payload is identical in both repos; the default editable plan is blank and does not require invented content",()=>{
 assert.equal(read("frontend/app/lib/documents/lesson-plan.ts"),read("backend/src/sync/documents/lesson-plan.ts"));
 const empty=emptyLessonPlan(randomUUID);assert.deepEqual(validateLessonPlan(empty),empty);assert.equal(empty.sections.length,8);
 assert.equal(new Set(empty.sections.map(s=>s.id)).size,8);assert.ok(empty.sections.some(s=>s.title==="Learning objectives"));
 assert.ok(!lessonHasWork(empty));assert.equal(lessonPlanPlainText(empty),"");
});
test("structured plan preserves language, timing, headings, and omits unused sections from exports",()=>{
 const p=sample();assert.equal(lessonScheduledMinutes(p),60);assert.ok(lessonHasWork(p));
 assert.deepEqual(lessonMetadata(p),["Week 4","Date: 2026-12-18","Duration: 60 min"]);
 const text=lessonPlanPlainText(p);for(const v of ["Curriculum references","Learning objectives","Main lesson / activities · 35 min","Ɣa, Twi ɛ, français é.","Teacher activity","(1) / (2)","[Image: Example diagram]"])assert.ok(text.includes(v),v);
 assert.ok(!text.includes("Teacher reflection"));assert.equal(lessonExportParts(p).length,6);
 assert.ok(lessonSectionHasContent(p.sections[3]));assert.ok(!lessonSectionHasContent(p.sections[5]));
});
test("invalid weeks, dates, duration, labels, duplicate IDs and excessive sections reject; incomplete drafts are valid",()=>{
 const p=sample();
 for(const change of [{version:2},{week:0},{week:54},{week:1.25},{date:"2026-02-30"},{date:"javascript:"},{durationMinutes:-1},{durationMinutes:0},{sections:[]},{sections:Array.from({length:MAX_LESSON_SECTIONS+1},(_,i)=>emptyLessonSection("s"+i,"Section"))},{sections:[p.sections[0],p.sections[0]]},{sections:[{...p.sections[0],minutes:-1}]},{sections:[{...p.sections[0],id:"../x"}]},{sections:[{...p.sections[0],title:"a".repeat(161)}]}])assert.throws(()=>validateLessonPlan({...p,...change}));
 const draft=emptyLessonPlan(randomUUID);draft.durationMinutes=10;draft.sections[0].minutes=20;assert.equal(validateLessonPlan(draft).durationMinutes,10);
});
test("enforces total image and storage limits across all individual rich sections",()=>{
 const p=sample(),base=emptyLessonSection("new","Extra");
 assert.throws(()=>validateLessonPlan({...p,sections:Array.from({length:4},(_,i)=>({...base,id:"s"+i,content:rich("Diagram",[{id:"img",type:"image",...logo,caption:""}])}))}),/three/);
 assert.throws(()=>validateLessonPlan({...p,sections:Array.from({length:4},(_,i)=>({...base,id:"s"+i,content:richFromPlain("x".repeat(10000))}))}),/too large/i);
});
test("copies and reorganizes notes without losing any rich content or mutating the original",()=>{
 const original=sample(),clone=reuseLessonPlan(original);
 assert.equal(clone.date,"");assert.equal(clone.week,original.week);assert.equal(clone.durationMinutes,original.durationMinutes);
 assert.deepEqual(clone.sections,original.sections);
 clone.sections[3].content.blocks[0].runs[0].text="Revised";assert.match(lessonPlanPlainText(original),/Ɣa/);
 const previous=richLesson(),organized=organizeLesson(previous,randomUUID);
 assert.deepEqual(organized.sections.find(s=>s.title==="Main lesson / activities").content,previous);
 assert.ok(lessonPlanPlainText(organized).includes("Ɣa"));
});
test("server model canonicalizes plan fields, preserves legacy conversion and guards against outdated writers",()=>{
 const base={...emptyFields("lesson_note","term1"),title:"Fractions",body:"supplied fallback",lessonPlan:sample()};
 const normalized=fieldsFor("lesson_note",base);
 assert.equal(normalized.body,lessonPlanPlainText(base.lessonPlan));
 assert.throws(()=>fieldsFor("material",base),/structured lesson/);
 assert.throws(()=>fieldsFor("lesson_note",{...base,richContent:richFromPlain("x")}),/structured lesson/);
 const id=randomUUID(),cmd=(fields,version,op="save",g=group,docId=id)=>parseCommand({id:docId,mutationId:randomUUID(),group:g,operation:op,expectedVersion:version,fields});
 const old={...emptyFields("lesson_note","term1"),title:"Fractions",richContent:richLesson()};
 const first=prepareDocument(scope,"actor",cmd(old,0),undefined,1);
 const lessonPlan=organizeLesson(first.richContent,randomUUID);
 const second=prepareDocument(scope,"actor",cmd({...base,lessonPlan},1),first,2);
 assert.deepEqual(second.lessonPlan,lessonPlan);assert.ok(!second.richContent);
 assert.equal(second.createdByUserId,"actor");assert.equal(second.createdAt,1);
 assert.throws(()=>prepareDocument(scope,"actor",cmd(old,2),second,3),/structured lesson/);
 const archived=prepareDocument(scope,"actor",cmd({...documentFields(second),archived:true},2),second,3);
 assert.deepEqual(archived.lessonPlan,lessonPlan);assert.ok(archived.archived);
 const deleted=prepareDocument(scope,"actor",cmd(documentFields(archived),3,"delete"),archived,4);
 assert.ok(deleted.isDeleted);assert.deepEqual(deleted.lessonPlan,lessonPlan);
});
test("lesson reuse respects the existing current assignment and branch period rules; new records have separate IDs",()=>{
 assert.equal(canAccessGroup(scope,group,relations),true);assert.equal(canAccessGroup(scope,newGroup,relations),false);
 const admin={...scope,role:"branch_admin",teacherId:""};assert.equal(canAccessGroup(admin,newGroup,relations),true);
 assert.equal(canAccessGroup({...scope,teacherId:"replacement"},newGroup,relations),true);
 assert.equal(canAccessGroup({...scope,branchId:"other"},group,relations),false);
 assert.equal(validPeriod(scope,"term1",relations),true);assert.equal(validPeriod(scope,"foreignTerm",relations),false);
 const make=(fields,g,id)=>parseCommand({id,mutationId:randomUUID(),group:g,operation:"save",expectedVersion:0,fields});
 const first=prepareDocument(scope,"teacher-user",make({...emptyFields("lesson_note","term1"),title:"Lesson",lessonPlan:sample()},group,randomUUID()),undefined,1);
 const copy=prepareDocument(admin,"admin-user",make({...documentFields(first),academicPeriodId:"term2",lessonPlan:reuseLessonPlan(first.lessonPlan)},newGroup,randomUUID()),undefined,2);
 assert.notEqual(copy.id,first.id);assert.equal(first.classId,"c1");assert.equal(copy.classId,"c2");assert.equal(copy.lessonPlan.date,"");assert.equal(first.lessonPlan.date,"2026-12-18");assert.equal(copy.academicPeriodId,"term2");
});
test("Word and text lesson output retains branded header, editable rich content, plan metadata and no candidate data",()=>{
 const bytes=buildDocumentDocx(source()),files=unpack(bytes),doc=xml(files),txt=documentPlainText(source());
 for(const v of ["Example School","Main Campus","9222B6","Basic 6","Mathematics","2026/2027","Term 1","Week 4","Learning objectives","Starter / introduction","35 min","Ɣa, Twi ɛ, français é.","Teacher activity","Learner activity","m:f","rIdImage1","rIdImage2","rIdFooter"])assert.ok(doc.includes(v),v);
 assert.ok(!doc.includes("Candidate name"));assert.ok(!doc.includes("Teacher reflection"));assert.ok(!txt.includes("Candidate name"));assert.match(txt,/Week 4/);
 assert.deepEqual(Buffer.from(files["word/media/image1.jpeg"]),photo);assert.deepEqual(Buffer.from(files["word/media/image2.jpeg"]),photo);assert.match(xml(files,"word/footer1.xml"),/PAGE/);
 if(process.env.ELEEVEON_LESSON_DOCX)writeFileSync(process.env.ELEEVEON_LESSON_DOCX,Buffer.from(bytes));
});
test("freeform lesson still exports with school branding and distinct image relationships",()=>{
 const files=unpack(buildDocumentDocx({...source(undefined),lessonPlan:undefined,richContent:richLesson()}));
 const doc=xml(files);for(const v of ["Example School","Ɣa, Twi ɛ, français é.","rIdImage1","rIdImage2"])assert.ok(doc.includes(v),v);
 assert.ok(!doc.includes("Candidate name"));assert.ok(files["word/media/image1.jpeg"]);assert.ok(files["word/media/image2.jpeg"]);
 if(process.env.ELEEVEON_FREEFORM_DOCX)writeFileSync(process.env.ELEEVEON_FREEFORM_DOCX,Buffer.from(buildDocumentDocx({...source(),lessonPlan:undefined,richContent:richLesson()})));
});
test("workspace reuses shared WAK and rich editing, scoped duplication, week filter, draft and sync capability",()=>{
 const w=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),e=read("frontend/app/components/role-portals/documents/LessonPlanEditor.tsx"),store=read("frontend/app/lib/documents/documentStore.ts"),service=read("backend/src/sync/sync.service.ts");
 assert.match(w,/emptyLessonPlan\(/);assert.match(w,/reuseLessonPlan\(record.lessonPlan\)/);assert.match(w,/useStructuredLesson/);assert.match(w,/useFreeformLesson/);assert.match(w,/exportCurrent\("preview"\)/);assert.match(w,/Week<select value=\{week\}/);
 assert.match(e,/<RichDocumentEditor/);assert.match(e,/wakEnabled=\{wakEnabled\}/);assert.match(e,/Delete section/);
 assert.match(store,/if\(fields.lessonPlan\)validateLessonPlan\(fields.lessonPlan\)/);assert.match(store,/lessonFormatVerified=capability.lessonFormatVersion===LESSON_FORMAT_VERSION/);assert.match(read("frontend/app/lib/documents/document-integration.ts"),/fieldsFor\(command.group.kind,documentFields\(record\)\)/);assert.match(read("frontend/app/lib/documents/document-model.ts"),/validateLessonPlan\(v.lessonPlan\)/);assert.match(service,/lessonFormatVersion:LESSON_FORMAT_VERSION/);
 const m=JSON.parse(read("manifest-phase8k3.json"));assert.equal(m.includes.at(-1),"8K.3");assert.equal(m.lessonPaths.length,248);assert.equal(m.lessonBackendPaths.length,4);
 for(const [folder,entries] of [["frontend",m.files],["backend",m.backendFiles]])for(const f of entries)assert.equal(f.targetHash,createHash("sha256").update(f.binary?readFileSync(new URL("../"+folder+"/"+f.path,import.meta.url)):read(folder+"/"+f.path).replace(/\r\n?/g,"\n").replace(/^\uFEFF/,"")).digest("hex"),f.path);
});
