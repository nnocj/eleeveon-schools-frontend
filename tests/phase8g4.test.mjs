import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {groupKey,scopeKey,emptyFields} from "../frontend/app/lib/documents/document-model.ts";
import {richFromPlain,richPlainText} from "../frontend/app/lib/documents/rich-document.ts";
import {emptyQuestion,emptyQuestionSet,validateQuestionSet,questionCount,questionSetMarks,questionExportParts,choicesFor} from "../frontend/app/lib/documents/question-set.ts";
import {bankQuestions,bankQuestionKey,resolveBankSelection,matchesBankQuestion,previewQuestionCopies,appendReviewedBankQuestions,reorderSection,reorderSelectedQuestions,moveSelectedQuestions,canShuffleChoices,generatePaperVersions,paperVersionTitle} from "../frontend/app/lib/documents/question-bank-tools.ts";
import {buildDocumentDocx,documentPlainText,documentFileName} from "../frontend/app/lib/documents/documentExport.ts";
import {DEFAULT_EXAM_LAYOUT} from "../frontend/app/lib/documents/exam-layout.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const tenant={accountId:"a",schoolId:"s",branchId:"b"},scope={...tenant,membershipId:"m",role:"teacher",teacherId:"t"};
const group=(kind="question_bank",classId="c",subjectId="ga")=>({kind,classId,subjectId});
const relations={classes:["c","d","retired"].map(id=>({...tenant,id,active:id!=="retired"})),subjects:[{...tenant,id:"ga",active:true}],classSubjects:["c","d","retired"].map(classId=>({...tenant,classId,subjectId:"ga",teacherId:classId==="d"?"other":"t",active:true})),academicPeriods:[]};
const ctx=(overrides={})=>({scope,group:group("test"),relations,...overrides});
const mc=(id,overrides={})=>({...emptyQuestion(id,"multiple_choice"),prompt:richFromPlain("Choose Ghanaian letter "+id),marks:2,options:["ɛ","ɔ","ŋ","ɖ"],correctIndex:1,...overrides});
const theory=(id,overrides={})=>({...emptyQuestion(id,"theory"),prompt:richFromPlain("Explain "+id),marks:2,answer:"SECRET "+id,...overrides});
const section=(id,questions,overrides={})=>({id,title:id,instructions:"",questions,...overrides});
const set=(...sections)=>validateQuestionSet({...emptyQuestionSet("empty"),sections});
const base=()=>set(section("a",[mc("a1"),mc("a2"),theory("a3")]),section("b",[mc("b1"),theory("b2")]));
const record=(overrides={})=>({...tenant,...group(),...emptyFields("question_bank"),id:"rec",title:"Ghanaian language collection",academicPeriodId:"old-period",createdAt:1,updatedAt:2,version:3,isDeleted:false,questionSet:set(section("source",[mc("q1"),theory("q2")])),...overrides});
const entry=(r,overrides={})=>({scope:scopeKey(scope),group:groupKey(r),record:r,...overrides});
const getRows=(r=record(),c=ctx())=>bankQuestions(c,group(r.kind,r.classId,r.subjectId),[entry(r,{scope:scopeKey(c.scope)})]);
const ids=()=>{let n=0;return ()=>"fresh-"+(++n);};
const append=(s,rows,dest="a",approval=previewQuestionCopies(s,dest,rows).token)=>appendReviewedBankQuestions(s,dest,rows,approval,ids());
const flat=s=>s.sections.flatMap(s=>s.questions), order=s=>s.sections.map(s=>s.questions.map(q=>q.id));
test("bank supports earlier academic periods, local filtered search and stable source numbering",()=>{
 const rows=getRows();assert.equal(rows.length,2);assert.equal(rows[0].periodId,"old-period");assert.deepEqual(rows.map(r=>r.number),[1,2]);
 assert.ok(matchesBankQuestion(rows[0],"GHANAIAN","old-period","multiple_choice"));assert.ok(!matchesBankQuestion(rows[0],"","different",""));assert.ok(!matchesBankQuestion(rows[0],"","", "theory"));
});
test("bank rejects other tenant or membership, deleted, archived, conflicted and current record",()=>{
 const source=group(),r=record();assert.equal(bankQuestions(ctx(),source,[entry({...r,branchId:"other"}),entry(r,{scope:"other"}),entry({...r,isDeleted:true}),entry({...r,archived:true}),entry(r,{issue:"conflict"})]).length,0);
 assert.equal(bankQuestions(ctx({currentDocumentId:r.id}),source,[entry(r)]).length,0);
});
test("teacher authorization and active branch class constraints apply to all sources and destinations",()=>{
 const r=record({classId:"d"});assert.equal(getRows(r).length,0);
 assert.equal(getRows(r,ctx({scope:{...scope,role:"branch_admin"}})).length,2);
 assert.equal(getRows(record({classId:"retired"})).length,0);assert.equal(getRows(record(),ctx({group:group("lesson_note")})).length,0);
 assert.equal(getRows(record(),ctx({group:group("test","d")})).length,0);
});
test("batch resolve checks source snapshots and returns exact order without partial resolution",()=>{
 const r=record(),rows=getRows(r),rev=[rows[1],rows[0]];
 assert.deepEqual(resolveBankSelection(ctx(),group(),[entry(r)],rev),rev);
 assert.throws(()=>resolveBankSelection(ctx(),group(),[entry({...r,updatedAt:3})],rev),/changed/);
 const changed={...r,questionSet:set(section("source",[mc("q1",{marks:5}),theory("q2")]))};
 assert.throws(()=>resolveBankSelection(ctx(),group(),[entry(changed)],rows),/changed/);
 assert.throws(()=>resolveBankSelection(ctx(),group(),[entry(r)],[rows[0],rows[0]]),/valid set/);
 assert.throws(()=>resolveBankSelection(ctx({relations:{...relations,classSubjects:[]}}),group(),[entry(r)],rows),/unavailable/);
});
test("batch source resolution rejects missing one of several records",()=>{
 const a=record(),b=record({id:"second"}),rows=[...getRows(a),...getRows(b)];
 assert.equal(resolveBankSelection(ctx(),group(),[entry(a),entry(b)],rows).length,4);
 assert.throws(()=>resolveBankSelection(ctx(),group(),[entry(a)],rows),/changed/);
});
test("batch append preserves existing content and full marking details with fresh IDs",()=>{
 const source=record({questionSet:set(section("source",[mc("q1",{answer:"PRIVATE NOTE",rubric:[{id:"r1",description:"PRIVATE CRITERION",marks:2}]}),theory("q2")]))}),rows=getRows(source),s=base(),before=JSON.stringify(s),original=JSON.stringify(source);
 const result=append(s,rows),target=result.set.sections[0],copied=target.questions.slice(3);
 assert.equal(result.count,2);assert.deepEqual(target.questions.slice(0,3),s.sections[0].questions);
 assert.equal(copied[0].correctIndex,1);assert.equal(copied[0].answer,"PRIVATE NOTE");assert.equal(copied[0].rubric[0].description,"PRIVATE CRITERION");assert.notEqual(copied[0].rubric[0].id,"r1");assert.notEqual(copied[0].id,"q1");assert.notEqual(copied[0].prompt.blocks[0].id,rows[0].question.prompt.blocks[0].id);
 assert.equal(JSON.stringify(s),before);assert.equal(JSON.stringify(source),original);
 assert.equal(questionSetMarks(result.set),questionSetMarks(s)+4);
});
test("copy preview detects repeated wording including earlier selected rows; requires exact approval",()=>{
 const s=base(),r=record({questionSet:set(section("src",[mc("q1",{prompt:s.sections[0].questions[0].prompt}),mc("q2",{prompt:s.sections[0].questions[0].prompt})]))}),rows=getRows(r),review=previewQuestionCopies(s,"a",rows);
 assert.deepEqual(review.duplicates,rows.map(bankQuestionKey));assert.equal(review.preview.questions,7);
 assert.throws(()=>append(s,rows,"a",""),/confirm/);
 assert.throws(()=>append(s,rows,"b",review.token),/confirm/);
 assert.throws(()=>append({...s,instructions:"changed"},rows,"a",review.token),/confirm/);
 assert.throws(()=>append(s,[rows[1],rows[0]],"a",review.token),/confirm/);
 assert.equal(append(s,rows,"a",review.token).count,2);
});
test("copy refuses capacity overflow, invalid optional section, duplicate selected IDs",()=>{
 const rows=getRows(),full=set(section("a",Array.from({length:100},(_,i)=>mc("q"+i))));
 assert.match(previewQuestionCopies(full,"a",rows).error,/100 questions/);
 const optional=set(section("a",[mc("a1"),mc("a2")],{answerCount:1}));
 const diff=getRows(record({questionSet:set(section("src",[mc("different",{marks:3})]))}));
 assert.match(previewQuestionCopies(optional,"a",diff).error,/equal marks/);
 assert.throws(()=>append(optional,[rows[0],rows[0]]),/unique/);
 assert.match(previewQuestionCopies(optional,"missing",rows).error,/destination/);
});
test("bank copies rich Unicode prompt and student exports exclude confidential keys and notes",()=>{
 const prompt=richFromPlain("Nii Tɛiko Tsuru · français");prompt.blocks[0].runs[0].marks=["bold"];
 const rows=getRows(record({questionSet:set(section("src",[mc("q1",{prompt,answer:"PRIVATE ANSWER",rubric:[{id:"r1",description:"PRIVATE RUBRIC",marks:2}]})]))}));
 const next=append(emptyQuestionSet("a"),rows).set;
 const source={title:"Paper",school:"School",branch:"Main",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Test",body:"",questionSet:next};
 assert.equal(richPlainText(flat(next)[0].prompt),"Nii Tɛiko Tsuru · français");assert.deepEqual(flat(next)[0].prompt.blocks[0].runs[0].marks,["bold"]);
 for(const v of [documentPlainText(source),new TextDecoder().decode(new Uint8Array(buildDocumentDocx(source)))]){assert.match(v,/Nii Tɛiko Tsuru/);assert.doesNotMatch(v,/PRIVATE ANSWER|PRIVATE RUBRIC/);}
 assert.match(documentPlainText({...source,questionAudience:"key"}),/PRIVATE ANSWER/);
});
test("section reorder preserves section metadata, question identities and totals",()=>{
 const s=base(),next=reorderSection(s,"b",-1);
 assert.deepEqual(next.sections,[s.sections[1],s.sections[0]]);assert.equal(questionSetMarks(next),questionSetMarks(s));assert.equal(reorderSection(s,"a",-1),s);
});
test("bulk up/down moves selected adjacent blocks while preserving relative order",()=>{
 const s=set(section("a",["1","2","3","4","5","6"].map(id=>mc("q"+id))));
 const selected=new Set(["q2","q3","q5"]);const up=reorderSelectedQuestions(s,selected,-1),down=reorderSelectedQuestions(s,selected,1);
 assert.deepEqual(order(up),[["q2","q3","q1","q5","q4","q6"]]);assert.deepEqual(order(down),[["q1","q4","q2","q3","q6","q5"]]);assert.deepEqual(order(s),[["q1","q2","q3","q4","q5","q6"]]);
});
test("bulk cross-section move retains target rows and appends in original paper order",()=>{
 const s=base(),next=moveSelectedQuestions(s,new Set(["a2","a1","b2"]),"b");
 assert.deepEqual(order(next),[["a3"],["b1","b2","a1","a2"]]);assert.equal(questionCount(next),questionCount(s));assert.equal(questionSetMarks(next),questionSetMarks(s));
 for(const q of flat(next))assert.deepEqual(q,flat(s).find(p=>p.id===q.id));
});
test("cross-section move rejects invalid optional-section count and unequal marks without mutation",()=>{
 const s=set(section("a",[mc("a1"),mc("a2")],{answerCount:2}),section("b",[mc("b1")],{answerCount:1}));
 assert.throws(()=>moveSelectedQuestions(s,new Set(["a1"]),"b"),/answer rule/);
 const other=set(section("a",[mc("a1",{marks:3})]),section("b",[mc("b1"),mc("b2")],{answerCount:1}));
 assert.throws(()=>moveSelectedQuestions(other,new Set(["a1"]),"b"),/equal marks/);assert.deepEqual(order(other),[["a1"],["b1","b2"]]);
});
const options={count:4,shuffleQuestions:true,shuffleChoices:true};
test("version generation retains original A and is deterministic with given seed",()=>{
 const s=base(),before=JSON.stringify(s),batch=generatePaperVersions(s,options,12345);
 assert.equal(batch.versions.length,4);assert.deepEqual(batch.versions[0].set,s);assert.equal(batch.code,"00003039");assert.deepEqual(batch,generatePaperVersions(s,options,12345));assert.equal(JSON.stringify(s),before);
 assert.equal(new Set(batch.versions.map(v=>JSON.stringify(order(v.set).concat(flat(v.set).map(q=>q.options))))).size,4);
});
test("each generated variant has same questions per section, optional rules, total marks and correct answer text",()=>{
 const s=validateQuestionSet({...base(),layout:{...DEFAULT_EXAM_LAYOUT,paperCode:"GA-01"},sections:[{...base().sections[0],answerCount:2},base().sections[1]]});
 const batch=generatePaperVersions(s,options,9);
 for(const {set:v} of batch.versions){
  assert.equal(questionSetMarks(v),questionSetMarks(s));assert.equal(questionCount(v),questionCount(s));assert.deepEqual(v.layout,s.layout);
  v.sections.forEach((sec,i)=>{assert.equal(sec.id,s.sections[i].id);assert.equal(sec.answerCount,s.sections[i].answerCount);assert.deepEqual(sec.questions.map(q=>q.id).sort(),s.sections[i].questions.map(q=>q.id).sort());});
  for(const q of flat(v)){const old=flat(s).find(p=>p.id===q.id);assert.equal(q.marks,old.marks);assert.equal(q.answer,old.answer);assert.deepEqual(q.prompt,old.prompt);assert.equal(q.correctIndex===null?null:choicesFor(q)[q.correctIndex],old.correctIndex===null?null:choicesFor(old)[old.correctIndex]);}
 }
});
test("choice shuffle can run independently with no change in question order",()=>{
 const s=base(),batch=generatePaperVersions(s,{count:4,shuffleQuestions:false,shuffleChoices:true},10);
 assert.equal(batch.versions.length,4);for(const v of batch.versions)assert.deepEqual(order(v.set),order(s));
 assert.ok(batch.versions.slice(1).some(v=>flat(v.set).some(q=>q.type==="multiple_choice"&&q.correctIndex!==flat(s).find(a=>a.id===q.id).correctIndex)));
});
test("position-dependent, French, written-note, rubric and True/False choices are excluded from shuffling",()=>{
 const protectedQuestions=[mc("position",{options:["ɛ","ɔ","ŋ","All of the above"]}),mc("french",{options:["a","b","c","Toutes les réponses ci-dessus"]}),mc("note",{answer:"Option B is correct"}),mc("rubric",{rubric:[{id:"r",description:"B",marks:2}]}),{...emptyQuestion("tf","true_false"),prompt:richFromPlain("True?"),correctIndex:1}];
 for(const q of protectedQuestions)assert.equal(canShuffleChoices(q),false);
 const s=set(section("a",[...protectedQuestions,mc("allowed")]));
 const batch=generatePaperVersions(s,options,99);assert.equal(batch.skippedChoices,4);
 for(const v of batch.versions)for(const q of protectedQuestions){const result=flat(v.set).find(p=>p.id===q.id);assert.deepEqual(result,q);}
});
test("version creation refuses incomplete answer keys and invalid settings",()=>{
 const s=set(section("a",[mc("missing",{correctIndex:null})]));
 assert.throws(()=>generatePaperVersions(s,options,1),/correct choice/);
 assert.throws(()=>generatePaperVersions(base(),{...options,count:5},1),/2 to 4/);
 assert.throws(()=>generatePaperVersions(base(),{count:2,shuffleQuestions:false,shuffleChoices:false},1),/shuffle option/);
 assert.throws(()=>generatePaperVersions(set(section("a",[mc("blank",{options:["a",""]})])),options,1),/Complete every answer/);
 assert.throws(()=>generatePaperVersions(set(section("a",[mc("bad",{rubric:[{id:"r",description:"criterion",marks:1}]})])),options,1),/criteria/);
});
test("generator does not invent duplicate forms when no distinct order exists",()=>{
 const s=set(section("a",[theory("only")])),b=generatePaperVersions(s,{count:4,shuffleQuestions:true,shuffleChoices:false},1);
 assert.equal(b.versions.length,1);assert.equal(b.requested,4);
});
test("version exports use same set and label for student and teacher, no marking notes leak",()=>{
 const s=set(section("a",[mc("one"),mc("two"),theory("essay",{answer:"PRIVATE_ANSWER_ESSAY"})])),batch=generatePaperVersions(s,options,55),version=batch.versions[1],title=paperVersionTitle("Very long paper title ".repeat(12),version.label,batch.code);
 const source={title,school:"School",branch:"Main",className:"Basic 6",subjectName:"Ga",period:"Term",documentType:"Test",body:"",questionSet:version.set};
 const paper=documentPlainText(source),key=documentPlainText({...source,title:title+" — Marking scheme",questionAudience:"key"});
 for(const v of [paper,key])assert.match(v,new RegExp("Version B · "+batch.code));
 assert.doesNotMatch(paper,/PRIVATE_ANSWER_ESSAY/);assert.match(key,/PRIVATE_ANSWER_ESSAY/);
 const docx=new TextDecoder().decode(new Uint8Array(buildDocumentDocx(source)));assert.doesNotMatch(docx,/PRIVATE_ANSWER_ESSAY/);
 for(const q of flat(version.set))if(q.correctIndex!==null)assert.match(key,new RegExp(String.fromCharCode(65+q.correctIndex)+"\\. "+choicesFor(q)[q.correctIndex]));
 assert.notEqual(documentFileName(title,"docx"),documentFileName(title+" — Marking scheme","docx"));
});
test("UI gates applies by reviewed source snapshots and version export by live revision",()=>{
 const editor=read("frontend/app/components/role-portals/documents/QuestionPaperEditor.tsx"),panel=read("frontend/app/components/role-portals/documents/QuestionBankPanel.tsx"),store=read("frontend/app/lib/documents/documentStore.ts"),versions=read("frontend/app/components/role-portals/documents/PaperVersionsPanel.tsx"),workspace=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
 assert.match(panel,/liveQuery\(\(\)=>listQuestionCopySources/);assert.match(panel,/resolveQuestionCopyBatch\(scope,group,source,selected,currentDocumentId\)/);assert.match(panel,/approval!==review.token/);
 assert.match(store,/resolveQuestionCopyBatch[\s\S]*?bulkGet\(keys\)[\s\S]*?latestRelations=await readRelations\(scope\)[\s\S]*?resolveBankSelection/);
 assert.match(editor,/appendReviewedBankQuestions\(setRef.current,target,rows,approval,id\)/);assert.match(versions,/batch.revision===sourceRevision&&batch.settings===settings/);assert.match(workspace,/editFingerprint\(current\)!==revision/);
 assert.match(workspace,/beginEdit\(\{group:next.group,fields:next.fields\},"copy:version:"\+crypto.randomUUID\(\)\)/);
});
