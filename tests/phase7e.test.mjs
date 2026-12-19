import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {QUESTION_TYPES,emptyQuestion,emptyQuestionSet,appendQuestion,changeQuestionType,copyQuestion,moveInList,questionCount,sectionMarks,questionSetMarks,questionReadiness,paperReadiness,questionSetPlainText,questionExportParts,validateQuestionSet} from "../frontend/app/lib/documents/question-set.ts";
import {richFromPlain,richPlainText,jpegDimensions} from "../frontend/app/lib/documents/rich-document.ts";
import {fieldsFor,emptyFields,parseCommand,prepareDocument,documentFields,canAccessGroup,groupKey} from "../frontend/app/lib/documents/document-model.ts";
import {buildDocumentDocx,documentPlainText,crc32} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const photo=readFileSync(new URL("./fixtures/rich-diagram.jpeg",import.meta.url));
const diagram=(id)=>({id,type:"image",data:"data:image/jpeg;base64,"+photo.toString("base64"),...jpegDimensions(photo),caption:"Diagram"});
const prompt=(text,extra=[])=>({version:1,blocks:[...richFromPlain(text).blocks,...extra]});
const q=(id,type,text,extra={})=>({...emptyQuestion(id,type),prompt:prompt(text),...extra});
const confidential="SECRET_TEACHER_RUBRIC_Ω";
const paper=()=>({version:1,instructions:"Answer every question.",durationMinutes:45,sections:[
 {id:"s1",title:"Objective",instructions:"Choose the best option.",questions:[q("q1","multiple_choice","Choose a Ga letter.",{options:["ɛ","h","a"],correctIndex:0,answer:confidential,topic:"TOPIC_ONLY",marks:1.25}),q("q2","true_false","2 + 2 = 4",{correctIndex:0,marks:.5})]},
 {id:"s2",title:"Written",instructions:"Show your working.",questions:[q("q3","theory","Explain photosynthesis.",{answer:"MODEL_ANSWER_SECRET",marks:8,prompt:prompt("Explain photosynthesis.",[diagram("img"),{id:"equation",type:"equation",mode:"fraction",expression:"",numerator:"x",denominator:"2"}])}),q("q4","practical","Describe the diagram.",{marks:2.25,prompt:prompt("Describe the diagram.",[diagram("img")])})]}
]});
const tenant={accountId:"a",schoolId:"s",branchId:"b"};
const scope={...tenant,role:"teacher",membershipId:"m",teacherId:"t"};
const group={classId:"c",subjectId:"math",kind:"test"},bank={...group,kind:"question_bank"};
const relations={classes:[{...tenant,id:"c"}],subjects:[{...tenant,id:"math"}],classSubjects:[{...tenant,classId:"c",subjectId:"math",teacherId:"t"}],academicPeriods:[{...tenant,id:"term"}]};
const fields={...emptyFields("test","term"),title:"Term paper"};
const command=(changes={})=>parseCommand({id:randomUUID(),mutationId:randomUUID(),expectedVersion:0,group,operation:"save",fields,...changes});
test("shared question model matches server and accepts all supported types, Unicode and quarter marks",()=>{
 assert.equal(read("frontend/app/lib/documents/question-set.ts"),read("backend/src/sync/documents/question-set.ts"));
 const original=paper(),normalized=validateQuestionSet(original);assert.deepEqual(original,normalized);
 assert.deepEqual(QUESTION_TYPES,["multiple_choice","true_false","short_answer","fill_blank","theory","practical","matching"]);
 assert.equal(questionCount(normalized),4);assert.equal(sectionMarks(normalized.sections[0]),1.75);assert.equal(questionSetMarks(normalized),12);
 assert.equal(paperReadiness(normalized),null);
 for(const type of QUESTION_TYPES)assert.equal(validateQuestionSet(appendQuestion(emptyQuestionSet("s"),"s",q("x",type,"Write ɛ.") )).sections[0].questions[0].type,type);
});
test("question bank remains independently scoped to class/subject and existing memberships",()=>{
 assert.notEqual(groupKey(group),groupKey(bank));
 assert.equal(canAccessGroup(scope,bank,relations),true);
 assert.equal(canAccessGroup({...scope,teacherId:"other"},bank,relations),false);
 assert.equal(canAccessGroup({...scope,branchId:"other"},bank,relations),false);
 assert.equal(canAccessGroup({...scope,role:"branch_admin",teacherId:""},bank,relations),true);
 assert.throws(()=>fieldsFor("question_bank",{...emptyFields("question_bank"),title:"Bank"}),/collection/);
 assert.throws(()=>fieldsFor("lesson_note",{...emptyFields("lesson_note"),title:"Bank",questionSet:paper()}),/structured/);
 const record=prepareDocument(scope,"user",command({group:bank,fields:{...emptyFields("question_bank"),title:"Bank",questionSet:paper()}}),undefined,1);
 assert.equal(record.kind,"question_bank");assert.equal(record.academicPeriodId,"");assert.equal(record.questionSet.version,1);
});
test("copying, editing, moving and changing a question never mutates the original collection",()=>{
 const original=validateQuestionSet(paper()),source=original.sections[0].questions[0],copied=copyQuestion(source,"copied");
 const draft=appendQuestion(emptyQuestionSet("target"),"target",copied);draft.sections[0].questions[0].options[0]="changed";
 assert.equal(source.options[0],"ɛ");assert.equal(source.id,"q1");assert.equal(draft.sections[0].questions[0].id,"copied");
 const type=changeQuestionType(source,"theory");assert.equal(type.marks,source.marks);assert.deepEqual(type.prompt,source.prompt);assert.equal(type.answer,source.answer);assert.deepEqual(type.options,[]);assert.equal(type.correctIndex,null);
 assert.deepEqual(moveInList([1,2,3],0,1),[2,1,3]);assert.deepEqual(moveInList([1,2,3],0,-1),[1,2,3]);
});
test("incomplete papers can be saved but student export refuses empty prompts and incomplete choices",()=>{
 const empty=emptyQuestionSet("s");assert.match(paperReadiness(empty),/Add at least/);
 const draft=appendQuestion(empty,"s",emptyQuestion("q"));
 assert.match(paperReadiness(draft),/Enter the question/);
 assert.equal(fieldsFor("test",{...fields,questionSet:draft}).questionSet.sections[0].questions.length,1);
 assert.throws(()=>questionExportParts(draft),/Question 1/);
 assert.match(questionReadiness(q("q","multiple_choice","Test",{options:["Yes",""]})),/Complete/);
 assert.match(questionReadiness(q("q","multiple_choice","Test",{options:["É","E\u0301"]})),/different/);
 assert.equal(questionReadiness(q("q","multiple_choice","Test",{options:["Yes","No"],correctIndex:null})),null);
 const blankFraction=q("q","theory","",{prompt:{version:1,blocks:[{id:"m",type:"equation",mode:"fraction",expression:"",numerator:"",denominator:""}]}});
 assert.ok(questionReadiness(blankFraction));
});
test("malformed options, unsupported types, scope unrelated fields, invalid marks, oversized images and IDs are rejected",()=>{
 const base=q("q","multiple_choice","Question",{options:["A","B"]});
 for(const bad of [{...base,marks:-1},{...base,marks:.1},{...base,marks:Infinity},{...base,type:"script"},{...base,correctIndex:2},{...base,options:["a"]},{...base,options:Array(7).fill("")},{...base,type:"theory",options:["a","b"]},{...base,id:"../bad"}])assert.throws(()=>appendQuestion(emptyQuestionSet("s"),"s",bad));
 assert.throws(()=>validateQuestionSet({...paper(),durationMinutes:0}),/duration/);
 assert.throws(()=>validateQuestionSet({...paper(),sections:[{id:"same",title:"",instructions:"",questions:[{...base,id:"same"}]}]}),/Duplicate/);
 const many={...emptyQuestionSet("s"),sections:[{id:"s",title:"",instructions:"",questions:Array.from({length:101},(_,i)=>q("q"+i,"theory","Q"))}]};
 assert.throws(()=>validateQuestionSet(many),/100/);
 const img={...emptyQuestionSet("s"),sections:[{id:"s",title:"",instructions:"",questions:Array.from({length:4},(_,i)=>q("q"+i,"theory","Q",{prompt:prompt("Q",[diagram("im")])}))}]};
 assert.throws(()=>validateQuestionSet(img),/three/);
 const huge={...emptyQuestionSet("s"),sections:[{id:"s",title:"",instructions:"",questions:Array.from({length:20},(_,i)=>q("q"+i,"theory","Q",{answer:"a".repeat(4000)}))}]};
 assert.throws(()=>validateQuestionSet(huge),/large/);
});
test("structured save, archive, duplicate and tombstone preserve private answers while rejecting obsolete clients",()=>{
 const record=prepareDocument(scope,"user",command({fields:{...fields,body:"secret should not persist",questionSet:paper()}}),undefined,1);
 assert.equal(record.body,questionSetPlainText(paper()));assert.ok(!record.body.includes(confidential));
 assert.equal(record.questionSet.sections[0].questions[0].answer,confidential);
 const archived=prepareDocument(scope,"user",command({id:record.id,expectedVersion:1,fields:{...documentFields(record),archived:true}}),record,2);
 assert.deepEqual(archived.questionSet,record.questionSet);assert.equal(archived.archived,true);
 const copy=prepareDocument(scope,"user",command({fields:{...documentFields(record),title:"New copy"}}),undefined,2);
 assert.notEqual(copy.id,record.id);assert.deepEqual(copy.questionSet,record.questionSet);
 assert.throws(()=>prepareDocument(scope,"user",command({id:record.id,expectedVersion:1,fields:{...fields,body:record.body}}),record,2),/structured test/);
 assert.throws(()=>fieldsFor("test",{...fields,questionSet:paper(),richContent:richFromPlain("legacy")}),/structured/);
 const deleted=prepareDocument(scope,"user",command({id:record.id,expectedVersion:1,operation:"delete",fields}),record,2);assert.equal(deleted.isDeleted,true);assert.deepEqual(deleted.questionSet,record.questionSet);
});
test("old rich and plain papers remain compatible; explicit structured conversion is possible",()=>{
 const old=prepareDocument(scope,"user",command({fields:{...fields,richContent:richFromPlain("Original ɛ")}}),undefined,1);
 const set=appendQuestion(emptyQuestionSet("section"),"section",{...emptyQuestion("q","theory"),prompt:old.richContent});
 const next=prepareDocument(scope,"user",command({id:old.id,expectedVersion:1,fields:{...fields,questionSet:set}}),old,2);
 assert.equal(richPlainText(next.questionSet.sections[0].questions[0].prompt),"Original ɛ");
 assert.equal(next.richContent,undefined);assert.match(next.body,/Original ɛ/);
});
const source=(audience="student")=>({title:"Mock Examination",school:"Example School",branch:"Main",className:"Basic 6",subjectName:"Science",period:"Term 1",documentType:"Mock examination",body:"",questionSet:paper(),questionAudience:audience});
function unpack(buffer){
 const b=new Uint8Array(buffer),d=new DataView(buffer),out={};let at=0;
 while(d.getUint32(at,true)===0x04034b50){
  const len=d.getUint32(at+18,true),nameLen=d.getUint16(at+26,true),extra=d.getUint16(at+28,true),start=at+30+nameLen+extra;
  const name=new TextDecoder().decode(b.subarray(at+30,at+30+nameLen)),data=b.slice(start,start+len);
  assert.equal(crc32(data),d.getUint32(at+14,true));out[name]=data;at=start+len;
 }return out;
}
test("student Word and TXT export include numbered questions, duration, marks, math and all image parts without answers",()=>{
 const text=documentPlainText(source()),bytes=buildDocumentDocx(source()),files=unpack(bytes),xml=new TextDecoder().decode(files["word/document.xml"]);
 for(const token of ["Duration: 45 minutes","Total marks: 12","Question 1","1.25 marks","Question 4","Choose a Ga letter.","A. ɛ","Show your working.","Describe the diagram.","m:f","rIdImage1","rIdImage2"])assert.ok(xml.includes(token),token);
 for(const token of [confidential,"MODEL_ANSWER_SECRET","TOPIC_ONLY","Teacher copy"])for(const value of [xml,text])assert.ok(!value.includes(token),token);
 assert.deepEqual(Buffer.from(files["word/media/image1.jpeg"]),photo);
 assert.deepEqual(Buffer.from(files["word/media/image2.jpeg"]),photo);
 assert.match(new TextDecoder().decode(files["word/_rels/document.xml.rels"]),/rIdImage1[\s\S]*rIdImage2/);
 if(process.env.ELEEVEON_SAMPLE_DOCX)writeFileSync(process.env.ELEEVEON_SAMPLE_DOCX,Buffer.from(bytes));
});
test("explicit key is teacher-only, gives correct option and marking notes with no embedded question images",()=>{
 const text=documentPlainText(source("key")),files=unpack(buildDocumentDocx(source("key"))),xml=new TextDecoder().decode(files["word/document.xml"]);
 for(const token of ["Teacher copy","A. ɛ","A. True",confidential,"MODEL_ANSWER_SECRET","Answer notes not set."])for(const result of [xml,text])assert.ok(result.includes(token),token);
 assert.ok(!files["word/media/image1.jpeg"]);assert.ok(!xml.includes("Choose a Ga letter."));
});
test("100-question export works without expanding the 7D rich document block limits",()=>{
 const set={...emptyQuestionSet("s"),sections:[{id:"s",title:"",instructions:"",questions:Array.from({length:100},(_,i)=>q("q"+i,"theory","Question "+(i+1)))}]};
 const xml=new TextDecoder().decode(unpack(buildDocumentDocx({...source(),questionSet:set}))["word/document.xml"]);
 assert.match(xml,/Question 100/);assert.equal(questionSetMarks(set),100);
});
test("structured editor reuses WAK and rich editor; scope-gated copies, explicit key and backend capability guard",()=>{
 const ui=read("frontend/app/components/role-portals/documents/QuestionPaperEditor.tsx"),docs=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),store=read("frontend/app/lib/documents/documentStore.ts"),service=read("backend/src/sync/sync.service.ts");
 const panel=read("frontend/app/components/role-portals/documents/QuestionBankPanel.tsx"),model=read("frontend/app/lib/documents/question-bank-tools.ts");
 assert.match(panel,/canReuseFrom\(\{scope,group,relations\},source\)/);assert.match(model,/sameTenant\(r,ctx.scope\)/);assert.match(model,/sameGroup\(r,source\)/);assert.match(panel,/resolveQuestionCopyBatch\(scope,group,source,selected,currentDocumentId\)/);assert.match(model,/copyQuestion\(q,makeId\(\)\)/);
 assert.match(ui,/<RichDocumentEditor/);assert.match(ui,/<WakDocumentEditor/);assert.match(ui,/wakEnabled,onWakToggle:setWakEnabled/);
 assert.match(docs,/Question Bank/);assert.match(docs,/exportCurrent\("word",edit,"key"\)/);assert.match(docs,/questionAudience:audience/);assert.match(docs,/useStructuredTest/);
 assert.match(store,/questionFormatVerified=capability.questionFormatVersion===QUESTION_FORMAT_VERSION/);
 assert.match(store,/cmd.fields.questionSet&&!questionFormatVerified\)return/);
 assert.match(read("frontend/app/lib/documents/document-integration.ts"),/fieldsFor\(command.group.kind,documentFields\(record\)\)/);assert.match(read("frontend/app/lib/documents/document-model.ts"),/validateQuestionSet\(v.questionSet\)/);
 assert.match(service,/questionFormatVersion:QUESTION_FORMAT_VERSION/);
});
