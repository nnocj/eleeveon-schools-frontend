"use client";
import React,{useEffect,useRef,useState} from "react";
import {RibbonSlot,useAuthoringRibbon} from "./AuthoringRibbon";
import QuestionBankPanel from "./QuestionBankPanel";
import QuestionOrganizer from "./QuestionOrganizer";
import {appendReviewedBankQuestions,type BankQuestion} from "../../../lib/documents/question-bank-tools";
import QuestionPastePanel from "./QuestionPastePanel";
import type {PasteMode,PasteSection} from "../../../lib/documents/question-paste";
import {appendApprovedImport,type ImportApproval} from "../../../lib/documents/question-import-review";
import DocumentPaperCanvas,{DocumentPaperHeading,DocumentPaperFooter} from "./DocumentPaperCanvas";
import AuthoringDialog from "./AuthoringDialog";
import {LayoutPicker,StarterControls,SectionControls,AnswerSheetTool,QuestionSample,layoutToolCss} from "./QuestionLayoutTools";
import {DEFAULT_SECTION,DEFAULT_ANSWER_SHEET,questionLayoutPreset,sectionLabel,sectionWidths,optionColumns,sectionFits,validateQuestionLayoutDesign,type QuestionLayoutDesign} from "../../../lib/documents/question-layout";
import {pageDimensions,DEFAULT_PAGE_LAYOUT} from "../../../lib/documents/page-layout";
import QuestionPromptPreview,{type PromptFocus} from "./QuestionPromptPreview";
import RichDocumentEditor from "./RichDocumentEditor";
import ExamLayoutEditor from "./ExamLayoutEditor";
import {DEFAULT_EXAM_LAYOUT,criterionTotal} from "../../../lib/documents/exam-layout";
import type {ExamBranding} from "../../../lib/documents/exam-branding";
import WakDocumentEditor from "./WakDocumentEditor";
import {QUESTION_TYPES,QUESTION_LABELS,MAX_QUESTIONS,MAX_SECTIONS,insertQuestionAfter,changeQuestionType,choicesFor,copyQuestion,emptyQuestion,moveInList,optionLabel,paperReadiness,questionCount,questionReadiness,questionSetMarks,sectionAwardedMarks,optionalSectionIssue,validateQuestionSet,type Question,type QuestionSection,type QuestionSet,type QuestionType} from "../../../lib/documents/question-set";
import {richPlainText} from "../../../lib/documents/rich-document";
import {canAccessGroup,type DocumentScope,type DocumentGroup,type Relations} from "../../../lib/documents/document-model";

type Props={school:string;branch:string;branding:ExamBranding;scope:DocumentScope;group:DocumentGroup;relations:Relations;currentDocumentId?:string;pageLayoutOverride?:boolean;title:string;value:QuestionSet;onTitleChange:(v:string)=>void;onChange:(v:QuestionSet)=>void;onPasteReviewChange?:(open:boolean)=>void;requestStarter?:boolean;onStarterOpened?:()=>void;periodId?:string;periodLabel?:string};
type EditField="instructions"|"sectionTitle"|"sectionInstructions"|"prompt"|"answer"|"topic"|"option"|"criterion";
const id=()=>crypto.randomUUID();
const summary=(q:Question)=>richPlainText(q.prompt).trim().replace(/\s+/g," ")||"Untitled question";
const errorText=(error:unknown)=>error instanceof Error?error.message:"Unable to update questions.";

export default function QuestionPaperEditor({school,branch,branding,scope,group,relations,currentDocumentId,pageLayoutOverride,title,value,onTitleChange,onChange,onPasteReviewChange,requestStarter,onStarterOpened,periodId,periodLabel}:Props){
 const ribbon=useAuthoringRibbon();
 const [fieldTitleHost,setFieldTitleHost]=useState<HTMLDivElement|null>(null);
 const [pasteOpen,setPasteOpen]=useState(false);
 const [starterOpen,setStarterOpen]=useState(false),[sectionLayoutOpen,setSectionLayoutOpen]=useState(false),[answerOpen,setAnswerOpen]=useState(false),[starter,setStarter]=useState(()=>questionLayoutPreset("bece")),[combined,setCombined]=useState(false),[essayCount,setEssayCount]=useState(5);
 useEffect(()=>{if(requestStarter){setStarterOpen(true);onStarterOpened?.();}},[requestStarter,onStarterOpened]);

 const [layoutOpen,setLayoutOpen]=useState(false),[criterionIndex,setCriterionIndex]=useState(0);
 const bank=group.kind==="question_bank";
 const [sectionId,setSectionId]=useState(value.sections[0].id),[questionId,setQuestionId]=useState("");
 const [field,setField]=useState<EditField>("instructions"),[option,setOption]=useState(0),[newType,setNewType]=useState<QuestionType>("multiple_choice");
 const [outlineOpen,setOutlineOpen]=useState(false),[wholePaper,setWholePaper]=useState(true);
 const [settingsOpen,setSettingsOpen]=useState<"question"|"marking"|"section"|null>(null);
 const [focusRequest,setFocusRequest]=useState<(PromptFocus & {serial:number})|undefined>();
 const focusSerial=useRef(0);
 const [plainFocus,setPlainFocus]=useState<{serial:number;start:number;end:number}|undefined>();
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
  try{const normalized=validateQuestionSet(next);if(normalized.sections.some(s=>s.bodyLayout&&!sectionFits(pageDimensions(ribbon?.paperLayout??DEFAULT_PAGE_LAYOUT).contentMm,s.bodyLayout)))throw Error("This section is too narrow for the current paper. Choose fewer columns or change the margins.");setRef.current=normalized;onChange(normalized);setMessage("");return true;}
  catch(error){setMessage(errorText(error));return false;}
 }
 function updateSection(sectionId:string,fn:(s:QuestionSection)=>QuestionSection){
  const current=setRef.current;return commit({...current,sections:current.sections.map(s=>s.id===sectionId?fn(s):s)});
 }
 function updateQuestion(fn:(q:Question)=>Question){
  if(!question)return false;
  return updateSection(section.id,s=>({...s,questions:s.questions.map(q=>q.id===question.id?fn(q):q)}));
 }
 function focusPlain(v:string){setPlainFocus({serial:++focusSerial.current,start:v.length,end:v.length});}
 function selectSection(s:string,f:EditField="sectionTitle",focus=false){setSectionId(s);setQuestionId("");setField(f);setMessage("");setFocusRequest(undefined);if(focus){const target=setRef.current.sections.find(x=>x.id===s);focusPlain(f==="instructions"?setRef.current.instructions:f==="sectionTitle"?target?.title??"":target?.instructions??"");}else setPlainFocus(undefined);}

 function selectQuestion(s:string,q:string,focus?:PromptFocus|true){setSectionId(s);setQuestionId(q);setField("prompt");setOption(0);setCriterionIndex(0);setMessage("");setPlainFocus(undefined);
  if(focus){const target=setRef.current.sections.find(x=>x.id===s)?.questions.find(x=>x.id===q);if(target){setFocusRequest({...(focus===true?{blockId:target.prompt.blocks[0].id}:focus),serial:++focusSerial.current});requestAnimationFrame(()=>document.getElementById("question-paper-"+q)?.scrollIntoView({block:"nearest",inline:"nearest"}));}}
  else setFocusRequest(undefined);
 }

 function addSection(){
  const current=setRef.current,section={id:id(),title:"Section "+(current.sections.length+1),instructions:"",questions:[]};
  if(commit({...current,sections:[...current.sections,section]})){selectSection(section.id,"sectionTitle",wholePaper);if(wholePaper)requestAnimationFrame(()=>document.getElementById("paper-section-"+section.id)?.scrollIntoView({block:"nearest"}));}
 }
 function removeSection(){
  const current=setRef.current;if(current.sections.length===1)return;
  if(section.questions.length&&!window.confirm("Delete this section and its "+section.questions.length+" questions?"))return;
  const sections=current.sections.filter(s=>s.id!==section.id);
  if(commit({...current,sections}))selectSection(sections[0].id);
 }
 function addQuestion(q=({...emptyQuestion(id(),newType),...(newType==="multiple_choice"&&section.bodyLayout?{options:Array(section.questions.find(q=>q.type==="multiple_choice")?.options.length??4).fill("")}:{})}),target=section.id,after:string|null=target===section.id?question?.id??null:null){
  try{if(commit(insertQuestionAfter(setRef.current,target,after,q))){selectQuestion(target,q.id,true);setOutlineOpen(false);}}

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
 function selectOption(i:number){setOption(i);setField("option");if(wholePaper)focusPlain(question?.options[i]??"");}
 function removeOption(){
  if(!question||question.type!=="multiple_choice"||question.options.length<=2)return;
  const i=selectedOption;
  if(updateQuestion(q=>({...q,options:q.options.filter((_,j)=>j!==i),correctIndex:q.correctIndex===i?null:q.correctIndex!==null&&q.correctIndex>i?q.correctIndex-1:q.correctIndex})))setOption(Math.max(0,i-1));
 }
 function applyBank(rows:readonly BankQuestion[],target:string,approval:string){
  try{const added=appendReviewedBankQuestions(setRef.current,target,rows,approval,id);if(!commit(added.set))return false;selectQuestion(target,added.firstId);requestAnimationFrame(()=>selectQuestion(target,added.firstId,true));setMessage("Copied "+added.count+" questions.");return true;}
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
  try{const added=appendApprovedImport(setRef.current,sections,selected,mode,section.id,approval,id);if(!commit(added.set))return false;selectQuestion(added.firstSectionId,added.firstQuestionId);closePaste();requestAnimationFrame(()=>selectQuestion(added.firstSectionId,added.firstQuestionId,true));setMessage("Inserted "+added.count+" reviewed questions.");return true;}
  catch(error){setMessage(errorText(error));return false;}
 }
 const sharedWak={wakEnabled,onWakToggle:setWakEnabled,title,onTitleChange};
 const modalOpen=pasteOpen||reuseOpen||organizeOpen||layoutOpen||!!settingsOpen||starterOpen||sectionLayoutOpen||answerOpen;
 function openReview(which:"paste"|"reuse"|"organize"){setMessage("");setPasteOpen(which==="paste");setReuseOpen(which==="reuse");setOrganizeOpen(which==="organize");onPasteReviewChange?.(true);}
 function closeReuse(){setReuseOpen(false);onPasteReviewChange?.(false);}
 function closeOrganizer(){setOrganizeOpen(false);onPasteReviewChange?.(false);}
 function plainField(){return <WakDocumentEditor paperBody paperTitleHost={fieldTitleHost} {...sharedWak} body={text} bodyLabel={label} bodyIdentity={[section.id,question?.id??"",activeField,selectedOption,selectedCriterion].join(":")} bodyMaxLength={max} bodySelect={plainFocus} onBodyChange={updateText}/>;}
 function promptField(q:Question,embedded=false){return <RichDocumentEditor fragment={!embedded} embedded={embedded} externalTitleHost={embedded?fieldTitleHost:undefined} focusRequest={focusRequest} key={q.id} reuseContext={{scope,group,relations,currentDocumentId}} {...sharedWak} body={richPlainText(q.prompt)} content={q.prompt} bodyLabel="Question" onContentChange={prompt=>updateQuestion(item=>({...item,prompt}))}/>;}
 const typePicker=<select aria-label="New question type" value={newType} onChange={e=>setNewType(e.target.value as QuestionType)}>{QUESTION_TYPES.map(t=><option key={t} value={t}>{QUESTION_LABELS[t]}</option>)}</select>;
 const quickAdd=<div className="question-add">{typePicker}<button type="button" disabled={!access||count>=MAX_QUESTIONS} onClick={()=>addQuestion()}>+ Question</button><button type="button" disabled={!access||value.sections.length>=MAX_SECTIONS} onClick={addSection}>+ Section</button><button type="button" disabled={!access||count>=MAX_QUESTIONS} onClick={()=>openReview("paste")}>Add many / import</button></div>;
 let paperNumber=0;
 function insertStarter(){
  try{const d=validateQuestionLayoutDesign(starter),current=setRef.current;const make=(design:QuestionLayoutDesign):QuestionSection=>({id:id(),title:design.heading,instructions:design.instructions,bodyLayout:design.section,questions:Array.from({length:design.count},()=>({...emptyQuestion(id(),design.questionType as QuestionType),marks:design.marks,...(design.questionType==="multiple_choice"?{options:Array(design.options).fill("")}:{})}))});
   const next=make(d),extra=combined?[make({...questionLayoutPreset("theory"),count:essayCount,heading:"Paper 2 — Essay",instructions:"Answer the required questions."})]:[];
   const existing=current.sections.length===1&&!current.sections[0].questions.length&&!current.sections[0].title&&!current.sections[0].instructions?[]:current.sections;
   if(commit({...current,sections:[...existing,next,...extra],answerSheet:current.answerSheet??d.answerSheet})){setStarterOpen(false);setNewType(d.questionType as QuestionType);selectQuestion(next.id,next.questions[0].id,true);}
  }catch(e){setMessage(errorText(e));}
 }
 const className=String(relations.classes.find(c=>c.id===group.classId)?.name??"");
 const subjectName=String(relations.subjects.find(c=>c.id===group.subjectId)?.name??"");


 return <div className="question-editor">
  <style>{css+layoutToolCss}</style>
  {starterOpen&&<AuthoringDialog title="Question templates" onClose={()=>setStarterOpen(false)}><div className="ql-tools"><LayoutPicker scope={scope} onChoose={setStarter}/><div className="ql-form-layout"><div className="ql-tools"><StarterControls value={starter} onChange={setStarter}/><details><summary>Section layout</summary><SectionControls value={starter.section} onChange={bodyLayout=>setStarter({...starter,section:bodyLayout})}/></details>{!bank&&<label className="ql-check"><input type="checkbox" checked={combined} onChange={e=>setCombined(e.target.checked)}/>Add a separate essay section</label>}{combined&&<label>Essay questions<input type="number" min={1} max={30} value={essayCount} onChange={e=>setEssayCount(Math.max(1,Math.min(30,Math.round(Number(e.target.value)||1))))}/></label>}</div><div className="ql-preview-scroll"><QuestionSample design={starter}/></div></div><footer><button type="button" onClick={()=>setStarterOpen(false)}>Cancel</button><button type="button" className="ql-primary" disabled={!access||count+starter.count+(combined?essayCount:0)>MAX_QUESTIONS} onClick={insertStarter}>Insert {starter.count+(combined?essayCount:0)} questions</button></footer>{message&&<small role="alert">{message}</small>}</div></AuthoringDialog>}
  {sectionLayoutOpen&&<AuthoringDialog title="Section layout" onClose={()=>setSectionLayoutOpen(false)}><div className="ql-tools"><strong>{section.title||"Current section"}</strong><SectionControls value={section.bodyLayout??DEFAULT_SECTION} onChange={bodyLayout=>updateSection(section.id,s=>({...s,bodyLayout}))}/><footer><button type="button" onClick={()=>setSectionLayoutOpen(false)}>Done</button></footer>{message&&<small role="alert">{message}</small>}</div></AuthoringDialog>}
  {answerOpen&&<AuthoringDialog title="Objective answer sheets" onClose={()=>setAnswerOpen(false)}><AnswerSheetTool scope={scope} relations={relations} group={group} value={value} periodId={periodId} layout={value.answerSheet??DEFAULT_ANSWER_SHEET} identity={{documentId:currentDocumentId,school,branch,subject:subjectName,exam:title,period:periodLabel,logo:branding.logo?.data,paper:/^\d+$/.test(value.layout?.paperCode??"")?value.layout?.paperCode:""}} onSave={answerSheet=>commit({...setRef.current,answerSheet})} onClose={()=>setAnswerOpen(false)}/></AuthoringDialog>}

  {pasteOpen&&<AuthoringDialog title="Import and review questions" onClose={()=>{if(window.confirm("Close this review and discard unapplied questions?"))closePaste();}}><QuestionPastePanel destination={section.title||"Current section"} existing={value} destinationSectionId={section.id} onClose={closePaste} onApply={applyPaste}/>{message&&<div className="question-status" role="alert">{message}</div>}</AuthoringDialog>}
  {reuseOpen&&<AuthoringDialog title="Copy questions" onClose={closeReuse}><QuestionBankPanel scope={scope} group={group} relations={relations} currentDocumentId={currentDocumentId} value={value} sectionId={section.id} onClose={closeReuse} onApply={applyBank}/>{message&&<div className="question-status" role="alert">{message}</div>}</AuthoringDialog>}
  {organizeOpen&&<AuthoringDialog title="Organize paper" onClose={closeOrganizer}><QuestionOrganizer value={value} onChange={next=>{if(!commit(next))return false;const moved=next.sections.find(s=>s.questions.some(q=>q.id===questionId));if(moved)setSectionId(moved.id);return true;}} onClose={closeOrganizer}/></AuthoringDialog>}
  <div>
  <RibbonSlot tab="content" label="Question paper">  <div className="question-toolbar">
   <strong>{count} {count===1?"question":"questions"} · {questionSetMarks(value)} marks</strong>
   {!bank&&<label className="question-duration">Minutes<input type="number" min="1" max="1440" step="1" value={value.durationMinutes??""} placeholder="Optional" onChange={e=>{const v=e.target.value;commit({...setRef.current,durationMinutes:v===""?null:Number(v)});}}/></label>}
   <button type="button" className={activeField==="instructions"?"question-selected":""} onClick={()=>selectSection(section.id,"instructions")}>Instructions</button>
   <button type="button" onClick={()=>setStarterOpen(true)} disabled={!access||count>=MAX_QUESTIONS}>Question templates</button><button type="button" onClick={()=>addQuestion()} disabled={!access||count>=MAX_QUESTIONS}>+ Question</button>
   <button type="button" onClick={addSection} disabled={!access||value.sections.length>=MAX_SECTIONS}>+ Section</button>
   <button type="button" className={reuseOpen?"question-selected":""} aria-expanded={reuseOpen} onClick={()=>openReview("reuse")}>Copy questions</button>
   <button type="button" disabled={!access||!count} onClick={()=>openReview("organize")}>Organize</button>
   <button type="button" disabled={!access||count>=MAX_QUESTIONS} onClick={()=>openReview("paste")}>Import / paste questions</button>
  </div></RibbonSlot>
  <RibbonSlot tab="content" label="Question layout"><button type="button" onClick={()=>setSectionLayoutOpen(true)}>Section layout</button>{!bank&&<button type="button" onClick={()=>setAnswerOpen(true)}>Answer sheet</button>}</RibbonSlot><RibbonSlot tab="layout" label="Examination template" visible={!bank}>{!bank&&<button type="button" className={layoutOpen?"question-selected":""} aria-expanded={layoutOpen} onClick={()=>setLayoutOpen(true)}>Paper template</button>}</RibbonSlot>
  {layoutOpen&&!bank&&<AuthoringDialog title="Paper template" onClose={()=>setLayoutOpen(false)}><ExamLayoutEditor pageLayoutOverride={pageLayoutOverride} value={value.layout??DEFAULT_EXAM_LAYOUT} onChange={layout=>commit({...setRef.current,layout})} school={school} branch={branch} branding={branding} title={title}/></AuthoringDialog>}
  <RibbonSlot tab="view" label="Question authoring"><button type="button" aria-pressed={wholePaper} onClick={()=>{setWholePaper(true);if(question)setField("prompt");else setField("instructions");}}>Whole paper</button><button type="button" aria-pressed={!wholePaper} onClick={()=>setWholePaper(false)}>Focused question</button></RibbonSlot>
  {message&&<div className="question-status" role="status">{message}</div>}
  {!bank&&readiness&&count>0&&<small className="question-muted">{readiness} You can still save your work.</small>}
  <div className="question-layout">
   <aside className="question-list" aria-label="Sections and questions">
    <button type="button" className="question-outline-toggle" aria-expanded={outlineOpen} aria-controls="question-outline-items" onClick={()=>setOutlineOpen(v=>!v)}>{outlineOpen?"Hide sections and questions":"Sections and questions"} {outlineOpen?"▴":"▾"}</button>
    <div id="question-outline-items" className={"question-outline-items"+(outlineOpen?" is-open":"")}>
    {value.sections.map((s,i)=><section className="question-section" key={s.id}>
     <button type="button" className={"question-section-head"+(section.id===s.id?" question-selected":"")} onClick={()=>{selectSection(s.id,"sectionTitle",wholePaper);setOutlineOpen(false);}}><span>{s.title||"Section "+(i+1)}</span><small>{sectionAwardedMarks(s)} marks{!bank&&s.answerCount!=null?" · Answer "+s.answerCount:""}</small></button>
     {(s.bodyLayout?.start!=null?(number=s.bodyLayout.start-1,null):null)}{s.questions.map(q=><button type="button" className={"question-row"+(question?.id===q.id?" question-selected":"")} key={q.id} onClick={()=>{selectQuestion(s.id,q.id,true);setOutlineOpen(false);}}><span className="question-number">{sectionLabel(++number,s.bodyLayout)}</span><span><strong>{summary(q)}</strong><small>{QUESTION_LABELS[q.type]} · {q.marks}{questionReadiness(q)?" · Draft":""}</small></span></button>)}
    </section>)}
    </div>
    {quickAdd}
    <small className="question-key-hint">Ctrl / Cmd + Enter: next question</small>
   </aside>
   <section className={"question-detail"+(wholePaper?" is-whole-paper":"")}>
    {!wholePaper&&<strong className="author-field-heading">{question?QUESTION_LABELS[question.type]+" · "+question.marks+" marks":activeField==="instructions"?"Paper instructions":section.title||"Section details"}</strong>}
    <RibbonSlot tab="content" label="Selected item"><div className="question-toolbar">
     <strong>{question?QUESTION_LABELS[question.type]:activeField==="instructions"?"Paper instructions":section.title||"Section details"}</strong>
     {question?<><button type="button" aria-label="Move question up" disabled={section.questions[0]?.id===question.id} onClick={()=>updateSection(section.id,s=>({...s,questions:moveInList(s.questions,s.questions.findIndex(q=>q.id===question.id),-1)}))}>↑</button><button type="button" aria-label="Move question down" disabled={section.questions[section.questions.length-1]?.id===question.id} onClick={()=>updateSection(section.id,s=>({...s,questions:moveInList(s.questions,s.questions.findIndex(q=>q.id===question.id),1)}))}>↓</button><button type="button" disabled={count>=MAX_QUESTIONS} onClick={duplicateQuestion}>Duplicate</button><button type="button" onClick={removeQuestion}>Delete</button></>:activeField!=="instructions"&&<><button type="button" aria-label="Move section up" disabled={value.sections[0].id===section.id} onClick={()=>commit({...setRef.current,sections:moveInList(setRef.current.sections,setRef.current.sections.findIndex(s=>s.id===section.id),-1)})}>↑</button><button type="button" aria-label="Move section down" disabled={value.sections[value.sections.length-1].id===section.id} onClick={()=>commit({...setRef.current,sections:moveInList(setRef.current.sections,setRef.current.sections.findIndex(s=>s.id===section.id),1)})}>↓</button><button type="button" disabled={value.sections.length===1} onClick={removeSection}>Delete section</button></>}
    </div></RibbonSlot>
    {wholePaper?<><RibbonSlot tab="content" label="Selected settings">{question?<><button type="button" onClick={()=>setSettingsOpen("question")}>Question settings</button><button type="button" onClick={()=>setSettingsOpen("marking")}>Marking scheme</button></>:<button type="button" onClick={()=>setSettingsOpen("section")}>Section settings</button>}</RibbonSlot>
     <DocumentPaperCanvas><div className="question-continuous-paper" onKeyDownCapture={e=>{if(e.currentTarget.contains(e.target as Node)&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key==="Enter"&&!e.nativeEvent.isComposing&&!modalOpen&&access&&count<MAX_QUESTIONS){e.preventDefault();e.stopPropagation();addQuestion();}}}>
      <DocumentPaperHeading/>{!ribbon?.hasPublication&&<div ref={setFieldTitleHost} className="rich-paper-title"/>}
      {ribbon?.paperWatermark&&<img className="rich-paper-watermark" src={ribbon.paperWatermark} alt="" aria-hidden="true"/>}
      <div className="continuous-instructions">{activeField==="instructions"?plainField():<button type="button" className="question-paper-text" onClick={()=>selectSection(section.id,"instructions",true)}>{value.instructions||<span className="question-placeholder">General instructions (optional)</span>}</button>}</div>
      {value.sections.map((s,i)=><section key={s.id} className="continuous-section" id={"paper-section-"+s.id} aria-label={s.title||"Section "+(i+1)}>
       <div className="continuous-section-heading">{section.id===s.id&&activeField==="sectionTitle"?plainField():<button type="button" className="question-paper-text section-title-text" onClick={()=>selectSection(s.id,"sectionTitle",true)}>{s.title||<span className="question-placeholder">Section {i+1}</span>}</button>}{s.answerCount!=null&&<small>Answer {s.answerCount}</small>}</div>
       <div>{section.id===s.id&&activeField==="sectionInstructions"?plainField():<button type="button" className="question-paper-text" onClick={()=>selectSection(s.id,"sectionInstructions",true)}>{s.instructions||<span className="question-placeholder">Section instructions (optional)</span>}</button>}</div>
       {(s.bodyLayout?.start!=null?(paperNumber=s.bodyLayout.start-1,null):null)}
       {(()=>{const cfg=s.bodyLayout;const renderQ=(q:Question)=>{const selected=question?.id===q.id;const n=++paperNumber;return <article style={s.bodyLayout?{breakInside:s.bodyLayout.keepTogether?"avoid":"auto",marginBottom:s.bodyLayout.questionGap+"pt"}:undefined} className={"continuous-question"+(selected?" is-selected":"")} id={"question-paper-"+q.id} key={q.id}>
        <span className="continuous-number">{sectionLabel(n,s.bodyLayout)}</span><div className="continuous-question-main">
         {selected&&activeField==="prompt"?promptField(q,true):<QuestionPromptPreview value={q.prompt} onActivate={focus=>selectQuestion(s.id,q.id,focus)}/>}
         {choicesFor(q).length>0&&<div className="continuous-choices" style={s.bodyLayout?{gridTemplateColumns:`repeat(${optionColumns(s.bodyLayout,choicesFor(q).length)},minmax(0,1fr))`,gap:s.bodyLayout.choiceGap+"pt"}:undefined}>{choicesFor(q).map((v,j)=><div key={j} className="continuous-choice"><span>{optionLabel(j)}.</span>{q.type==="multiple_choice"?(selected&&activeField==="option"&&selectedOption===j?plainField():<button type="button" className="question-paper-text" onClick={()=>{setSectionId(s.id);setQuestionId(q.id);setOption(j);setField("option");setFocusRequest(undefined);focusPlain(v);}}>{v||<span className="question-placeholder">Option {optionLabel(j)}</span>}</button>):<span>{v}</span>}</div>)}</div>}
         {/* Teacher-only data intentionally never appears on the candidate writing surface. */}
        </div><button type="button" className="continuous-marks" aria-label={"Settings for question "+n} onClick={()=>{if(!selected)selectQuestion(s.id,q.id);setSettingsOpen("question");}}>{s.bodyLayout&&!s.bodyLayout.showMarks?"⚙":q.marks+" "+(q.marks===1?"mark":"marks")+" ⚙"}</button>
       </article>;};
        if(cfg?.columns===2&&cfg.firstWidth!==50){const cut=Math.ceil(s.questions.length*cfg.firstWidth/100);return <div style={{display:"grid",gridTemplateColumns:sectionWidths(cfg).map(w=>w+"fr").join(" "),gap:cfg.gap+"mm",position:"relative",fontSize:cfg.fontSize+"pt"}}>{cfg.divider!=="none"&&<span aria-hidden="true" style={{position:"absolute",top:0,bottom:0,left:`calc(${cfg.firstWidth}% + ${(.5-cfg.firstWidth/100)*cfg.gap}mm)`,borderLeft:`${cfg.dividerWidth}pt ${cfg.divider} ${cfg.dividerColor}`}}/>}<div>{s.questions.slice(0,cut).map(renderQ)}</div><div>{s.questions.slice(cut).map(renderQ)}</div></div>;}
        return <div className="continuous-section-questions" style={cfg?{columnCount:cfg.columns,columnGap:cfg.gap+"mm",columnRule:cfg.divider==="none"?"none":cfg.dividerWidth+"pt "+cfg.divider+" "+cfg.dividerColor,fontSize:cfg.fontSize+"pt"}:undefined}>{s.questions.map(renderQ)}</div>;
       })()}
       <button className="continuous-add" type="button" disabled={!access||count>=MAX_QUESTIONS} onClick={()=>addQuestion({...emptyQuestion(id(),newType),...(newType==="multiple_choice"&&s.bodyLayout?{options:Array(s.questions.find(q=>q.type==="multiple_choice")?.options.length??4).fill("")}:{})},s.id,null)}>+ Question</button>
      </section>)}
      <button className="continuous-add" type="button" disabled={!access||value.sections.length>=MAX_SECTIONS} onClick={addSection}>+ Section</button>
     <DocumentPaperFooter/></div></DocumentPaperCanvas>
     {settingsOpen&&<AuthoringDialog title={settingsOpen==="marking"?"Marking scheme":settingsOpen==="question"?"Question settings":"Section settings"} onClose={()=>setSettingsOpen(null)}>
      {settingsOpen==="question"&&question?<><div className="question-meta"><label>Question type<select value={question.type} onChange={e=>{const next=e.target.value as QuestionType;if(question.type==="multiple_choice"&&question.options.some(v=>v.trim())&&!window.confirm("Changing the type will remove the existing choices. Continue?"))return;if(updateQuestion(q=>changeQuestionType(q,next)))setField("prompt");}}>{QUESTION_TYPES.map(t=><option key={t} value={t}>{QUESTION_LABELS[t]}</option>)}</select></label><label>Marks<input type="number" min={0} max={1000} step=".25" value={question.marks} onChange={e=>updateQuestion(q=>({...q,marks:Number(e.target.value)}))}/></label>{value.sections.length>1&&<label>Section<select value={section.id} onChange={e=>moveQuestionTo(e.target.value)}>{value.sections.map((s,i)=><option key={s.id} value={s.id}>{s.title||"Section "+(i+1)}</option>)}</select></label>}</div>
       <label>Topic<input value={question.topic} maxLength={120} onChange={e=>updateQuestion(q=>({...q,topic:e.target.value}))}/></label>
       {question.type==="multiple_choice"&&<div className="question-options">{question.options.map((v,i)=><div className="question-option" key={i}><label>Option {optionLabel(i)}<input maxLength={1000} value={v} onChange={e=>updateQuestion(q=>({...q,options:q.options.map((o,j)=>i===j?e.target.value:o)}))}/></label><button type="button" disabled={question.options.length<=2} aria-label={"Remove option "+optionLabel(i)} onClick={()=>updateQuestion(q=>({...q,options:q.options.filter((_,j)=>j!==i),correctIndex:q.correctIndex===i?null:q.correctIndex!==null&&q.correctIndex>i?q.correctIndex-1:q.correctIndex}))}>−</button></div>)}<button type="button" disabled={question.options.length>=6} onClick={()=>updateQuestion(q=>({...q,options:[...q.options,""]}))}>+ Option</button></div>}
       <button type="button" onClick={()=>setSettingsOpen("marking")}>Marking scheme</button>
      </>:settingsOpen==="marking"&&question?<><small className="question-muted">Teacher only. These answers will not appear on the student paper.</small>{choicesFor(question).length>0&&<label>Correct answer<select value={question.correctIndex??""} onChange={e=>updateQuestion(q=>({...q,correctIndex:e.target.value===""?null:Number(e.target.value)}))}><option value="">Not set</option>{choicesFor(question).map((v,i)=><option key={i} value={i}>{optionLabel(i)}. {v}</option>)}</select></label>}
       <label>Answer / marking notes<textarea rows={4} maxLength={4000} value={question.answer} onChange={e=>updateQuestion(q=>({...q,answer:e.target.value}))}/></label>
       <div className="question-toolbar"><strong>Marking criteria · {criterionTotal(rubric)} / {question.marks} marks</strong><button type="button" disabled={rubric.length>=20} onClick={()=>updateQuestion(q=>({...q,rubric:[...(q.rubric??[]),{id:id(),description:"",marks:0}]}))}>+ Criterion</button></div>
       {rubric.map((r,i)=><div className="question-option" key={r.id}><label>Criterion {i+1}<textarea value={r.description} maxLength={2000} rows={2} onChange={e=>updateQuestion(q=>({...q,rubric:(q.rubric??[]).map(c=>c.id===r.id?{...c,description:e.target.value}:c)}))}/></label><label className="criterion-marks">Marks<input type="number" min={0} max={1000} step=".25" value={r.marks} onChange={e=>updateQuestion(q=>({...q,rubric:(q.rubric??[]).map(c=>c.id===r.id?{...c,marks:Number(e.target.value)}:c)}))}/></label><button type="button" aria-label={"Delete criterion "+(i+1)} onClick={()=>{if(!r.description||window.confirm("Delete this criterion?"))updateQuestion(q=>({...q,rubric:(q.rubric??[]).filter(c=>c.id!==r.id)}));}}>Delete</button></div>)}
       {rubric.length>0&&criterionTotal(rubric)!==question.marks&&<small className="question-muted">Allocate the question's marks across its criteria before exporting.</small>}
      </>:<><label>Section title<input maxLength={160} value={section.title} onChange={e=>updateSection(section.id,s=>({...s,title:e.target.value}))}/></label><label>Section instructions<textarea maxLength={2000} rows={3} value={section.instructions} onChange={e=>updateSection(section.id,s=>({...s,instructions:e.target.value}))}/></label>{!bank&&<label>Questions to answer<input type="number" min={1} max={100} step={1} placeholder="All questions" value={section.answerCount??""} onChange={e=>updateSection(section.id,s=>({...s,answerCount:e.target.value===""?null:Number(e.target.value)}))}/></label>}<small className="question-muted">{optionalSectionIssue(section)||"Leave blank to require every question."}</small></>}
      {message&&<div className="question-status" role="alert">{message}</div>}<footer><button type="button" className="docs-primary" onClick={()=>setSettingsOpen(null)}>Done</button></footer>
     </AuthoringDialog>}
    </>:<>
    {question?<><RibbonSlot tab="content" label="Question properties"><div className="question-meta">
     <label>Question type<select value={question.type} onChange={e=>{const next=e.target.value as QuestionType;if(question.type==="multiple_choice"&&question.options.some(v=>v.trim())&&!window.confirm("Changing the type will remove the existing choices. Continue?"))return;if(updateQuestion(q=>changeQuestionType(q,next))){setField("prompt");setOption(0);}}}>{QUESTION_TYPES.map(t=><option key={t} value={t}>{QUESTION_LABELS[t]}</option>)}</select></label>
     <label>Marks<input type="number" min={0} max={1000} step=".25" value={question.marks} onChange={e=>updateQuestion(q=>({...q,marks:Number(e.target.value)}))}/></label>
     {value.sections.length>1&&<label>Section<select value={section.id} onChange={e=>moveQuestionTo(e.target.value)}>{value.sections.map((s,i)=><option value={s.id} key={s.id}>{s.title||"Section "+(i+1)}</option>)}</select></label>}
    </div></RibbonSlot>
    <RibbonSlot tab="content" label="Edit selected question"><div className="question-toolbar question-fields"><button type="button" className={activeField==="prompt"?"question-selected":""} onClick={()=>setField("prompt")}>Question</button><button type="button" className={activeField==="topic"?"question-selected":""} onClick={()=>setField("topic")}>Topic</button><button type="button" className={activeField==="answer"||activeField==="criterion"?"question-selected":""} onClick={()=>setField("answer")}>Marking scheme</button></div></RibbonSlot>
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
    {question&&activeField==="prompt"?<RichDocumentEditor fragment focusRequest={focusRequest} key={question.id} reuseContext={{scope,group,relations,currentDocumentId}} {...sharedWak} body={richPlainText(question.prompt)} content={question.prompt} bodyLabel="Question" onContentChange={prompt=>updateQuestion(q=>({...q,prompt}))}/>:<DocumentPaperCanvas fragment><div className={ribbon?"rich-layout rich-paper-surface rich-paper-fragment question-paper-field":undefined}>{ribbon&&<><div className="rich-paper-title" ref={setFieldTitleHost}/>{ribbon.paperWatermark&&<img className="rich-paper-watermark" aria-hidden="true" alt="" src={ribbon.paperWatermark}/>}<strong className="question-paper-field-label">{label}</strong></>}<WakDocumentEditor paperBody={!!ribbon} paperTitleHost={ribbon?fieldTitleHost:undefined} {...sharedWak} body={text} bodyLabel={label} bodyIdentity={[section.id,question?.id??"",activeField,selectedOption,selectedCriterion].join(":")} bodyMaxLength={max} bodyRows={activeField==="answer"||activeField==="instructions"||activeField==="sectionInstructions"?6:3} onBodyChange={updateText}/></div></DocumentPaperCanvas>}
    </>}
   </section>
  </div>
  </div>
 </div>;
}
const css=`
.docs-page-open .question-detail.is-whole-paper{background:transparent;border:0;padding:0}
@media(min-width:821px){.question-outline-items{max-height:calc(100dvh - 350px);min-height:90px;overflow:auto}.question-add{position:relative;z-index:1}}
@media(max-width:820px){.question-outline-items:not(.is-open)+.question-add>button:nth-child(n+3){display:none}}

.question-key-hint{font-size:10px;color:var(--muted,#64748b);display:block;margin-top:6px}
.question-continuous-paper{position:relative;isolation:isolate;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;background:var(--rich-paper-color,#fff);color:var(--rich-paper-ink,#18212d);border:1px solid #cdd2db;border-radius:2px;padding:var(--rich-paper-top,8%) var(--rich-paper-right,8%) var(--rich-paper-bottom,8%) var(--rich-paper-left,8%);min-height:var(--rich-paper-height,297mm);width:100%;max-width:var(--rich-paper-width,210mm);margin:0 auto;font:14px/1.5 Arial,"Noto Sans",sans-serif;overflow-wrap:anywhere}
.question-continuous-paper>*:not(.rich-paper-watermark){position:relative;z-index:1;min-width:0}
.question-continuous-paper>.rich-paper-title{margin-bottom:8px}
.question-continuous-paper .rich-paper-title input{box-sizing:border-box;width:100%;font-size:20px!important;font-weight:700;text-align:center;color:var(--rich-paper-ink,#18212d)!important;background:transparent!important;border:0!important;border-radius:0!important;border-bottom:1px solid #d4d9df!important;padding:4px 2px 9px!important}
.question-continuous-paper .wak-sr-only{position:absolute!important;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.question-continuous-paper .wak-paper-body-field{display:block;margin:0!important}
.question-continuous-paper .wak-paper-body-field textarea{box-sizing:border-box;width:100%;font:inherit;color:var(--rich-paper-ink,#18212d)!important;background:transparent!important;border:1px solid transparent!important;resize:none;min-height:32px;line-height:1.5;padding:4px!important}
.question-continuous-paper .wak-paper-body-field textarea:focus{border-color:var(--primary-color,#8a38cb)!important;outline:none}
.question-continuous-paper .rich-paper-watermark{position:absolute;width:56%;max-height:56%;object-fit:contain;top:50%;left:50%;transform:translate(-50%,-50%);opacity:.065;pointer-events:none;z-index:0}
.question-editor .question-continuous-paper .question-paper-text,.question-editor .question-continuous-paper .continuous-marks,.question-editor .question-continuous-paper .continuous-add{color:var(--rich-paper-ink,#18212d);border:1px solid transparent;background:transparent;text-align:left;font:inherit;border-radius:3px;padding:4px;white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}
.question-editor .question-continuous-paper .question-paper-text{width:100%;cursor:text}
.question-editor .question-continuous-paper :is(.question-paper-text,.continuous-marks,.continuous-add,.question-prompt-block):is(:hover,:focus-visible){border-color:var(--primary-color,#8a38cb);outline:none}
.continuous-section{display:grid;gap:4px;min-width:0}.continuous-section-heading{display:flex;align-items:center;gap:5px;border-bottom:1px solid #d4d9df}.continuous-section-heading .section-title-text{font-weight:700!important}.continuous-section-heading small{white-space:nowrap;color:#64748b}
.continuous-question{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:5px;align-items:start;min-width:0;scroll-margin-top:120px;padding:5px 0}.continuous-number{padding-top:5px}.continuous-question-main{min-width:0}
.question-editor .continuous-marks{font-size:11px!important;color:#64748b!important;white-space:nowrap}.question-editor .continuous-add{justify-self:start;color:#64748b!important;border:1px dashed #cbd5e1!important;font-size:12px!important;min-height:30px}
.continuous-choices{display:grid;gap:1px}.continuous-choice{display:grid;grid-template-columns:auto minmax(0,1fr);gap:3px;align-items:baseline}.question-placeholder{color:#8993a0;font-style:italic}
.question-prompt-block{border:1px solid transparent;border-radius:3px;white-space:pre-wrap;overflow-wrap:anywhere;cursor:text;padding:5px 4px;min-height:25px}.question-prompt-heading1{font-size:20px;font-weight:bold}.question-prompt-heading2{font-size:17px;font-weight:bold}.question-prompt-heading3{font-size:15px;font-weight:bold}.question-prompt-block table{width:100%;table-layout:fixed;border-collapse:collapse}.question-prompt-block :is(th,td){border:1px solid #aeb5be;padding:5px}.question-prompt-block th{background:#eceff3}.question-prompt-block figure{margin:0;text-align:center}.question-prompt-block img{max-width:100%;display:block;margin:auto}.question-fraction{display:inline-grid;text-align:center}.question-fraction>span:first-child{border-bottom:1px solid currentColor}
@media(max-width:820px){.question-add{grid-template-columns:minmax(0,1fr) auto!important}.question-key-hint{display:none}.question-continuous-paper{font-size:16px}.continuous-question{grid-template-columns:auto minmax(0,1fr)}.continuous-marks{grid-column:2;justify-self:end}.question-continuous-paper .wak-paper-body-field textarea{font-size:16px!important}}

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

.question-paper-field{position:relative;isolation:isolate;display:flex;flex-direction:column;box-sizing:border-box;gap:10px;background:var(--rich-paper-color,#fff);color:var(--rich-paper-ink,#18212d);border:1px solid #cdd2db;border-radius:2px;padding:24px;max-width:210mm;margin:0 auto;min-height:300px;width:100%}
.question-paper-field>.rich-paper-title,.question-paper-field-label,.question-paper-field>.wak-editor{position:relative;z-index:1}
.question-paper-field .rich-paper-watermark{position:absolute;width:56%;max-height:56%;object-fit:contain;top:50%;left:50%;transform:translate(-50%,-50%);opacity:.065;pointer-events:none;z-index:0}
.question-paper-field-label{font-size:12px;margin:0;color:#475569}
.question-paper-field .wak-paper-title-field{margin:0!important;display:block}
.question-paper-field .wak-paper-title-field input{width:100%;font-size:20px!important;font-weight:700;color:var(--rich-paper-ink,#18212d)!important;background:transparent!important;text-align:center;border:0!important;border-bottom:1px solid #d4d9df!important;border-radius:0!important;padding:4px 2px 9px!important}
.question-paper-field .wak-paper-body-field textarea{display:block;width:100%;box-sizing:border-box;color:var(--rich-paper-ink,#18212d)!important;background:transparent!important;resize:none;overflow:hidden;border:1px solid transparent!important;min-height:36px;font:14px/1.5 Arial,"Noto Sans",sans-serif}
.question-paper-field .wak-paper-body-field textarea:focus{border-color:var(--primary-color,#8a38cb)!important}
@media(max-width:759px){.question-paper-field{padding:12px 8px;min-height:250px}.question-paper-field .wak-paper-body-field textarea{font-size:16px!important}}
`;
