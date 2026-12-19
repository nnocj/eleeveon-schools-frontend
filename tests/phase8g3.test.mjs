import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {analyseImportReview,appendApprovedImport,pendingMatchedRows,bulkEditImport,restoreImportRow} from "../frontend/app/lib/documents/question-import-review.ts";
import {recognizeQuestionPaste,appendReviewedPaste} from "../frontend/app/lib/documents/question-paste.ts";
import {emptyQuestionSet,appendQuestion,emptyQuestion,questionSetMarks} from "../frontend/app/lib/documents/question-set.ts";
import {richFromPlain} from "../frontend/app/lib/documents/rich-document.ts";
import {documentPlainText,buildDocumentDocx} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ids=()=>{let n=0;return ()=>"new-"+(++n);};
const row=(id,overrides={})=>({id,line:1,sourceNumber:null,prompt:"What is a computer?",type:"short_answer",marks:2,options:[],sourceLabels:[],correctIndex:null,answer:"A programmable machine.",topic:"Computing",warnings:[],...overrides});
const result=(...questions)=>({sections:[{id:"incoming-s",title:"",instructions:"",questions}],unassigned:[]});
const selected=r=>new Set(r.sections.flatMap(s=>s.questions.map(q=>q.id)));
const base=()=>emptyQuestionSet("s");
const add=(s,q,overrides={})=>appendQuestion(s,"s",{...emptyQuestion("existing-"+q.id,q.type),prompt:richFromPlain(q.prompt),marks:q.marks,options:q.options,correctIndex:q.correctIndex,answer:q.answer,topic:q.topic??"",...overrides});
const inspect=(s,r,sel=selected(r),mode="current_section",destination="s")=>analyseImportReview(s,r.sections,sel,mode,destination);
const approval=a=>({matches:new Map([...a.rows].flatMap(([id,v])=>v.approvalToken?[[id,v.approvalToken]]:[])),confirmation:a.confirmationToken});
const apply=(s,r,sel=selected(r),mode="current_section",approved=approval(inspect(s,r,sel,mode)),makeId=ids())=>appendApprovedImport(s,r.sections,sel,mode,"s",approved,makeId);
test("identical destination matches detected without changing case, diacritics or the original",()=>{
 const existing=row("base",{prompt:"Explain Ɛ and ɔ in Ga.",answer:"A private answer."}),s=add(base(),existing);
 const r=result(row("a",{...existing,id:"a",prompt:"Explain E\u0302 and ɔ in Ga."}),row("b",{...existing,id:"b"}));
 // Circumflex E is not Ghanaian Ɛ: do not treat as identical.
 const a=inspect(s,r);assert.notEqual(a.rows.get("a").matches.find(m=>m.other.origin==="existing")?.kind,"identical");
 const b=a.rows.get("b").matches.find(m=>m.other.origin==="existing");assert.equal(b.kind,"identical");assert.ok(b.required);
 assert.equal(s.sections[0].questions.length,1);assert.equal(r.sections[0].questions.length,2);
 const accented=row("accent",{prompt:"Définir un mot.",answer:"French"}),nfc=add(base(),accented),decomp=result(row("d",{...accented,id:"d",prompt:"De\u0301finir un mot."}));
 assert.equal(inspect(nfc,decomp).rows.get("d").matches[0].kind,"identical");
});
test("same prompt with changed marks, options, key, private notes or criteria is a conflict, not an identical exclusion",()=>{
 const source=row("base",{type:"multiple_choice",options:["Ga","Twi"],sourceLabels:["A","B"],correctIndex:0});
 let s=add(base(),source,{rubric:[{id:"rubric",description:"PRIVATE_CRITERION",marks:2}]});
 const r=result(row("changed",{...source,id:"changed",marks:3,options:["Ewe","Twi"],correctIndex:1,answer:"Alternate notes"}));
 const match=inspect(s,r).rows.get("changed").matches[0];
 assert.equal(match.kind,"conflict");for(const x of ["Marks differ","Answer choices differ","Correct answer differs","Teacher-only answer notes differ","Marking criteria differ"])assert.ok(match.differences.includes(x),x);
 assert.equal(inspect(s,r).identicalExclusions.size,0);
});
test("reordered choices compare by answer text identity, while changing the keyed choice creates a conflict",()=>{
 const q=row("base",{type:"multiple_choice",options:["Ga","Twi","Ewe"],sourceLabels:["A","B","C"],correctIndex:1}),s=add(base(),q);
 const r=result(row("reordered",{...q,id:"reordered",options:["Twi","Ewe","Ga"],correctIndex:0}));
 let a=inspect(s,r);assert.equal(a.rows.get("reordered").matches[0].kind,"identical");assert.match(a.rows.get("reordered").matches[0].differences[0],/order differs/);
 r.sections[0].questions[0].correctIndex=1;a=inspect(s,r);assert.equal(a.rows.get("reordered").matches[0].kind,"conflict");assert.ok(a.rows.get("reordered").matches[0].differences.includes("Correct answer differs"));
});
test("similar wording, case and arithmetic signs are never treated as identical or automatically excluded",()=>{
 const a=row("base",{prompt:"Describe the process by which plants produce food in the presence of sunlight."}),s=add(base(),a);
 const r=result(row("similar",{...a,id:"similar",prompt:"Describe the process by which plants produce food in the absence of sunlight."}));
 const review=inspect(s,r);assert.equal(review.rows.get("similar").matches[0].kind,"similar");assert.equal(review.identicalExclusions.size,0);
 const math=row("math",{prompt:"Calculate the value of the expression 15 + 7 and explain your answer."}),g=add(base(),math),other=result(row("minus",{...math,id:"minus",prompt:"Calculate the value of the expression 15 - 7 and explain your answer."}));
 assert.equal(inspect(g,other).rows.get("minus").matches[0].kind,"similar");
 const upper=result(row("upper",{...a,id:"upper",prompt:a.prompt.toUpperCase()}));assert.equal(inspect(s,upper).rows.get("upper").matches[0].kind,"similar");
});
test("same wording with meaningful rich formatting is a conflict; nontext content is never called identical",()=>{
 const q=row("base"),s=add(base(),q),doc=richFromPlain(q.prompt);
 doc.blocks[0].runs[0].marks=["bold"];
 const formatted=result(row("formatted",{...q,id:"formatted",promptRich:doc}));
 assert.equal(inspect(s,formatted).rows.get("formatted").matches[0].kind,"conflict");
 const sameStyle=add(base(),q,{prompt:doc});assert.equal(inspect(sameStyle,formatted).rows.get("formatted").matches[0].kind,"identical");
 const tableDoc={version:1,blocks:[{id:"t",type:"table",header:false,rows:[["What is a computer?"]]}]};
 const rich=add(base(),q,{prompt:tableDoc});
 assert.equal(inspect(rich,result(row("a"))).rows.get("a").matches[0].kind,"similar");
});
test("incoming duplicates require a decision only for later selected rows; deselecting reference recomputes",()=>{
 const r=result(row("a"),row("b"),row("c")),s=base(),a=inspect(s,r);
 assert.deepEqual(pendingMatchedRows(a,new Map()),["b","c"]);assert.deepEqual([...a.identicalExclusions],["b","c"]);
 assert.equal(a.rows.get("a").matches.length,2);assert.equal(inspect(s,r,new Set(["b"])).matchedCount,0);
 const b=inspect(s,r,new Set(["b","c"]));assert.deepEqual(pendingMatchedRows(b,new Map()),["c"]);
 assert.equal(b.rows.get("b").matches.find(m=>m.other.id==="a").otherSelected,false);
});
test("bulk exclusion candidates only include rows with valid and solely identical applicable matches",()=>{
 const source=row("base"),s=add(base(),source);
 const r=result(row("same"),row("conflict",{marks:3}),row("invalid",{marks:null}),row("similar",{prompt:"What is a Computer?"}));
 const a=inspect(s,r);assert.deepEqual([...a.identicalExclusions],["same"]);assert.equal(a.invalidCount,1);
 assert.equal(a.missingMarks,1);assert.equal(a.rows.get("invalid").issue,"Enter valid marks for every selected question.");
 const retry=inspect(s,r,new Set(["same"]));assert.deepEqual([...retry.identicalExclusions],["same"]);assert.equal(r.sections[0].questions.length,4);
});
test("explicit approvals and final confirmation required; successful append preserves the original document and questions",()=>{
 const q=row("base"),s=add(base(),q),r=result(row("duplicate")),a=inspect(s,r),before=JSON.stringify(s);
 assert.throws(()=>apply(s,r,selected(r),"current_section",{matches:new Map(),confirmation:a.confirmationToken}),/remaining matched/);
 assert.throws(()=>apply(s,r,selected(r),"current_section",{matches:approval(a).matches,confirmation:""}),/Confirm the current selection/);
 const added=apply(s,r);
 assert.equal(added.count,1);assert.equal(added.set.sections[0].questions.length,2);assert.equal(JSON.stringify(s),before);assert.deepEqual(added.set.sections[0].questions[0],s.sections[0].questions[0]);assert.notEqual(added.firstQuestionId,s.sections[0].questions[0].id);
});
test("stale keep decisions are invalidated by changed choices, marks, notes, comparison rows or target",()=>{
 const q=row("base"),s=add(base(),q),r=result(row("duplicate")),a=inspect(s,r),approved=approval(a);
 const updated=result(row("duplicate",{marks:3})),b=inspect(s,updated);
 assert.notEqual(b.rows.get("duplicate").approvalToken,a.rows.get("duplicate").approvalToken);
 assert.throws(()=>apply(s,updated,selected(updated),"current_section",{...approved,confirmation:b.confirmationToken}),/remaining matched/);
 const changed={...s,sections:[{...s.sections[0],questions:[{...s.sections[0].questions[0],answer:"Changed answer"}]}]};
 assert.deepEqual(pendingMatchedRows(inspect(changed,r),approved.matches),["duplicate"]);
 assert.deepEqual(pendingMatchedRows(inspect(s,r,selected(r),"new_sections"),approved.matches),["duplicate"]);
 const batch=result(row("first"),row("second")),compare=inspect(base(),batch),tokens=approval(compare);
 const different=result(row("first",{topic:"New topic"}),row("second"));assert.deepEqual(pendingMatchedRows(inspect(base(),different),tokens.matches),["second"]);
});
test("unrelated live destination changes invalidate final confirmation; newly introduced match blocks insertion",()=>{
 const s=base(),r=result(row("a")),a=inspect(s,r),ok=approval(a);
 const updated={...s,instructions:"New instructions"};assert.throws(()=>apply(updated,r,selected(r),"current_section",ok),/changed/);
 const matched=add(s,row("existing"));assert.throws(()=>apply(matched,r,selected(r),"current_section",ok),/remaining matched/);
});
test("aggregate preview validates capacity, section fields, source ids and question-set bytes before insertion",()=>{
 const s=base(),r=result(row("a"),row("b",{marks:null})),a=inspect(s,r);assert.match(a.aggregateError,/validation issues/);assert.equal(a.preview,null);
 const valid=inspect(s,r,new Set(["a"]));assert.deepEqual(valid.preview,{questions:1,sections:1,marks:2});
 assert.match(inspect(s,r,new Set(["unrecognised"])).aggregateError,/selection no longer matches/);
 const repeated=result(row("same"),row("same"));assert.match(inspect(s,repeated).aggregateError,/duplicate identities/);
 const sectionTitle=result(row("a"));sectionTitle.sections[0].title="x".repeat(161);assert.match(inspect(s,sectionTitle,selected(sectionTitle),"new_sections").aggregateError,/Section title/);
 const many={...s,sections:Array.from({length:12},(_,i)=>({id:i===0?"s":"s"+i,title:"Existing "+i,instructions:"",questions:[]}))};assert.match(inspect(many,result(row("a")),new Set(["a"]),"new_sections").aggregateError,/Invalid test sections/);
 const hundred={...s,sections:[{...s.sections[0],questions:Array.from({length:100},(_,i)=>({...emptyQuestion("q"+i,"short_answer"),prompt:richFromPlain("Question "+i)}))}]};assert.match(inspect(hundred,result(row("a"))).aggregateError,/100 questions/);
 const oversized=result(...Array.from({length:3},(_,i)=>row("long"+i,{prompt:String(i)+"x".repeat(12000)})));assert.match(inspect(s,oversized).aggregateError,/text is too long|too large/i);
});
test("optional section remains valid: mismatched marks cannot silently change its awarded total",()=>{
 const q=row("base",{marks:2}),s={...add(base(),q),sections:[{...add(base(),q).sections[0],answerCount:1}]};
 const r=result(row("other",{prompt:"Define a CPU.",marks:3}));const b=inspect(s,r);assert.match(b.aggregateError,/Optional questions must carry equal marks/);assert.equal(b.preview,null);
 const fixed=result(row("other",{prompt:"Define a CPU.",marks:2}));const a=inspect(s,fixed);assert.deepEqual(a.preview,{questions:2,sections:1,marks:2});const added=apply(s,fixed);assert.equal(questionSetMarks(added.set),2);assert.equal(added.set.sections[0].answerCount,1);
 const separate=inspect(s,r,selected(r),"new_sections");assert.equal(separate.preview.marks,5);
});
test("duplicate section titles are reported but appended independently, never merged or replaced",()=>{
 const s={...base(),sections:[{...base().sections[0],title:"Section A"}]},r=result(row("a"));r.sections[0].title="Section A";
 const a=inspect(s,r,selected(r),"new_sections");assert.match(a.notices[0],/not merged or overwritten/);assert.equal(a.preview.sections,2);
 const n=apply(s,r,selected(r),"new_sections").set;assert.deepEqual(n.sections.map(x=>x.title),["Section A","Section A"]);assert.equal(n.sections[0].questions.length,0);
});
test("missing key, zero marks and repeated source number are advisory; no answers guessed",()=>{
 const a=row("a",{type:"true_false",correctIndex:null,marks:0,sourceNumber:"1",answer:""}),b=row("b",{prompt:"Different prompt",sourceNumber:"1",answer:""});
 const r=result(a,b),review=inspect(base(),r);
 assert.equal(review.invalidCount,0);assert.equal(review.missingAnswers,2);assert.ok(review.rows.get("a").advisories.some(x=>x.includes("zero marks")));assert.ok(review.rows.get("b").advisories.some(x=>x.includes("repeats")));
 const added=apply(base(),r);assert.equal(added.set.sections[0].questions[0].correctIndex,null);assert.equal(added.set.sections[0].questions[1].answer,"");
});
test("bulk marks and topic edits only change selected rows; missing-only does not overwrite marks",()=>{
 const a=row("a",{marks:null,topic:"A"}),b=row("b",{marks:3,topic:"B"}),c=row("c",{marks:null,topic:"C"}),r=result(a,b,c),before=JSON.stringify(r),sel=new Set(["a","b"]);
 const n=bulkEditImport(r,sel,{kind:"marks",marks:2,missingOnly:true});assert.equal(n.changed,1);assert.equal(n.skipped,1);assert.deepEqual(n.result.sections[0].questions.map(q=>q.marks),[2,3,null]);
 const m=bulkEditImport(n.result,sel,{kind:"marks",marks:0,missingOnly:false});assert.deepEqual(m.result.sections[0].questions.map(q=>q.marks),[0,0,null]);
 const t=bulkEditImport(m.result,sel,{kind:"topic",topic:"  New topic "});assert.deepEqual(t.result.sections[0].questions.map(q=>q.topic),["New topic","New topic","C"]);assert.equal(JSON.stringify(r),before);
 assert.throws(()=>bulkEditImport(r,sel,{kind:"marks",marks:.1,missingOnly:false}),/quarter-mark/);assert.throws(()=>bulkEditImport(r,sel,{kind:"topic",topic:"x".repeat(121)}),/120/);
});
test("bulk type editing skips choices and preserves private notes and rich prompt; restore recovers exact source row",()=>{
 const multi=row("a",{type:"multiple_choice",options:["A","B"],sourceLabels:["A","B"],correctIndex:1,answer:"PRIVATE"}),rich=richFromPlain("Essay");rich.blocks[0].runs[0].marks=["bold"];
 const open=row("b",{type:"short_answer",prompt:"Essay",promptRich:rich,answer:"Criteria"}),tf=row("c",{type:"true_false",correctIndex:0}),r=result(multi,open,tf);
 const edited=bulkEditImport(r,selected(r),{kind:"open_type",type:"theory"});assert.equal(edited.changed,1);assert.equal(edited.skipped,2);
 assert.deepEqual(edited.result.sections[0].questions[0],multi);assert.equal(edited.result.sections[0].questions[1].type,"theory");assert.deepEqual(edited.result.sections[0].questions[1].promptRich,rich);assert.equal(edited.result.sections[0].questions[1].answer,"Criteria");assert.deepEqual(edited.result.sections[0].questions[2],tf);
 assert.deepEqual(restoreImportRow(edited.result,r,"b"),r);assert.throws(()=>bulkEditImport(r,selected(r),{kind:"open_type",type:"multiple_choice"}),/open-response/);
});
test("import matching decisions and comparison notes are review-only and never included in student exports",()=>{
 const existing=row("base",{answer:"EXISTING_PRIVATE_MARKING"}),s=add(base(),existing),r=result(row("a",{answer:"NEW_PRIVATE_MARKING"}));
 const a=inspect(s,r);assert.equal(a.rows.get("a").matches[0].kind,"conflict");assert.match(a.rows.get("a").approvalToken,/EXISTING_PRIVATE_MARKING/);
 const added=apply(s,r).set,source={title:"Test",body:"",questionSet:added,school:"School",branch:"Main",className:"Basic 6",subjectName:"Computing",period:"Term 1",documentType:"Test"};
 const student=documentPlainText({...source,questionAudience:"student"}),docx=new TextDecoder().decode(new Uint8Array(buildDocumentDocx({...source,questionAudience:"student"})));
 for(const secret of ["EXISTING_PRIVATE_MARKING","NEW_PRIVATE_MARKING","approvalToken","Correct answer differs"]){assert.ok(!student.includes(secret));assert.ok(!docx.includes(secret));}
 assert.match(documentPlainText({...source,questionAudience:"key"}),/NEW_PRIVATE_MARKING/);assert.ok(!JSON.stringify(added).includes("approvalToken"));
});
test("UI recomputes local review against live destination and commits only through approved append",()=>{
 const panel=read("frontend/app/components/role-portals/documents/QuestionPastePanel.tsx"),comparison=read("frontend/app/components/role-portals/documents/QuestionImportComparison.tsx"),editor=read("frontend/app/components/role-portals/documents/QuestionPaperEditor.tsx");
 assert.match(panel,/analyseImportReview\(existing,result.sections,selection,mode,destinationSectionId\)/);assert.match(panel,/!pending.size&&!analysis\?\.aggregateError/);assert.match(panel,/confirmation===analysis.confirmationToken/);assert.match(panel,/onApply\(result.sections,selection,mode,\{matches:approvals,confirmation\}\)/);
 assert.match(editor,/appendApprovedImport\(setRef.current,sections,selected,mode,section.id,approval,id\)/);assert.match(editor,/if\(!commit\(added.set\)\)return false/);
 assert.match(comparison,/Teacher only/);assert.match(comparison,/applicable/);assert.doesNotMatch(panel+comparison+read("frontend/app/lib/documents/question-import-review.ts"),/fetch\(|localStorage|indexedDB/);
});
