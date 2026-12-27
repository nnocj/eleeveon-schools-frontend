"use client";
import React,{useState} from "react";
import {moveSelectedQuestions,reorderSection,reorderSelectedQuestions} from "../../../lib/documents/question-bank-tools";
import {questionCount,sectionAwardedMarks,type QuestionSet} from "../../../lib/documents/question-set";
import {sectionLabel} from "../../../lib/documents/question-layout";
import {richPlainText} from "../../../lib/documents/rich-document";
type Props={value:QuestionSet;onChange:(set:QuestionSet)=>boolean;onClose:()=>void};
export default function QuestionOrganizer({value,onChange,onClose}:Props){
 const [selection,setSelection]=useState<Set<string>>(new Set()),[target,setTarget]=useState(value.sections[0].id);
 const [undo,setUndo]=useState<{before:QuestionSet;after:string}|null>(null),[message,setMessage]=useState("");
 const valid=new Set(value.sections.flatMap(s=>s.questions.map(q=>q.id)).filter(id=>selection.has(id)));
 function change(fn:()=>QuestionSet){
  try{const next=fn();if(JSON.stringify(next)===JSON.stringify(value)){setMessage("No change to the current order.");return;}
   if(onChange(next)){setUndo({before:value,after:JSON.stringify(next)});setMessage("");}
  }catch(e){setMessage(e instanceof Error?e.message:"Unable to rearrange questions.");}
 }
 const undoable=undo!==null&&undo.after===JSON.stringify(value);
 function toggle(ids:string[],checked:boolean){setSelection(old=>{const next=new Set(old);ids.forEach(id=>checked?next.add(id):next.delete(id));return next;});}
 const targetValid=value.sections.some(s=>s.id===target),canMove=targetValid&&value.sections.some(s=>s.id!==target&&s.questions.some(q=>valid.has(q.id)));
 let n=0;
 return <section className="organize-panel" aria-label="Rearrange paper">
  <style>{`.organize-panel{min-width:0}.organize-list{display:grid;gap:9px}.organize-section{border:1px solid var(--border,#d4dae3);border-radius:8px;padding:8px}.organize-section h3{margin:0;font-size:13px;overflow-wrap:anywhere}.organize-row{display:flex!important;align-items:flex-start;flex-direction:row!important;gap:8px;padding:6px 0;border-top:1px solid var(--border,#d4dae3);margin:0!important;font-size:12px}.organize-row input{width:auto!important;flex-shrink:0}.organize-row span{min-width:0;overflow-wrap:anywhere}.organize-destination{display:flex!important;flex-direction:row!important;align-items:center;gap:6px;margin:0!important}.organize-destination select{width:auto!important;max-width:180px}@media(max-width:600px){.organize-destination{width:100%}.organize-destination select{max-width:100%;flex:1;min-width:0}}`}</style>
  <div className="question-toolbar"><strong>Organize · {questionCount(value)} questions</strong><button type="button" disabled={!undoable} onClick={()=>{if(undo&&undoable&&onChange(undo.before)){setUndo(null);setMessage("Rearrangement undone.");}}}>Undo last move</button><button type="button" onClick={onClose}>Back to paper</button></div>
  <div className="question-toolbar"><strong>{valid.size} selected</strong><button type="button" disabled={!valid.size} onClick={()=>change(()=>reorderSelectedQuestions(value,valid,-1))}>↑ Move up</button><button type="button" disabled={!valid.size} onClick={()=>change(()=>reorderSelectedQuestions(value,valid,1))}>↓ Move down</button><button type="button" disabled={!valid.size} onClick={()=>setSelection(new Set())}>Clear selection</button>
   <label className="organize-destination">Move to<select value={targetValid?target:""} onChange={e=>setTarget(e.target.value)}><option value="">Choose section</option>{value.sections.map((s,i)=><option key={s.id} value={s.id}>{s.title||"Section "+(i+1)}</option>)}</select></label><button type="button" disabled={!canMove} onClick={()=>change(()=>moveSelectedQuestions(value,valid,target))}>Move selected</button></div>
  <small className="question-muted">Move selected questions together within their sections, or append them to another section. Marks and answer keys move with the questions.</small>
  {message&&<p role="status" className="question-status">{message}</p>}
  <div className="organize-list">{value.sections.map((s,i)=>{if(s.bodyLayout?.start!=null)n=s.bodyLayout.start-1;return <section className="organize-section" key={s.id}>
   <div className="question-toolbar"><h3>{s.title||"Section "+(i+1)} · {sectionAwardedMarks(s)} marks</h3><button type="button" aria-label={"Move section "+(i+1)+" up"} disabled={i===0} onClick={()=>change(()=>reorderSection(value,s.id,-1))}>↑</button><button type="button" aria-label={"Move section "+(i+1)+" down"} disabled={i===value.sections.length-1} onClick={()=>change(()=>reorderSection(value,s.id,1))}>↓</button><button type="button" disabled={!s.questions.length} onClick={()=>toggle(s.questions.map(q=>q.id),!s.questions.every(q=>valid.has(q.id)))}>{s.questions.length&&s.questions.every(q=>valid.has(q.id))?"Deselect section":"Select section"}</button></div>
   {s.questions.map(q=><label key={q.id} className="organize-row"><input type="checkbox" checked={valid.has(q.id)} onChange={e=>toggle([q.id],e.target.checked)}/><span>{sectionLabel(++n,s.bodyLayout)} {richPlainText(q.prompt).trim()||"Illustration / draft question"} · {q.marks} marks</span></label>)}
   {!s.questions.length&&<small className="question-muted">No questions</small>}
  </section>;})}</div>
 </section>;
}
