import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const load=path=>import(pathToFileURL(resolve(root,path)).href);
const {emptyQuestion,emptyQuestionSet,insertQuestionAfter,appendQuestion,questionCount,questionSetMarks,questionSetPlainText,questionExportParts,MAX_QUESTIONS}=await load("app/lib/documents/question-set.ts");
const {richFromPlain,richPlainText}=await load("app/lib/documents/rich-document.ts");
const read=name=>readFileSync(resolve(root,"app/components/role-portals/documents",name),"utf8");
const short=(id,prompt,answer="")=>({...emptyQuestion(id,"short_answer"),prompt:richFromPlain(prompt),answer});
test("insert a question directly after the current question without disturbing neighbours",()=>{
 const base=appendQuestion(appendQuestion(emptyQuestionSet("s"),"s",short("a","First","private A")),"s",short("b","Second","private B"));
 const before=JSON.stringify(base);
 const next=insertQuestionAfter(base,"s","a",short("c","Inserted","private C"));
 assert.deepEqual(next.sections[0].questions.map(q=>q.id),["a","c","b"]);
 assert.deepEqual(next.sections[0].questions.map(q=>q.answer),["private A","private C","private B"]);
 assert.equal(JSON.stringify(base),before);
 assert.equal(questionCount(next),3);assert.equal(questionSetMarks(next),3);
});
test("append to requested section independently of the selected question",()=>{
 const base={...emptyQuestionSet("s"),sections:[{id:"s",title:"One",instructions:"",questions:[short("a","A")]},{id:"t",title:"Two",instructions:"",questions:[short("b","B")]}]};
 const next=insertQuestionAfter(base,"t",null,short("c","C"));
 assert.deepEqual(next.sections.map(s=>s.questions.map(q=>q.id)),[["a"],["b","c"]]);
 assert.throws(()=>insertQuestionAfter(base,"t","a",short("d","D")),/no longer available/);
 assert.throws(()=>insertQuestionAfter(base,"missing",null,short("d","D")),/Choose a section/);
});
test("duplicate IDs and limit overflows fail before changing the saved question set",()=>{
 const base=appendQuestion(emptyQuestionSet("s"),"s",short("a","A"));
 assert.throws(()=>insertQuestionAfter(base,"s","a",short("a","Duplicate")),/Duplicate/);
 const max={...base,sections:[{...base.sections[0],questions:Array.from({length:MAX_QUESTIONS},(_,i)=>short("q"+i,"Question "+i))}]};
 assert.throws(()=>insertQuestionAfter(max,"s",null,short("extra","Extra")),/100 questions/);
 assert.equal(questionCount(max),MAX_QUESTIONS);
});
test("student exports preserve continuous numbering but never reveal answers, topics or criteria",()=>{
 const q={...short("a","Explain computing","TEACHER-ONLY"),topic:"PRIVATE-TOPIC",rubric:[{id:"r",description:"PRIVATE-CRITERION",marks:1}]};
 const base=appendQuestion(appendQuestion(emptyQuestionSet("s"),"s",q),"s",short("b","What is input?","A device"));
 const next=insertQuestionAfter(base,"s","a",short("c","What is output?","Information"));
 const student=questionSetPlainText(next),teacher=questionExportParts(next,"key").map(richPlainText).join("\n");
 assert.match(student,/Question 1[\s\S]*Explain computing[\s\S]*Question 2[\s\S]*What is output\?[\s\S]*Question 3[\s\S]*What is input\?/);
 assert.doesNotMatch(student,/TEACHER-ONLY|PRIVATE-TOPIC|PRIVATE-CRITERION/);
 assert.match(teacher,/TEACHER-ONLY/);assert.match(teacher,/PRIVATE-CRITERION/);
});
test("whole paper retains a single active rich editor and sticky-access quick controls",()=>{
 const q=read("QuestionPaperEditor.tsx"),r=read("RichDocumentEditor.tsx"),w=read("WakDocumentEditor.tsx"),ribbon=read("AuthoringRibbon.tsx");
 assert.match(q,/\[wholePaper,setWholePaper\]=useState\(true\)/);
 assert.match(q,/selected&&activeField==="prompt"\?promptField\(q,true\):<QuestionPromptPreview/);
 assert.match(q,/e\.key==="Enter"&&!e\.nativeEvent\.isComposing/);
 assert.match(q,/\{quickAdd\}/);
 assert.match(q,/Add many \/ import/);assert.match(r,/embedded\?children:<DocumentPaperCanvas/);
 assert.match(w,/<AuthoringQuickSlot>/);assert.match(ribbon,/author-quick-tools/);
});
test("configuration and review tools use viewport dialogs without hiding the authoring canvas",()=>{
 const q=read("QuestionPaperEditor.tsx"),w=read("DocumentsWorkspace.tsx"),r=read("RichDocumentEditor.tsx"),d=read("AuthoringDialog.tsx");
 for(const title of ["Import and review questions","Copy questions","Organize paper","Paper template"])assert.ok(q.includes('<AuthoringDialog title="'+title+'"'));
 for(const title of ["Document details","Page layout","Document downloads"])assert.ok(w.includes('title="'+title+'"'));
 for(const title of ["Find and replace","Font colour and highlighting","Paragraph spacing and indentation","Insert diagram","Insert saved content"])assert.ok(r.includes('<AuthoringDialog title="'+title+'"'));
 assert.doesNotMatch(q,/hidden=\{pasteOpen\|\|reuseOpen/);assert.match(d,/BranchViewportPortal/);assert.match(d,/aria-modal="true"/);assert.match(d,/el\.inert=true/);assert.match(d,/preventScroll:true/);
});
