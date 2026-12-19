import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {recognizeQuestionPaste,appendReviewedPaste,pasteRowIssue,MAX_PASTE_CHARACTERS} from "../frontend/app/lib/documents/question-paste.ts";
import {emptyQuestionSet,emptyQuestion,appendQuestion,questionSetPlainText} from "../frontend/app/lib/documents/question-set.ts";
import {richFromPlain} from "../frontend/app/lib/documents/rich-document.ts";
import {documentPlainText,buildDocumentDocx} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ids=()=>{let n=0;return ()=>"new-"+(++n)};
const rows=r=>r.sections.flatMap(s=>s.questions);
const select=r=>new Set(rows(r).map(q=>q.id));
test("AI Markdown, local languages and explicit marks are recognised without network",()=>{
 const r=recognizeQuestionPaste("## Section A: Objectives\nInstructions: Choose one.\n**1.** Nii Tɛiko Tsuru — ɛ, ɔ, ŋ, ɖ, français? (2 marks)\n- A. Accra\n- B. Tema\n**Answer:** A\n2. Which? A. Ga B. Twi C. Ewe (1 mark) Answer: B");
 assert.equal(r.sections[0].instructions,"Choose one.");assert.equal(rows(r).length,2);
 assert.equal(rows(r)[0].prompt,"Nii Tɛiko Tsuru — ɛ, ɔ, ŋ, ɖ, français?");
 assert.equal(rows(r)[0].correctIndex,0);assert.equal(rows(r)[1].correctIndex,1);
 assert.deepEqual(rows(r)[1].options,["Ga","Twi","Ewe"]);assert.equal(rows(r)[1].marks,1);
 assert.equal(r.unassigned.length,0);
});
test("option rows with inline answer are separated and answer-key explanations are teacher-only",()=>{
 const r=recognizeQuestionPaste("1. Choose. [2 marks]\nA. Ga B. Twi C. Ewe Answer: B\n2. Another? 1 mark\nA. Yes\nB. No\nAnswer key: 2. A\nExplanation: teacher-only note");
 assert.deepEqual(rows(r)[0].options,["Ga","Twi","Ewe"]);assert.equal(rows(r)[0].correctIndex,1);
 assert.equal(rows(r)[1].correctIndex,0);assert.equal(rows(r)[1].marks,1);assert.match(rows(r)[1].answer,/teacher-only note/);
});
test("answer keys match repeated numbering only when the section is explicit",()=>{
 const r=recognizeQuestionPaste("Section A: MCQ\n1. A? (1 mark)\nA. Yes\nB. No\nSection B: MCQ\n1. B? (1 mark)\nA. Red\nB. Blue\nAnswer key for Section A\n1. B\nAnswer key (Section B)\n1. A");
 assert.deepEqual(rows(r).map(q=>q.correctIndex),[1,0]);
 const ambiguous=recognizeQuestionPaste("Section A\n1. A?\nSection B\n1. B?\nAnswer key\n1. B");
 assert.equal(ambiguous.unassigned.length,1);assert.match(ambiguous.unassigned[0].reason,/ambiguous/);
});
test("conflicting answers, duplicate option labels and mark values are not guessed",()=>{
 const r=recognizeQuestionPaste("1. Choose (2 marks)\nA. Red\nA. duplicate\nB. Blue\nMarks: 3\nAnswer: A\nAnswer key\n1. B");
 const q=rows(r)[0];assert.equal(q.marks,null);assert.equal(q.correctIndex,null);assert.ok(q.answer.includes("A")&&q.answer.includes("B"));assert.match(r.unassigned[0].reason,/Repeated/);assert.ok(pasteRowIssue(q));
});
test("true/false, fill blank and theory with subparts preserve intended prompts",()=>{
 const r=recognizeQuestionPaste("Part I: True/False\n1. The sky is blue.\n[1 mark]\nAnswer: True\nSection B: Fill in the blanks\n1. The capital is ____.\n2 marks\nAnswer: Accra\nSection C: Theory\n1. Explain (4 marks)\n(a) Describe\n(b) Give examples\nMarking scheme: SECRET CRITERIA");
 const q=rows(r);assert.deepEqual(q.map(v=>v.type),["true_false","fill_blank","theory"]);assert.equal(q[0].correctIndex,0);assert.equal(q[0].marks,1);assert.match(q[2].prompt,/\(a\) Describe/);assert.equal(q[2].answer,"SECRET CRITERIA");
});
test("unassigned source, unknown keys, invalid mark and unsupported answers remain reviewable",()=>{
 const r=recognizeQuestionPaste("Unnumbered introduction\n1. Test (0.3 marks)\nAnswer: private\n   1. private numbered point\nAnswer key\n9. C\nMixed key text");
 assert.equal(rows(r).length,1);assert.equal(rows(r)[0].marks,null);assert.equal(r.unassigned.length,4);assert.ok(!rows(r)[0].prompt.includes("private"));
});
test("bounds reject oversized input, question and section counts",()=>{
 assert.throws(()=>recognizeQuestionPaste("x".repeat(MAX_PASTE_CHARACTERS+1)),/64,000/);
 assert.throws(()=>recognizeQuestionPaste("\n".repeat(2500)),/2,500/);
 assert.throws(()=>recognizeQuestionPaste(Array.from({length:101},(_,i)=>(i+1)+". question").join("\n")),/100/);
 assert.throws(()=>recognizeQuestionPaste(Array.from({length:13},(_,i)=>"Section "+(i+1)+"\n1. question").join("\n")),/12/);
});
test("selected-only append preserves existing content and is atomic on invalid rows",()=>{
 const r=recognizeQuestionPaste("1. New (2 marks)\n2. Needs marks");
 const set=appendQuestion({...emptyQuestionSet("section"),instructions:"Original instructions",durationMinutes:45},"section",{...emptyQuestion("original","theory"),prompt:richFromPlain("Original question"),marks:3});
 const before=JSON.stringify(set);assert.throws(()=>appendReviewedPaste(set,r.sections,select(r),"current_section","section",ids()),/marks/);
 const added=appendReviewedPaste(set,r.sections,new Set([rows(r)[0].id]),"current_section","section",ids());
 assert.equal(added.count,1);assert.equal(added.set.instructions,"Original instructions");assert.equal(added.set.durationMinutes,45);assert.equal(added.set.sections[0].questions.length,2);assert.equal(JSON.stringify(set),before);
});
test("new sections reuse only a genuinely empty default and keep existing named sections",()=>{
 const r=recognizeQuestionPaste("Section A: Short answers\nInstructions: Answer all.\n1. Test (1 mark)\nSection B: Theory\n1. Explain (4 marks)");
 const empty=emptyQuestionSet("s"),a=appendReviewedPaste(empty,r.sections,select(r),"new_sections","s",ids());assert.equal(a.set.sections.length,2);assert.equal(a.firstSectionId,"s");assert.equal(a.set.sections[0].instructions,"Answer all.");
 const named={...empty,sections:[{...empty.sections[0],title:"Existing",instructions:"Keep",answerCount:1}]};const b=appendReviewedPaste(named,r.sections,select(r),"new_sections","s",ids());assert.equal(b.set.sections.length,3);assert.equal(b.set.sections[0].title,"Existing");assert.equal(b.set.sections[0].answerCount,1);
});
test("question readiness validates choices and correct-index bounds",()=>{
 const r=recognizeQuestionPaste("1. Choose (1 mark)\nA. Red\nB. Blue");
 const q=rows(r)[0];assert.equal(pasteRowIssue(q),null);assert.ok(pasteRowIssue({...q,correctIndex:10}));assert.ok(pasteRowIssue({...q,options:["same","Same"]}));assert.ok(pasteRowIssue({...q,options:["one"]}));assert.ok(pasteRowIssue({...q,marks:null}));
});
test("student exports exclude recognised teacher-only answer notes",()=>{
 const r=recognizeQuestionPaste("1. Choose (2 marks)\nA. Ga\nB. Twi\nAnswer: B\nExplanation: PRIVATE_MARKING_NOTE");
 const set=appendReviewedPaste(emptyQuestionSet("s"),r.sections,select(r),"current_section","s",ids()).set;
 const source={title:"Test",body:questionSetPlainText(set),school:"School",branch:"Main",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Test",questionSet:set};
 assert.ok(!documentPlainText({...source,questionAudience:"student"}).includes("PRIVATE_MARKING_NOTE"));
 assert.ok(documentPlainText({...source,questionAudience:"key"}).includes("PRIVATE_MARKING_NOTE"));
 const docx=new TextDecoder().decode(new Uint8Array(buildDocumentDocx({...source,questionAudience:"student"})));assert.ok(docx.includes("Choose"));assert.ok(!docx.includes("PRIVATE_MARKING_NOTE"));
});
test("review is explicit, local and uses existing validated commit before save",()=>{
 const panel=read("frontend/app/components/role-portals/documents/QuestionPastePanel.tsx"),editor=read("frontend/app/components/role-portals/documents/QuestionPaperEditor.tsx"),workspace=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
 assert.match(panel,/!dirty&&ack&&chosen.length>0/);assert.match(panel,/onApply\(result.sections,selection,mode,\{matches:approvals,confirmation\}\)/);assert.doesNotMatch(panel,/fetch\(|localStorage|indexedDB/);
 assert.match(editor,/appendApprovedImport\(setRef.current/);assert.match(editor,/if\(!commit\(added.set\)\)return false/);assert.match(workspace,/if\(pasteReviewOpen\)\{setMessage/);
 assert.match(read("Apply-Phase8K3.ps1"),/System.Text.UTF8Encoding/);
});
