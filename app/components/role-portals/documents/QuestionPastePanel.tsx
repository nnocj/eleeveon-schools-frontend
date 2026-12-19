"use client";
import React,{useMemo,useState} from "react";
import QuestionFileImportPanel from "./QuestionFileImportPanel";
import QuestionPdfImportPanel from "./QuestionPdfImportPanel";
import QuestionImportComparison from "./QuestionImportComparison";
import {analyseImportReview,bulkEditImport,pendingMatchedRows,restoreImportRow,type BulkImportEdit,type ImportApproval} from "../../../lib/documents/question-import-review";
import {QUESTION_TYPES,QUESTION_LABELS,MAX_QUESTIONS,optionLabel,type QuestionType,type QuestionSet} from "../../../lib/documents/question-set";
import {recognizeQuestionPaste,validPasteMark,MAX_PASTE_CHARACTERS,type PasteResult,type PasteQuestion,type PasteSection,type PasteMode} from "../../../lib/documents/question-paste";

type Props={destination:string;existing:QuestionSet;destinationSectionId:string;onClose:()=>void;onApply:(sections:PasteSection[],selected:ReadonlySet<string>,mode:PasteMode,approval:ImportApproval)=>boolean};
type ReviewFilter="all"|"selected"|"attention"|"matches";
export default function QuestionPastePanel({destination,existing,destinationSectionId,onClose,onApply}:Props){
 const [sourceKind,setSourceKind]=useState<"paste"|"file"|"pdf">("paste");
 const [raw,setRaw]=useState(""),[result,setResult]=useState<PasteResult|null>(null),[original,setOriginal]=useState<PasteResult|null>(null),[selection,setSelection]=useState<Set<string>>(new Set()),[active,setActive]=useState(""),[mode,setMode]=useState<PasteMode>("current_section"),[confirmation,setConfirmation]=useState(""),[dirty,setDirty]=useState(false),[sourceOpen,setSourceOpen]=useState(true),[defaultMarks,setDefaultMarks]=useState("1"),[error,setError]=useState("");
 const [approvals,setApprovals]=useState<Map<string,string>>(new Map()),[filter,setFilter]=useState<ReviewFilter>("all"),[search,setSearch]=useState(""),[bulkTopic,setBulkTopic]=useState(""),[bulkType,setBulkType]=useState<QuestionType>("short_answer"),[bulkUndo,setBulkUndo]=useState<PasteResult|null>(null),[bulkMessage,setBulkMessage]=useState("");
 const rows=useMemo(()=>result?.sections.flatMap(s=>s.questions)??[],[result]);
 const analysis=useMemo(()=>result?analyseImportReview(existing,result.sections,selection,mode,destinationSectionId):null,[existing,result,selection,mode,destinationSectionId]);
 const pending=useMemo(()=>new Set(analysis?pendingMatchedRows(analysis,approvals):[]),[analysis,approvals]);
 const chosen=rows.filter(q=>selection.has(q.id));
 const invalid=analysis?.invalidCount??0,missing=analysis?.missingMarks??0,room=MAX_QUESTIONS-existing.sections.reduce((n,s)=>n+s.questions.length,0);
 const ack=!!analysis&&confirmation===analysis.confirmationToken;
 function setAck(value:boolean){setConfirmation(value&&analysis?analysis.confirmationToken:"");}
 const visibleSections=(result?.sections??[]).map(s=>({...s,questions:s.questions.filter(q=>{
  const entry=analysis?.rows.get(q.id);
  const matchesFilter=filter==="all"||filter==="selected"&&selection.has(q.id)||filter==="matches"&&!!entry?.matches.length||filter==="attention"&&(!!entry?.issue||!!entry?.advisories.length||pending.has(q.id)||q.warnings.length>0);
  return matchesFilter&&[q.prompt,q.topic??"",q.sourceNumber??"",s.title].join(" ").toLowerCase().includes(search.trim().toLowerCase());
 })})).filter(s=>s.questions.length>0);
 const visible=visibleSections.flatMap(s=>s.questions),activeId=visible.some(q=>q.id===active)?active:visible[0]?.id??"";
 const section=result?.sections.find(s=>s.questions.some(q=>q.id===activeId)),row=section?.questions.find(q=>q.id===activeId),rowReview=row?analysis?.rows.get(row.id):undefined;
 function acceptReview(next:PasteResult){
  if(result&&!window.confirm("Replace the current review with a fresh review of this source?"))return;
  const found=next.sections.flatMap(s=>s.questions);setResult(next);setOriginal(next);setSelection(new Set(found.map(q=>q.id)));setActive(found[0]?.id??"");setMode(next.sections.some(s=>s.title||s.instructions)?"new_sections":"current_section");setDirty(false);setAck(false);setError("");setSourceOpen(!found.length);setApprovals(new Map());setFilter("all");setSearch("");setBulkUndo(null);setBulkMessage("");
 }
 function recognise(){try{acceptReview(recognizeQuestionPaste(raw));}catch(e){setError(e instanceof Error?e.message:"Could not recognise questions.");}}
 function switchSource(next:"paste"|"file"|"pdf"){
  if(sourceKind===next)return;
  if((result||sourceKind!=="paste"||raw.trim())&&!window.confirm("Switch sources and discard the current unapplied review?"))return;
  setSourceKind(next);setResult(null);setOriginal(null);setSelection(new Set());setActive("");setAck(false);setDirty(false);setError("");setSourceOpen(true);setRaw("");setApprovals(new Map());setBulkUndo(null);setBulkMessage("");setFilter("all");setSearch("");
 }
 function sourceChanged(){setDirty(!!result);setAck(false);setError("");}
 function changed(){setAck(false);setError("");setBulkUndo(null);setBulkMessage("");}
 function editRow(change:(q:PasteQuestion)=>PasteQuestion){
  setResult(current=>current?{...current,sections:current.sections.map(s=>({...s,questions:s.questions.map(q=>q.id===activeId?change(q):q)}))}:current);changed();
 }
 function editSection(change:(s:PasteSection)=>PasteSection){setResult(current=>current?{...current,sections:current.sections.map(s=>s.id===section?.id?change(s):s)}:current);changed();}
 function select(id:string,checked:boolean){setSelection(old=>{const next=new Set(old);if(checked)next.add(id);else next.delete(id);return next;});setAck(false);}
 function changeType(type:QuestionType){
  if(!row||type===row.type)return;
  if((row.options.some(o=>o.trim())||row.correctIndex!==null)&&!window.confirm("Changing the question type removes the recognised choices or correct choice. Continue?"))return;
  editRow(q=>({...q,type,options:type==="multiple_choice"?["",""]:[],sourceLabels:[],correctIndex:null}));
 }
 function runBulk(operation:BulkImportEdit){
  if(!result||!selection.size)return;
  try{const next=bulkEditImport(result,selection,operation);if(next.changed){setBulkUndo(result);setResult(next.result);setAck(false);}setBulkMessage(next.changed+" changed · "+next.skipped+" unchanged or skipped");setError("");}
  catch(e){setError(e instanceof Error?e.message:"Could not edit the selected questions.");}
 }
 function applyDefault(missingOnly=true){
  const n=defaultMarks.trim()===""?null:Number(defaultMarks);
  if(!validPasteMark(n)){setError("Enter marks from 0 to 1000 in quarter-mark increments.");return;}
  if(!missingOnly&&!window.confirm("Replace marks for all "+chosen.length+" selected incoming questions?"))return;
  runBulk({kind:"marks",marks:n,missingOnly});
 }
 function restoreRow(){if(!row||!result||!original||!window.confirm("Restore the imported values for this question? Other rows stay unchanged."))return;try{setResult(restoreImportRow(result,original,row.id));changed();}catch(e){setError(e instanceof Error?e.message:"Could not restore question.");}}
 function keepMatch(keep:boolean){
  if(!row||!rowReview?.approvalToken)return;
  const token=rowReview.approvalToken,id=row.id;
  setApprovals(old=>{const next=new Map(old);if(keep)next.set(id,token);else next.delete(id);return next;});setAck(false);
 }
 function excludeIdentical(){
  const exclude=analysis?.identicalExclusions;if(!exclude?.size)return;
  if(!window.confirm("Deselect "+exclude.size+" incoming questions with only identical applicable matches? You can select them again."))return;
  setSelection(old=>new Set([...old].filter(id=>!exclude.has(id))));setAck(false);setBulkMessage(exclude.size+" identical matches excluded from the selection. No source rows were deleted.");
 }
 function openOther(id:string){setFilter("all");setSearch("");setActive(id);}
 function close(){if((raw.trim()||result||sourceKind!=="paste")&&!window.confirm("Discard this unapplied question review? Your existing document stays unchanged."))return;onClose();}
 const canApply=!!result&&!dirty&&ack&&chosen.length>0&&chosen.length<=room&&!invalid&&!pending.size&&!analysis?.aggregateError&&!!analysis?.preview;
 return <section className="paste-panel" aria-label="Import and review questions">
  <style>{css}</style>
  <div className="question-toolbar"><strong>Import questions</strong><button type="button" onClick={close}>Close review</button></div>
  <small className="question-muted">Paste questions or import a file. Nothing is added until you review and insert it.</small>
  <div className="question-toolbar"><button type="button" className={sourceKind==="paste"?"question-selected":""} aria-pressed={sourceKind==="paste"} onClick={()=>switchSource("paste")}>Paste text</button><button type="button" className={sourceKind==="file"?"question-selected":""} aria-pressed={sourceKind==="file"} onClick={()=>switchSource("file")}>Import file</button><button type="button" className={sourceKind==="pdf"?"question-selected":""} aria-pressed={sourceKind==="pdf"} onClick={()=>switchSource("pdf")}>PDF &amp; scans</button></div>
  <div className="question-toolbar"><button type="button" aria-expanded={sourceOpen} onClick={()=>setSourceOpen(v=>!v)}>{sourceOpen?"Hide source":"Show source"}</button>{dirty&&<small role="status">Source changed. Review again before inserting.</small>}</div>
  {sourceKind==="paste"&&sourceOpen&&<label>Original text<textarea rows={7} value={raw} placeholder={"Section A: Multiple choice\n1. Which is a storage device? (2 marks)\nA. Monitor\nB. Flash drive\nAnswer: B"} onChange={e=>{setRaw(e.target.value);setDirty(!!result);setAck(false);setError("");}}/></label>}
  {sourceKind==="paste"&&<div className="question-toolbar"><button type="button" disabled={!raw.trim()||raw.length>MAX_PASTE_CHARACTERS} onClick={recognise}>{result?"Recognise again":"Recognise questions"}</button>{raw.length>MAX_PASTE_CHARACTERS&&<small role="alert">Paste up to 64,000 characters at a time. Split this text into batches; the original has not been truncated.</small>}</div>}
  {sourceKind==="file"&&<div hidden={!sourceOpen} style={!sourceOpen?{display:"none"}:undefined}><QuestionFileImportPanel onChanged={sourceChanged} onReview={acceptReview}/></div>}
  {sourceKind==="pdf"&&<div hidden={!sourceOpen} style={!sourceOpen?{display:"none"}:undefined}><QuestionPdfImportPanel onChanged={sourceChanged} onReview={acceptReview}/></div>}
  {result&&<small className="question-muted">{rows.length} recognised · {chosen.length} selected · {room} places available</small>}
  {error&&<div role="alert" className="question-status">{error}</div>}
  {result&&<>
   {!rows.length&&<p>No questions recognised. Check numbering, the selected source or the column mapping and try again.</p>}
   {!!result.unassigned.length&&<details className="paste-issues"><summary>{result.unassigned.length} unassigned text {result.unassigned.length===1?"item":"items"} — review before inserting</summary><div className="paste-issue-list">{result.unassigned.map((v,i)=><article key={i}><small>{v.line>0?"Source row/line "+v.line+": ":"Source note: "}{v.reason}</small><div>{v.text}</div></article>)}</div><small>These items will not be inserted automatically. Copy needed text into the appropriate question or teacher notes.</small></details>}
   {!!rows.length&&<>
    <div className="question-toolbar"><button type="button" onClick={()=>{setSelection(new Set(rows.map(q=>q.id)));setAck(false);}}>Select all</button><button type="button" onClick={()=>{setSelection(new Set());setAck(false);}}>Clear selection</button><label className="paste-destination">Insert into<select value={mode} onChange={e=>{setMode(e.target.value as PasteMode);setAck(false);}}><option value="current_section">{destination}</option><option value="new_sections">Recognised sections (append separately)</option></select></label></div>
    {mode==="current_section"&&result.sections.some(s=>s.title||s.instructions)&&<small className="question-muted">Only question rows will be appended to the current section. Source section titles and instructions will not be copied in this mode.</small>}
    <div className="import-review-summary">
     <small>{invalid} selected with validation issues · {pending.size} awaiting match decisions · {analysis?.missingAnswers??0} without answer keys/notes</small>
     <div className="question-toolbar">{pending.size>0&&<button type="button" onClick={()=>openOther([...pending][0])}>Review next match</button>}{invalid>0&&<button type="button" onClick={()=>{const first=chosen.find(q=>analysis?.rows.get(q.id)?.issue);if(first)openOther(first.id);}}>Review next invalid question</button>}</div>
     {!!analysis?.identicalExclusions.size&&<button type="button" onClick={excludeIdentical}>Exclude {analysis.identicalExclusions.size} identical matches</button>}
     {analysis?.aggregateError&&<div className="question-status" role="status">{analysis.aggregateError}</div>}
     {analysis?.notices.map((notice,i)=><small className="question-muted" key={i}>{notice}</small>)}
     {analysis?.preview&&<small className="question-muted">After insertion: {analysis.preview.questions} questions · {analysis.preview.sections} sections · {analysis.preview.marks} total marks</small>}
    </div>
    <details className="import-bulk"><summary>Bulk edit selected questions</summary>
     <div className="question-toolbar"><label className="paste-marks">Marks<input type="number" min="0" max="1000" step=".25" value={defaultMarks} onChange={e=>setDefaultMarks(e.target.value)}/></label><button type="button" disabled={!chosen.length} onClick={()=>applyDefault(false)}>Set all selected marks</button></div>
     <div className="question-toolbar"><label className="import-bulk-field">Topic<input value={bulkTopic} onChange={e=>setBulkTopic(e.target.value)}/></label><button type="button" disabled={!chosen.length} onClick={()=>{if(window.confirm("Replace the topic of all selected incoming questions?"))runBulk({kind:"topic",topic:bulkTopic});}}>Apply topic</button></div>
     <div className="question-toolbar"><label className="import-bulk-field">Open-response type<select value={bulkType} onChange={e=>setBulkType(e.target.value as QuestionType)}>{QUESTION_TYPES.filter(t=>t!=="multiple_choice"&&t!=="true_false").map(t=><option key={t} value={t}>{QUESTION_LABELS[t]}</option>)}</select></label><button type="button" disabled={!chosen.length} onClick={()=>runBulk({kind:"open_type",type:bulkType})}>Apply type</button></div>
     <small className="question-muted">Type changes skip multiple-choice and true/false questions. Existing choices and answer notes stay intact.</small>
     {bulkUndo&&<button type="button" onClick={()=>{setResult(bulkUndo);setBulkUndo(null);setAck(false);setBulkMessage("Last bulk edit undone.");}}>Undo last bulk edit</button>}
    </details>
    {bulkMessage&&<small className="question-muted" role="status">{bulkMessage}</small>}
    {missing>0&&<div className="question-toolbar"><label className="paste-marks">Missing marks<input type="number" min="0" max="1000" step=".25" value={defaultMarks} onChange={e=>setDefaultMarks(e.target.value)}/></label><button type="button" onClick={()=>applyDefault(true)}>Apply to {missing} selected missing marks</button></div>}
    <div className="question-toolbar import-review-filter"><input aria-label="Find imported questions" placeholder="Find question or topic" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Filter imported questions" value={filter} onChange={e=>setFilter(e.target.value as ReviewFilter)}><option value="all">All questions</option><option value="selected">Selected only</option><option value="attention">Needs attention</option><option value="matches">Matches</option></select><button type="button" onClick={()=>{setSelection(old=>new Set([...old,...visible.map(q=>q.id)]));setAck(false);}} disabled={!visible.length}>Select visible</button><button type="button" onClick={()=>{const ids=new Set(visible.map(q=>q.id));setSelection(old=>new Set([...old].filter(id=>!ids.has(id))));setAck(false);}} disabled={!visible.length}>Clear visible</button></div>
    <div className="paste-layout">
     <aside className="paste-outline" aria-label="Recognised questions">{!visible.length&&<p className="question-muted">No questions match this filter.</p>}{visibleSections.map(s=><section key={s.id}><strong>{s.title||"Section "+((result.sections.findIndex(v=>v.id===s.id))+1)}</strong>{s.questions.map(q=><div className={"paste-row"+(activeId===q.id?" question-selected":"")} key={q.id}><input type="checkbox" checked={selection.has(q.id)} aria-label={"Include source question "+(q.sourceNumber??q.line)+" at line "+q.line} onChange={e=>select(q.id,e.target.checked)}/><button type="button" aria-pressed={activeId===q.id} onClick={()=>setActive(q.id)}><span>{q.sourceNumber??"Q"}. {q.prompt||"Untitled question"}</span><small>{q.marks===null?"Marks missing":q.marks+" marks"}{analysis?.rows.get(q.id)?.issue?" · Invalid":""}{pending.has(q.id)?" · Match decision needed":analysis?.rows.get(q.id)?.matches.length?" · Matched":""}</small></button></div>)}</section>)}</aside>
     {row&&section&&<div className="paste-detail">
      <div className="question-toolbar"><strong>Source question {row.sourceNumber??""} · Line {row.line}</strong>{!selection.has(row.id)&&<small>Not selected</small>}<button type="button" onClick={restoreRow}>Restore source values</button></div>
      {mode==="new_sections"&&<details><summary>Section title and instructions</summary><label>Title<input value={section.title} onChange={e=>editSection(s=>({...s,title:e.target.value}))}/></label><label>Instructions<textarea rows={3} value={section.instructions} onChange={e=>editSection(s=>({...s,instructions:e.target.value}))}/></label></details>}
      <div className="question-meta"><label>Question type<select value={row.type} onChange={e=>changeType(e.target.value as QuestionType)}>{QUESTION_TYPES.map(t=><option key={t} value={t}>{QUESTION_LABELS[t]}</option>)}</select></label><label>Marks<input type="number" min="0" max="1000" step=".25" value={row.marks??""} onChange={e=>editRow(q=>({...q,marks:e.target.value===""?null:Number(e.target.value)}))}/></label></div>
      <label>Topic<input value={row.topic??""} onChange={e=>editRow(q=>({...q,topic:e.target.value}))}/></label>
      <label>Question<textarea rows={4} value={row.prompt} onChange={e=>editRow(q=>({...q,prompt:e.target.value,promptRich:undefined}))}/></label>
      {row.promptRich&&<small className="question-muted">Basic Word formatting will be kept when this question text is unchanged. Editing here uses plain text; format it in the document editor after insertion.</small>}
      {row.type==="multiple_choice"&&<div>{row.options.map((o,i)=><div className="paste-option" key={i}><label>Option {optionLabel(i)}{row.sourceLabels[i]&&row.sourceLabels[i]!==optionLabel(i)?" (source "+row.sourceLabels[i]+")":""}<input value={o} onChange={e=>editRow(q=>({...q,options:q.options.map((v,j)=>j===i?e.target.value:v)}))}/></label><button type="button" disabled={row.options.length<=2} aria-label={"Remove option "+optionLabel(i)} onClick={()=>editRow(q=>({...q,options:q.options.filter((_,j)=>j!==i),sourceLabels:q.sourceLabels.filter((_,j)=>j!==i),correctIndex:q.correctIndex===i?null:q.correctIndex!==null&&q.correctIndex>i?q.correctIndex-1:q.correctIndex}))}>−</button></div>)}<button type="button" disabled={row.options.length>=6} onClick={()=>editRow(q=>({...q,options:[...q.options,""]}))}>+ Option</button></div>}
      {(row.type==="multiple_choice"||row.type==="true_false")&&<label>Correct answer (teacher only)<select value={row.correctIndex??""} onChange={e=>editRow(q=>({...q,correctIndex:e.target.value===""?null:Number(e.target.value)}))}><option value="">Not set</option>{(row.type==="true_false"?["True","False"]:row.options).map((v,i)=><option key={i} value={i}>{optionLabel(i)}. {v||"Empty option"}</option>)}</select></label>}
      <label>Answer / marking notes (teacher only)<textarea rows={3} value={row.answer} onChange={e=>editRow(q=>({...q,answer:e.target.value}))}/></label>
      {rowReview?.issue&&<div className="question-status" role="status">{rowReview.issue}</div>}
      {!!rowReview?.advisories.length&&<ul className="question-muted">{rowReview.advisories.map((w,i)=><li key={i}>{w}</li>)}</ul>}
      {!!rowReview?.matches.length&&<QuestionImportComparison key={row.id} review={rowReview} included={selection.has(row.id)} approved={!!rowReview.approvalToken&&approvals.get(row.id)===rowReview.approvalToken} onApproval={keepMatch} onExclude={()=>select(row.id,false)} onOther={openOther}/>}
      {!!row.warnings.length&&<details><summary>Recognition notes ({row.warnings.length})</summary><ul>{row.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
     </div>}
    </div>
    <div className="paste-confirm"><small>{invalid>0?invalid+" selected questions need attention. ": ""}{chosen.length>room?"Reduce the selection to "+room+" questions. ":""}Unapplied text is not part of the saved document.</small><label className="paste-checkbox"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>I have reviewed the selected questions, marks, teacher-only answers, matches and any unassigned text.</label><button type="button" className="docs-primary" disabled={!canApply} onClick={()=>{if(canApply&&result)onApply(result.sections,selection,mode,{matches:approvals,confirmation});}}>Insert {chosen.length} selected {chosen.length===1?"question":"questions"}</button></div>
   </>}
  </>}
 </section>;
}
const css=`
.import-review-summary{display:grid;gap:5px;margin:7px 0}.import-review-summary>button{justify-self:start}.import-bulk-field{flex:1;min-width:120px;margin:0!important}.import-review-filter input{min-width:100px;flex:1}.import-review-filter select{max-width:190px}.paste-panel{min-width:0}.paste-panel textarea{resize:vertical;white-space:pre-wrap}.paste-panel details{border:1px solid var(--border,#d4dae3);border-radius:7px;padding:8px;margin:7px 0}.paste-panel summary{cursor:pointer;font-size:12px;font-weight:600}.paste-issue-list{max-height:220px;overflow:auto}.paste-issue-list article{padding:6px 0;border-bottom:1px solid var(--border,#ddd);overflow-wrap:anywhere;white-space:pre-wrap}.paste-issue-list small{color:var(--muted,#64748b)}
.paste-layout{display:grid;grid-template-columns:minmax(180px,.65fr) minmax(0,1.5fr);gap:12px;margin:9px 0}.paste-outline{max-height:560px;overflow:auto;min-width:0;border:1px solid var(--border,#d4dae3);border-radius:8px;padding:6px}.paste-outline section>strong{font-size:12px;display:block;margin:7px 4px;overflow-wrap:anywhere}.paste-row{display:flex;align-items:center;border:1px solid var(--border,#d4dae3);border-radius:6px;margin-bottom:4px;padding:3px;gap:4px}.paste-row input[type=checkbox],.paste-checkbox input[type=checkbox]{width:18px!important;height:18px!important;min-width:18px;flex:0 0 18px;margin:0!important;accent-color:var(--primary-color,#8a38cb)}.paste-row button{border:0!important;background:transparent!important;text-align:left;min-width:0;flex:1;padding:6px!important}.paste-row button span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.paste-row button small{display:block;color:var(--muted,#64748b);font-weight:400}
.paste-detail{min-width:0}.paste-option{display:flex;align-items:center;gap:5px}.paste-option label{flex:1;min-width:0}.paste-option button{margin-top:11px}.paste-destination{min-width:160px;flex:1;margin:0!important}.paste-marks{max-width:100px;margin:0!important}.paste-confirm{display:grid;justify-items:start;gap:8px;border-top:1px solid var(--border,#ddd);padding-top:9px}.paste-checkbox{display:flex!important;flex-direction:row!important;align-items:center;gap:8px;margin:0!important}.paste-confirm small{color:var(--muted,#64748b)}@media(max-width:820px){.paste-layout{grid-template-columns:minmax(0,1fr)}.paste-outline{max-height:210px}.paste-row button{min-height:40px}.paste-confirm button{width:100%}}
`;
