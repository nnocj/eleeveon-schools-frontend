"use client";
import React,{useRef,useState} from "react";
import {RibbonSlot,useAuthoringRibbon} from "./AuthoringRibbon";
import QuestionBankPanel from "./QuestionBankPanel";
import QuestionOrganizer from "./QuestionOrganizer";
import {appendReviewedBankQuestions,type BankQuestion} from "../../../lib/documents/question-bank-tools";
import QuestionPastePanel from "./QuestionPastePanel";
import type {PasteMode,PasteSection} from "../../../lib/documents/question-paste";
import {appendApprovedImport,type ImportApproval} from "../../../lib/documents/question-import-review";
import RichDocumentEditor from "./RichDocumentEditor";
import ExamLayoutEditor from "./ExamLayoutEditor";
import {DEFAULT_EXAM_LAYOUT,criterionTotal} from "../../../lib/documents/exam-layout";
import type {ExamBranding} from "../../../lib/documents/exam-branding";
import WakDocumentEditor from "./WakDocumentEditor";
import {QUESTION_TYPES,QUESTION_LABELS,MAX_QUESTIONS,MAX_SECTIONS,appendQuestion,changeQuestionType,choicesFor,copyQuestion,emptyQuestion,moveInList,optionLabel,paperReadiness,questionCount,questionReadiness,questionSetMarks,sectionAwardedMarks,optionalSectionIssue,validateQuestionSet,type Question,type QuestionSection,type QuestionSet,type QuestionType} from "../../../lib/documents/question-set";
import {richPlainText} from "../../../lib/documents/rich-document";
import {canAccessGroup,type DocumentScope,type DocumentGroup,type Relations} from "../../../lib/documents/document-model";

type Props={school:string;branch:string;branding:ExamBranding;scope:DocumentScope;group:DocumentGroup;relations:Relations;currentDocumentId?:string;pageLayoutOverride?:boolean;title:string;value:QuestionSet;onTitleChange:(v:string)=>void;onChange:(v:QuestionSet)=>void;onPasteReviewChange?:(open:boolean)=>void};
type EditField="instructions"|"sectionTitle"|"sectionInstructions"|"prompt"|"answer"|"topic"|"option"|"criterion";
const id=()=>crypto.randomUUID();
const summary=(q:Question)=>richPlainText(q.prompt).trim().replace(/\s+/g," ")||"Untitled question";
const errorText=(error:unknown)=>error instanceof Error?error.message:"Unable to update questions.";

export default function QuestionPaperEditor({school,branch,branding,scope,group,relations,currentDocumentId,pageLayoutOverride,title,value,onTitleChange,onChange,onPasteReviewChange}:Props){
 const ribbon=useAuthoringRibbon();
 const [fieldTitleHost,setFieldTitleHost]=useState<HTMLDivElement|null>(null);
 const [pasteOpen,setPasteOpen]=useState(false);
 const [layoutOpen,setLayoutOpen]=useState(false),[criterionIndex,setCriterionIndex]=useState(0);
 const bank=group.kind==="question_bank";
 const [sectionId,setSectionId]=useState(value.sections[0].id),[questionId,setQuestionId]=useState("");
 const [field,setField]=useState<EditField>("instructions"),[option,setOption]=useState(0),[newType,setNewType]=useState<QuestionType>("multiple_choice");
 const [outlineOpen,setOutlineOpen]=useState(false);
 const [wakEnabled,setWakEnabled]=useState(false),[message,setMessage]=useState("");
 const [reuseOpen,setReuseOpen]=useState(false),[organizeOpen,setOrganizeOpen]=useState(false);
 const setRef=useRef(value);setRef.current=value;
 const section=value.sections.find(s=>s.id===sectionId)??value.sections[0];
 const question=section.questions.find(q=>q.id===questionId);
 const activeField=question?field==="option"||field==="answer"||field==="topic"||field==="criterion"||field==="prompt"?field:"prompt":field==="sectionInstructions"||field==="sectionTitle"?field:"instructions";
 const selectedOption=question?.type==="multiple_choice"?Math.min(option,question.options.length-1):0;
 const rubric=question?.rubric??[],selectedCriterion=Math.max(0,Math.min(criterionIndex,rubric.length-1));
 const access=canAccessGroup(scope,group,relations);
 function commit(next:QuestionSet):boolean{
  if(!access){setMessage("This class subject is no longer available.");return false;}
  try{const normalized=validateQuestionSet(next);setRef.current=normalized;onChange(normalized);setMessage("");return true;}
  catch(error){setMessage(errorText(error));return false;}
 }
 function updateSection(sectionId:string,fn:(s:QuestionSection)=>QuestionSection){
  const current=setRef.current;return commit({...current,sections:current.sections.map(s=>s.id===sectionId?fn(s):s)});
 }
 function updateQuestion(fn:(q:Question)=>Question){
  if(!question)return false;
  return updateSection(section.id,s=>({...s,questions:s.questions.map(q=>q.id===question.id?fn(q):q)}));
 }
 function selectSection(s:string,f:EditField="sectionTitle"){setSectionId(s);setQuestionId("");setField(f);setMessage("");}
 function selectQuestion(s:string,q:string){setSectionId(s);setQuestionId(q);setField("prompt");setOption(0);setCriterionIndex(0);setMessage("");}
 function addSection(){
  const current=setRef.current,section={id:id(),title:"Section "+(current.sections.length+1),instructions:"",questions:[]};
  if(commit({...current,sections:[...current.sections,section]}))selectSection(section.id);
 }
 function removeSection(){
  const current=setRef.current;if(current.sections.length===1)return;
  if(section.questions.length&&!window.confirm("Delete this section and its "+section.questions.length+" questions?"))return;
  const sections=current.sections.filter(s=>s.id!==section.id);
  if(commit({...current,sections}))selectSection(sections[0].id);
 }
 function addQuestion(q=emptyQuestion(id(),newType)){
  try{if(commit(appendQuestion(setRef.current,section.id,q)))selectQuestion(section.id,q.id);}
  catch(error){setMessage(errorText(error));}
 }
 function duplicateQuestion(){if(question)addQuestion(copyQuestion(question,id()));}
 function removeQuestion(){
  if(!question||!window.confirm("Delete this question?"))return;
  if(updateSection(section.id,s=>({...s,questions:s.questions.filter(q=>q.id!==question.id)})))selectSection(section.id);
 }
 function moveQuestionTo(to:string){
  if(!question||to===section.id||!setRef.current.sections.some(s=>s.id===to))return;
  const current=setRef.current;
  if(commit({...current,sections:current.sections.map(s=>s.id===section.id?{...s,questions:s.questions.filter(q=>q.id!==question.id)}:s.id===to?{...s,questions:[...s.questions,question]}:s)}))selectQuestion(to,question.id);
 }
 function selectOption(i:number){setOption(i);setField("option");}
 function removeOption(){
  if(!question||question.type!=="multiple_choice"||question.options.length<=2)return;
  const i=selectedOption;
  if(updateQuestion(q=>({...q,options:q.options.filter((_,j)=>j!==i),correctIndex:q.correctIndex===i?null:q.correctIndex!==null&&q.correctIndex>i?q.correctIndex-1:q.correctIndex})))setOption(Math.max(0,i-1));
 }
 function applyBank(rows:readonly BankQuestion[],target:string,approval:string){
  try{const added=appendReviewedBankQuestions(setRef.current,target,rows,approval,id);if(!commit(added.set))return false;selectQuestion(target,added.firstId);setMessage("Copied "+added.count+" questions.");return true;}
  catch(error){setMessage(errorText(error));return false;}
 }
 let number=0;
 const count=questionCount(value),readiness=paperReadiness(value);
 let text="",label="",max=4000;
 if(activeField==="instructions"){text=value.instructions;label="General instructions";}
 else if(activeField==="sectionTitle"){text=section.title;label="Section title";max=160;}
 else if(activeField==="sectionInstructions"){text=section.instructions;label="Section instructions";max=2000;}
 else if(question&&activeField==="topic"){text=question.topic;label="Topic";max=120;}
 else if(question&&activeField==="answer"){text=question.answer;label="Teacher-only answer / marking notes";}
 else if(question&&activeField==="criterion"){text=rubric[selectedCriterion]?.description??"";label="Marking criterion";max=2000;}
 else if(question&&activeField==="option"){text=question.options[selectedOption]??"";label="Option "+optionLabel(selectedOption);max=1000;}
 function updateText(v:string){
  if(activeField==="instructions")commit({...setRef.current,instructions:v});
  else if(activeField==="sectionTitle")updateSection(section.id,s=>({...s,title:v}));
  else if(activeField==="sectionInstructions")updateSection(section.id,s=>({...s,instructions:v}));
  else if(activeField==="topic")updateQuestion(q=>({...q,topic:v}));
  else if(activeField==="answer")updateQuestion(q=>({...q,answer:v}));
  else if(activeField==="criterion")updateQuestion(q=>({...q,rubric:(q.rubric??[]).map((r,i)=>i===selectedCriterion?{...r,description:v}:r)}));
  else if(activeField==="option")updateQuestion(q=>({...q,options:q.options.map((a,i)=>i===selectedOption?v:a)}));
 }
 function closePaste(){setPasteOpen(false);onPasteReviewChange?.(false);setMessage("");}
 function applyPaste(sections:PasteSection[],selected:ReadonlySet<string>,mode:PasteMode,approval:ImportApproval){
  try{const added=appendApprovedImport(setRef.current,sections,selected,mode,section.id,approval,id);if(!commit(added.set))return false;selectQuestion(added.firstSectionId,added.firstQuestionId);closePaste();setMessage("Inserted "+added.count+" reviewed questions.");return true;}
  catch(error){setMessage(errorText(error));return false;}
 }
 const sharedWak={wakEnabled,onWakToggle:setWakEnabled,title,onTitleChange};
 return <div className="question-editor">
  <style>{css}</style>
  {pasteOpen&&<><QuestionPastePanel destination={section.title||"Current section"} existing={value} destinationSectionId={section.id} onClose={closePaste} onApply={applyPaste}/>{message&&<div className="question-status" role="alert">{message}</div>}</>}
  {reuseOpen&&<><QuestionBankPanel scope={scope} group={group} relations={relations} currentDocumentId={currentDocumentId} value={value} sectionId={section.id} onClose={()=>{setReuseOpen(false);onPasteReviewChange?.(false);}} onApply={applyBank}/>{message&&<div className="question-status" role="alert">{message}</div>}</>}
  {organizeOpen&&<QuestionOrganizer value={value} onChange={next=>{if(!commit(next))return false;const moved=next.sections.find(s=>s.questions.some(q=>q.id===questionId));if(moved)setSectionId(moved.id);return true;}} onClose={()=>{setOrganizeOpen(false);onPasteReviewChange?.(false);}}/>}
  <div hidden={pasteOpen||reuseOpen||organizeOpen} style={pasteOpen||reuseOpen||organizeOpen?{display:"none"}:undefined}>
  <RibbonSlot tab="content" label="Question paper" visible={!pasteOpen&&!reuseOpen&&!organizeOpen}>  <div className="question-toolbar">
   <strong>{count} {count===1?"question":"questions"} · {questionSetMarks(value)} marks</strong>
   {!bank&&<label className="question-duration">Minutes<input type="number" min="1" max="1440" step="1" value={value.durationMinutes??""} placeholder="Optional" onChange={e=>{const v=e.target.value;commit({...setRef.current,durationMinutes:v===""?null:Number(v)});}}/></label>}
   <button type="button" className={activeField==="instructions"?"question-selected":""} onClick={()=>selectSection(section.id,"instructions")}>Instructions</button>
   <button type="button" onClick={addSection} disabled={value.sections.length>=MAX_SECTIONS}>+ Section</button>
   <button type="button" className={reuseOpen?"question-selected":""} aria-expanded={reuseOpen} onClick={()=>{setWakEnabled(false);setMessage("");setReuseOpen(true);onPasteReviewChange?.(true);}}>Copy questions</button>
   <button type="button" disabled={!access||!count} onClick={()=>{setWakEnabled(false);setOrganizeOpen(true);onPasteReviewChange?.(true);}}>Organize</button>
   <button type="button" disabled={!access||count>=MAX_QUESTIONS} onClick={()=>{setWakEnabled(false);setReuseOpen(false);setMessage("");setPasteOpen(true);onPasteReviewChange?.(true);}}>Import / paste questions</button>
  </div></RibbonSlot>
  <RibbonSlot tab="layout" label="Examination template" visible={!bank&&!pasteOpen&&!reuseOpen&&!organizeOpen}>{!bank&&<button type="button" className={layoutOpen?"question-selected":""} aria-expanded={layoutOpen} onClick={()=>{if(!layoutOpen&&!setRef.current.layout)commit({...setRef.current,layout:{...DEFAULT_EXAM_LAYOUT}});setLayoutOpen(v=>!v);}}>Paper template</button>}</RibbonSlot>
  {layoutOpen&&!bank&&<ExamLayoutEditor pageLayoutOverride={pageLayoutOverride} value={value.layout??DEFAULT_EXAM_LAYOUT} onChange={layout=>commit({...setRef.current,layout})} school={school} branch={branch} branding={branding} title={title}/>}
  {message&&<div className="question-status" role="status">{message}</div>}
  {!bank&&readiness&&count>0&&<small className="question-muted">{readiness} You can still save your work.</small>}
  <div className="question-layout">
   <aside className="question-list" aria-label="Sections and questions">
    <button type="button" className="question-outline-toggle" aria-expanded={outlineOpen} aria-controls="question-outline-items" onClick={()=>setOutlineOpen(v=>!v)}>{outlineOpen?"Hide sections and questions":"Sections and questions"} {outlineOpen?"▴":"▾"}</button>
    <div id="question-outline-items" className={"question-outline-items"+(outlineOpen?" is-open":"")}>
    {value.sections.map((s,i)=><section className="question-section" key={s.id}>
     <button type="button" className={"question-section-head"+(section.id===s.id?" question-selected":"")} onClick={()=>{selectSection(s.id);setOutlineOpen(false);}}><span>{s.title||"Section "+(i+1)}</span><small>{sectionAwardedMarks(s)} marks{!bank&&s.answerCount!=null?" · Answer "+s.answerCount:""}</small></button>
     {s.questions.map(q=><button type="button" className={"question-row"+(question?.id===q.id?" question-selected":"")} key={q.id} onClick={()=>{selectQuestion(s.id,q.id);setOutlineOpen(false);}}><span className="question-number">{++number}.</span><span><strong>{summary(q)}</strong><small>{QUESTION_LABELS[q.type]} · {q.marks}{questionReadiness(q)?" · Draft":""}</small></span></button>)}
    </section>)}
    </div>
    <RibbonSlot tab="content" label="Add question" visible={!pasteOpen&&!reuseOpen&&!organizeOpen}><div className="question-add"><select aria-label="New question type" value={newType} onChange={e=>setNewType(e.target.value as QuestionType)}>{QUESTION_TYPES.map(t=><option key={t} value={t}>{QUESTION_LABELS[t]}</option>)}</select><button type="button" disabled={!access||count>=MAX_QUESTIONS} onClick={()=>addQuestion()}>+ Question</button></div></RibbonSlot>
   </aside>
   <section className="question-detail">
    <strong className="author-field-heading">{question?QUESTION_LABELS[question.type]+" · "+question.marks+" marks":activeField==="instructions"?"Paper instructions":section.title||"Section details"}</strong>
    <RibbonSlot tab="content" label="Selected item" visible={!pasteOpen&&!reuseOpen&&!organizeOpen}><div className="question-toolbar">
     <strong>{question?QUESTION_LABELS[question.type]:activeField==="instructions"?"Paper instructions":section.title||"Section details"}</strong>
     {question?<><button type="button" aria-label="Move question up" disabled={section.questions[0]?.id===question.id} onClick={()=>updateSection(section.id,s=>({...s,questions:moveInList(s.questions,s.questions.findIndex(q=>q.id===question.id),-1)}))}>↑</button><button type="button" aria-label="Move question down" disabled={section.questions[section.questions.length-1]?.id===question.id} onClick={()=>updateSection(section.id,s=>({...s,questions:moveInList(s.questions,s.questions.findIndex(q=>q.id===question.id),1)}))}>↓</button><button type="button" disabled={count>=MAX_QUESTIONS} onClick={duplicateQuestion}>Duplicate</button><button type="button" onClick={removeQuestion}>Delete</button></>:activeField!=="instructions"&&<><button type="button" aria-label="Move section up" disabled={value.sections[0].id===section.id} onClick={()=>commit({...setRef.current,sections:moveInList(setRef.current.sections,setRef.current.sections.findIndex(s=>s.id===section.id),-1)})}>↑</button><button type="button" aria-label="Move section down" disabled={value.sections[value.sections.length-1].id===section.id} onClick={()=>commit({...setRef.current,sections:moveInList(setRef.current.sections,setRef.current.sections.findIndex(s=>s.id===section.id),1)})}>↓</button><button type="button" disabled={value.sections.length===1} onClick={removeSection}>Delete section</button></>}
    </div></RibbonSlot>
    {question?<><RibbonSlot tab="content" label="Question properties" visible={!pasteOpen&&!reuseOpen&&!organizeOpen}><div className="question-meta">
     <label>Question type<select value={question.type} onChange={e=>{const next=e.target.value as QuestionType;if(question.type==="multiple_choice"&&question.options.some(v=>v.trim())&&!window.confirm("Changing the type will remove the existing choices. Continue?"))return;if(updateQuestion(q=>changeQuestionType(q,next))){setField("prompt");setOption(0);}}}>{QUESTION_TYPES.map(t=><option key={t} value={t}>{QUESTION_LABELS[t]}</option>)}</select></label>
     <label>Marks<input type="number" min={0} max={1000} step=".25" value={question.marks} onChange={e=>updateQuestion(q=>({...q,marks:Number(e.target.value)}))}/></label>
     {value.sections.length>1&&<label>Section<select value={section.id} onChange={e=>moveQuestionTo(e.target.value)}>{value.sections.map((s,i)=><option value={s.id} key={s.id}>{s.title||"Section "+(i+1)}</option>)}</select></label>}
    </div></RibbonSlot>
    <RibbonSlot tab="content" label="Edit selected question" visible={!pasteOpen&&!reuseOpen&&!organizeOpen}><div className="question-toolbar question-fields"><button type="button" className={activeField==="prompt"?"question-selected":""} onClick={()=>setField("prompt")}>Question</button><button type="button" className={activeField==="topic"?"question-selected":""} onClick={()=>setField("topic")}>Topic</button><button type="button" className={activeField==="answer"||activeField==="criterion"?"question-selected":""} onClick={()=>setField("answer")}>Marking scheme</button></div></RibbonSlot>
    {choicesFor(question).length>0&&<div className="question-options" aria-label="Answer options and correct answer">
     <div className="question-toolbar"><strong>Choices</strong>{question.type==="multiple_choice"&&<><button type="button" disabled={question.options.length>=6} onClick={()=>{if(updateQuestion(q=>({...q,options:[...q.options,""]})))selectOption(question.options.length);}}>+ Option</button><button type="button" disabled={question.options.length<=2} onClick={removeOption}>− Selected option</button></>}</div>
     {choicesFor(question).map((v,i)=><div className="question-option" key={i}>{question.type==="multiple_choice"?<button type="button" className={activeField==="option"&&selectedOption===i?"question-selected":""} onClick={()=>selectOption(i)}>{optionLabel(i)}. {v||"Edit option"}</button>:<span>{optionLabel(i)}. {v}</span>}<button type="button" aria-pressed={question.correctIndex===i} className={question.correctIndex===i?"question-selected":""} onClick={()=>updateQuestion(q=>({...q,correctIndex:q.correctIndex===i?null:i}))}>{question.correctIndex===i?"✓ Correct":"Set correct"}</button></div>)}
    </div>}
    {(activeField==="answer"||activeField==="criterion")&&<div className="question-options">
     <div className="question-toolbar"><strong>Marking criteria · {criterionTotal(rubric)} / {question.marks} marks</strong><button type="button" className={activeField==="answer"?"question-selected":""} onClick={()=>setField("answer")}>Answer notes</button><button type="button" disabled={rubric.length>=20} onClick={()=>{if(updateQuestion(q=>({...q,rubric:[...(q.rubric??[]),{id:id(),description:"",marks:0}]}))){setCriterionIndex(rubric.length);setField("criterion");}}}>+ Criterion</button></div>
     {rubric.map((r,i)=><div className="question-option" key={r.id}><button type="button" className={activeField==="criterion"&&selectedCriterion===i?"question-selected":""} onClick={()=>{setCriterionIndex(i);setField("criterion");}}>{r.description||"Criterion "+(i+1)}</button><label className="criterion-marks">Marks<input aria-label={"Marks for criterion "+(i+1)} type="number" min={0} max={1000} step=".25" value={r.marks} onChange={e=>updateQuestion(q=>({...q,rubric:(q.rubric??[]).map(c=>c.id===r.id?{...c,marks:Number(e.target.value)}:c)}))}/></label><button type="button" aria-label={"Delete criterion "+(i+1)} onClick={()=>{if(r.description&&!window.confirm("Delete this criterion?"))return;if(updateQuestion(q=>({...q,rubric:(q.rubric??[]).filter(c=>c.id!==r.id)}))){setCriterionIndex(0);setField("answer");}}}>Delete</button></div>)}
     {rubric.length>0&&criterionTotal(rubric)!==question.marks&&<small className="question-muted">Allocate the question's marks across its criteria before exporting the marking scheme.</small>}
    </div>}
    {question.type==="matching"&&activeField==="prompt"&&<small className="question-muted">Use a table for the two columns. Put the correct pairs in Answer notes.</small>}
    </>:activeField!=="instructions"&&<div className="question-toolbar question-fields"><button type="button" className={activeField==="sectionTitle"?"question-selected":""} onClick={()=>setField("sectionTitle")}>Section title</button><button type="button" className={activeField==="sectionInstructions"?"question-selected":""} onClick={()=>setField("sectionInstructions")}>Section instructions</button></div>}
    {!bank&&!question&&activeField!=="instructions"&&<div className="question-meta"><label>Questions to answer<input type="number" min={1} max={100} step={1} placeholder="All questions" value={section.answerCount??""} onChange={e=>{const v=e.target.value;updateSection(section.id,s=>({...s,answerCount:v===""?null:Number(v)}));}}/></label><small className="question-muted">{optionalSectionIssue(section)||"Leave blank to require every question. Alternatives must carry equal marks."}</small></div>}
    {question&&activeField==="prompt"?<RichDocumentEditor fragment key={question.id} reuseContext={{scope,group,relations,currentDocumentId}} {...sharedWak} body={richPlainText(question.prompt)} content={question.prompt} bodyLabel="Question" onContentChange={prompt=>updateQuestion(q=>({...q,prompt}))}/>:<div className={ribbon?"rich-layout rich-paper-surface rich-paper-fragment question-paper-field":undefined}>{ribbon&&<><div className="rich-paper-title" ref={setFieldTitleHost}/>{ribbon.paperWatermark&&<img className="rich-paper-watermark" aria-hidden="true" alt="" src={ribbon.paperWatermark}/>}<strong className="question-paper-field-label">{label}</strong></>}<WakDocumentEditor paperBody={!!ribbon} paperTitleHost={ribbon?fieldTitleHost:undefined} {...sharedWak} body={text} bodyLabel={label} bodyIdentity={[section.id,question?.id??"",activeField,selectedOption,selectedCriterion].join(":")} bodyMaxLength={max} bodyRows={activeField==="answer"||activeField==="instructions"||activeField==="sectionInstructions"?6:3} onBodyChange={updateText}/></div>}
   </section>
  </div>
  </div>
 </div>;
}
const css=`
.criterion-marks{max-width:80px;margin:0!important}.criterion-marks input{width:70px!important}
.question-editor{min-width:0}.question-toolbar{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:5px 0 9px}.question-toolbar strong{font-size:13px;margin-right:auto}
.question-toolbar input{flex:1;width:auto;min-width:100px;padding:7px}.question-toolbar .question-duration{flex-direction:row;margin:0;align-items:center;gap:5px}.question-duration input{width:91px;min-width:0}
.question-editor .question-selected{border-color:var(--primary-color,#8a38cb)!important;background:color-mix(in srgb,var(--primary-color,#8a38cb) 13%,var(--surface,#fff))!important}
.question-layout{display:grid;grid-template-columns:minmax(170px,.64fr) minmax(0,1.8fr);gap:10px;align-items:start}.question-list,.question-detail{min-width:0}
.question-editor .question-outline-toggle{display:none}.question-outline-items{min-width:0}
.question-section{border:1px solid var(--border,#d4dae3);border-radius:9px;overflow:hidden;margin-bottom:7px}.question-editor .question-section-head{border-radius:0;display:flex;width:100%;justify-content:space-between;align-items:center;text-align:left;border:0;gap:4px}
.question-editor .question-row{display:flex;width:100%;text-align:left;align-items:flex-start;border:0;border-radius:0;border-top:1px solid var(--border,#ddd);gap:6px;padding:9px 6px}
.question-row span:last-child,.question-source span{min-width:0;flex:1;text-align:left}.question-row strong,.question-source strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}
.question-row small,.question-source small,.question-section-head small{display:block;font-weight:400;font-size:11px;color:var(--muted,#68758a);margin-top:3px}.question-number{flex-shrink:0}
.question-add{display:grid;gap:5px}.question-meta{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(80px,.65fr);gap:8px}.question-meta label{margin-bottom:5px!important}.question-meta label:last-child:nth-child(3){grid-column:1/-1}
.question-options{border:1px solid var(--border,#d4dae3);padding:6px;border-radius:8px;margin-bottom:8px}.question-option{display:flex;align-items:center;gap:5px;margin-bottom:4px}.question-option>button:first-child,.question-option>span{flex:1;text-align:left;overflow-wrap:anywhere;min-width:0}.question-option>button:last-child{flex-shrink:0}
.question-fields{border-bottom:1px solid var(--border,#d4dae3);padding-bottom:6px}.question-muted{font-size:12px;color:var(--muted,#64748b)}.question-status{padding:8px;background:color-mix(in srgb,var(--primary-color,#8a38cb) 12%,var(--surface,#fff));font-size:12px;border-radius:7px;margin:6px 0}
.question-reuse{padding:9px;border:1px solid var(--border,#d4dae3);border-radius:9px;margin:8px 0}.question-sources{max-height:230px;overflow:auto;display:grid;gap:5px}.question-source{display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--border,#d4dae3);padding:5px 0}
@media(max-width:1120px){.question-detail .rich-layout{grid-template-columns:minmax(0,1fr)}}
@media(max-width:820px){.question-layout{grid-template-columns:1fr}.question-list{min-width:0}.question-editor .question-outline-toggle{display:block;width:100%;text-align:left;margin-bottom:5px}.question-outline-items:not(.is-open){display:none}.question-outline-items.is-open{max-height:240px;overflow:auto}.question-add{grid-template-columns:minmax(0,1fr) auto;position:static;background:var(--surface,#fff);padding:3px}.question-meta{grid-template-columns:minmax(0,1fr) minmax(80px,.5fr)}}

.question-paper-field{position:relative;isolation:isolate;display:flex;flex-direction:column;box-sizing:border-box;gap:10px;background:white;color:#18212d;border:1px solid #cdd2db;border-radius:2px;padding:24px;max-width:210mm;margin:0 auto;min-height:300px;width:100%}
.question-paper-field>.rich-paper-title,.question-paper-field-label,.question-paper-field>.wak-editor{position:relative;z-index:1}
.question-paper-field .rich-paper-watermark{position:absolute;width:56%;max-height:56%;object-fit:contain;top:50%;left:50%;transform:translate(-50%,-50%);opacity:.065;pointer-events:none;z-index:0}
.question-paper-field-label{font-size:12px;margin:0;color:#475569}
.question-paper-field .wak-paper-title-field{margin:0!important;display:block}
.question-paper-field .wak-paper-title-field input{width:100%;font-size:20px!important;font-weight:700;color:#18212d!important;background:transparent!important;text-align:center;border:0!important;border-bottom:1px solid #d4d9df!important;border-radius:0!important;padding:4px 2px 9px!important}
.question-paper-field .wak-paper-body-field textarea{display:block;width:100%;box-sizing:border-box;color:#18212d!important;background:transparent!important;resize:none;overflow:hidden;border:1px solid transparent!important;min-height:36px;font:14px/1.5 Arial,"Noto Sans",sans-serif}
.question-paper-field .wak-paper-body-field textarea:focus{border-color:var(--primary-color,#8a38cb)!important}
@media(max-width:759px){.question-paper-field{padding:12px 8px;min-height:250px}.question-paper-field .wak-paper-body-field textarea{font-size:16px!important}}
`;
