import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {DEFAULT_EXAM_LAYOUT,EXAM_TEMPLATES,validateExamLayout,validateMarkingCriteria,examAccent,examDimensions} from "../frontend/app/lib/documents/exam-layout.ts";
import {examBrandingFromRows,validatedExamLogo} from "../frontend/app/lib/documents/exam-branding.ts";
import {emptyQuestion,emptyQuestionSet,validateQuestionSet,copyQuestion,questionSetMarks,questionExportGroups,questionSetPlainText,optionalSectionIssue,markingSchemeReadiness,paperReadiness} from "../frontend/app/lib/documents/question-set.ts";
import {richFromPlain,jpegDimensions,richPlainText} from "../frontend/app/lib/documents/rich-document.ts";
import {buildDocumentDocx,documentPlainText,crc32} from "../frontend/app/lib/documents/documentExport.ts";
import {emptyFields,parseCommand,prepareDocument,documentFields} from "../frontend/app/lib/documents/document-model.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const photo=readFileSync(new URL("./fixtures/rich-diagram.jpeg",import.meta.url));
const logo={data:"data:image/jpeg;base64,"+photo.toString("base64"),...jpegDimensions(photo)};
const q=(id,prompt,marks,extra={})=>({...emptyQuestion(id,"theory"),prompt:richFromPlain(prompt),marks,...extra});
const secret="TEACHER_ONLY_RUBRIC_Ɛ";
const paper=()=>validateQuestionSet({version:1,instructions:"Read all instructions.",durationMinutes:60,layout:{...DEFAULT_EXAM_LAYOUT,template:"letterhead_premium",date:"2026-12-23",paperCode:"SCI-01",showContact:true,showCandidateClass:true,sectionPageBreaks:true,answerLines:3},sections:[
 {id:"s1",title:"Section A",instructions:"Answer the question.",questions:[q("q1","Explain a process.",4,{rubric:[{id:"c1",description:secret,marks:1.25},{id:"c2",description:"Clear explanation",marks:2.75}]})]},
 {id:"s2",title:"Section B",instructions:"Choose one.",answerCount:1,questions:[q("q2","Describe the diagram.",5,{prompt:{version:1,blocks:[...richFromPlain("Describe the diagram.").blocks,{id:"img",type:"image",...logo,caption:"Diagram"}]},answer:"PRIVATE ANSWER"}),q("q3","Explain another process.",5)]}
]});
const tenant={accountId:"a",schoolId:"s",branchId:"b"},scope={...tenant,role:"branch_admin",membershipId:"m",teacherId:""};
const group={classId:"c",subjectId:"science",kind:"test"};
const source=(audience="student",layout={})=>({title:"Mock Science",body:"",school:"Example School",branch:"Main Campus",className:"Basic 6",subjectName:"Science",period:"Term 1",documentType:"Mock",questionSet:validateQuestionSet({...paper(),layout:{...paper().layout,...layout}}),questionAudience:audience,examBranding:{primaryColor:"#9222B6",motto:"Arise and Shine",contact:"Accra · school@example.test",logo}});
function unpack(buffer){
 const b=new Uint8Array(buffer),d=new DataView(buffer),out={};let at=0;
 while(d.getUint32(at,true)===0x04034b50){
  const len=d.getUint32(at+18,true),nameLen=d.getUint16(at+26,true),extra=d.getUint16(at+28,true),start=at+30+nameLen+extra;
  const name=new TextDecoder().decode(b.subarray(at+30,at+30+nameLen)),data=b.slice(start,start+len);
  assert.equal(crc32(data),d.getUint32(at+14,true));out[name]=data;at=start+len;
 }return out;
}
const xml=(files,name="word/document.xml")=>new TextDecoder().decode(files[name]);
test("shared format identical and all templates validated; invalid dates and unsafe colours rejected",()=>{
 assert.equal(read("frontend/app/lib/documents/exam-layout.ts"),read("backend/src/sync/documents/exam-layout.ts"));
 for(const template of EXAM_TEMPLATES)assert.equal(validateExamLayout({...DEFAULT_EXAM_LAYOUT,template}).template,template);
 for(const change of [{fontSize:15},{answerLines:13},{date:"2026-02-31"},{showLogo:"yes"},{template:"unknown"},{paperSize:"A3"}])assert.throws(()=>validateExamLayout({...DEFAULT_EXAM_LAYOUT,...change}));
 assert.equal(examAccent(DEFAULT_EXAM_LAYOUT,"red; background:url(x)"),"#25364C");
 assert.equal(examAccent({...DEFAULT_EXAM_LAYOUT,template:"compact_print"},"#9222B6"),"#202020");
 assert.equal(examDimensions({...DEFAULT_EXAM_LAYOUT,paperSize:"Letter"}).width,12240);
 assert.throws(()=>validateMarkingCriteria([{id:"x",description:"X",marks:.1}]));
});
test("optional section totals count only required equal-mark answers; invalid drafts fail export",()=>{
 const p=paper();assert.equal(questionSetMarks(p),9);assert.equal(paperReadiness(p),null);
 const student=questionExportGroups(p);assert.equal(student.filter(g=>g.pageBreakBefore).length,1);assert.equal(student.filter(g=>g.answerLines===3).length,3);
 assert.match(questionSetPlainText(p),/Answer 1 of the 2 questions/);assert.match(questionSetPlainText(p),/Total marks: 9/);
 p.sections[1].questions[0].marks=6;assert.match(optionalSectionIssue(p.sections[1]),/equal marks/);
 assert.throws(()=>questionExportGroups(p),/equal marks/);
});
test("private rubric, notes and answer projection never reach student text; key enforces rubric allocation",()=>{
 const p=paper(),student=questionSetPlainText(p),key=questionExportGroups(p,"key").flatMap(g=>g.parts).map(richPlainText).join("\n");
 for(const value of [secret,"PRIVATE ANSWER","Marking criterion"])assert.ok(!student.includes(value));
 for(const value of [secret,"PRIVATE ANSWER","Marking criterion","Allocated: 4 / 4 marks"])assert.ok(key.includes(value));
 const copied=copyQuestion(p.sections[0].questions[0],"copied");copied.rubric[0].description="New";assert.equal(p.sections[0].questions[0].rubric[0].description,secret);
 p.sections[0].questions[0].rubric[0].marks=2;assert.match(markingSchemeReadiness(p),/match/);assert.doesNotThrow(()=>questionExportGroups(p));assert.throws(()=>questionExportGroups(p,"key"),/match/);
});
test("existing rows retain layout and rubric through sync; old writers cannot remove them",()=>{
 const fields={...emptyFields("test","term"),title:"Mock",questionSet:paper()},id=randomUUID();
 const cmd=(fields,version)=>parseCommand({id,mutationId:randomUUID(),group,operation:"save",expectedVersion:version,fields});
 const saved=prepareDocument(scope,"u",cmd(fields,0),undefined,1);
 assert.deepEqual(saved.questionSet,fields.questionSet);
 const revised=prepareDocument(scope,"u",cmd({...documentFields(saved),title:"Updated"},1),saved,2);assert.deepEqual(revised.questionSet,saved.questionSet);
 const legacy=structuredClone(fields.questionSet);delete legacy.layout;for(const s of legacy.sections){delete s.answerCount;for(const q of s.questions)delete q.rubric;}
 assert.throws(()=>prepareDocument(scope,"u",cmd({...fields,questionSet:legacy},1),saved,2),/Update the app/);
});
test("branding inherits only matching scope and valid settings; actual logo dimensions checked",()=>{
 const school={accountId:"a",id:"s",name:"School",motto:"Arise",logo:"https://example.test/school.jpg"};
 const branch={...tenant,id:"b",name:"Branch",phone:"123",logoMediaId:"branch-logo"};
 const brand=examBrandingFromRows(scope,school,branch,[{...tenant,id:"settings",updatedAt:1,primaryColor:"#836"},{...tenant,id:"foreign",branchId:"other",updatedAt:2,primaryColor:"#F00"}]);
 assert.equal(brand.school,"School");assert.equal(brand.branch,"Branch");assert.equal(brand.branding.primaryColor,"#883366");assert.equal(brand.branding.motto,"Arise");
 assert.equal(brand.owners[1].mediaId,"branch-logo");assert.equal(examBrandingFromRows(scope,{...school,accountId:"foreign"},branch,[]).school,"");
 assert.deepEqual(validatedExamLogo(logo),logo);assert.equal(validatedExamLogo({...logo,width:9999}),undefined);
});
test("Word files have independent logo and question images, page breaks, fields, native candidate tables and answer lines",()=>{
 const paperBytes=buildDocumentDocx(source()),files=unpack(paperBytes),student=xml(files),rels=xml(files,"word/_rels/document.xml.rels");
 for(const v of ["Example School","Main Campus","Arise and Shine","9222B6","SCI-01","23 Dec 2026","Candidate name","Candidate / admission number","Class / stream","w:type=\"page\"","w:pBdr","rIdImage1","rIdImage2","rIdFooter","Total marks: 9"])assert.ok(student.includes(v),v);
 for(const v of [secret,"PRIVATE ANSWER","Marking criterion"])assert.ok(!student.includes(v));
 assert.deepEqual(Buffer.from(files["word/media/image1.jpeg"]),photo);assert.deepEqual(Buffer.from(files["word/media/image2.jpeg"]),photo);
 assert.match(rels,/rIdImage1[\s\S]*rIdImage2[\s\S]*rIdFooter/);
 assert.match(xml(files,"word/footer1.xml"),/PAGE[\s\S]*NUMPAGES/);
 const compact=xml(unpack(buildDocumentDocx(source("student",{paperSize:"Letter",template:"compact_print",pageNumbers:false,showLogo:false}))));
 assert.match(compact,/w:w="12240" w:h="15840"/);assert.ok(!compact.includes("9222B6"));
 if(process.env.ELEEVEON_EXAM_DOCX)writeFileSync(process.env.ELEEVEON_EXAM_DOCX,Buffer.from(paperBytes));
});
test("marking scheme is a separate Word document with native rubric table, not candidate fields or question diagrams",()=>{
 const keyBytes=buildDocumentDocx(source("key")),files=unpack(keyBytes),key=xml(files),txt=documentPlainText(source("key"));
 for(const v of [secret,"PRIVATE ANSWER","Marking criterion","CONFIDENTIAL","Allocated: 4 / 4 marks"])assert.ok(key.includes(v),v);
 assert.match(key,/<w:tbl>/);for(const v of ["Candidate name","Describe the diagram."])assert.ok(!key.includes(v));assert.ok(!files["word/media/image2.jpeg"]);
 assert.ok(txt.includes(secret));assert.ok(!txt.includes("Candidate name"));
 if(process.env.ELEEVEON_KEY_DOCX)writeFileSync(process.env.ELEEVEON_KEY_DOCX,Buffer.from(keyBytes));
});
test("new editor follows current scope, uses WAK, and includes backward-compatible capability check",()=>{
 const editor=read("frontend/app/components/role-portals/documents/QuestionPaperEditor.tsx"),workspace=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),store=read("frontend/app/lib/documents/documentStore.ts"),service=read("backend/src/sync/sync.service.ts");
 assert.match(editor,/ExamLayoutEditor/);assert.match(editor,/Questions to answer/);assert.match(editor,/Marking criterion/);assert.match(editor,/<WakDocumentEditor/);
 assert.match(workspace,/examBrandingFromRows/);assert.match(workspace,/exportCurrent\("preview"\)/);
 assert.match(store,/examFormatVerified=capability.examFormatVersion===EXAM_FORMAT_VERSION/);assert.match(service,/examFormatVersion:EXAM_FORMAT_VERSION/);
 const m=JSON.parse(read("manifest-phase8k3.json"));assert.equal(m.examPaths.length,252);assert.equal(m.examBackendPaths.length,5);assert.ok(m.includes.includes("7F"));
 for(const [folder,entries] of [["frontend",m.files],["backend",m.backendFiles]])for(const f of entries)assert.equal(f.targetHash,createHash("sha256").update(f.binary?readFileSync(new URL("../"+folder+"/"+f.path,import.meta.url)):read(folder+"/"+f.path).replace(/\r\n?/g,"\n").replace(/^\uFEFF/,"")).digest("hex"),f.path);
});
