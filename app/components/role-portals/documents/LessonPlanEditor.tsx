"use client";
import {RibbonSlot} from "./AuthoringRibbon";
import React,{useRef,useState} from "react";
import type {ReuseContext} from "../../../lib/documents/document-reuse";
import RichDocumentEditor from "./RichDocumentEditor";
import {emptyLessonSection,lessonScheduledMinutes,lessonSectionHasContent,LESSON_SECTION_PRESETS,MAX_LESSON_SECTIONS,validateLessonPlan,type LessonPlan,type LessonSection} from "../../../lib/documents/lesson-plan";
import {richPlainText} from "../../../lib/documents/rich-document";

type Props={reuseContext?:ReuseContext;title:string;onTitleChange:(title:string)=>void;value:LessonPlan;onChange:(plan:LessonPlan)=>void};
const id=()=>crypto.randomUUID();
const defaultHint=(title:string)=>LESSON_SECTION_PRESETS.find(([name])=>name===title)?.[1];
export default function LessonPlanEditor({title,onTitleChange,value,onChange,reuseContext}:Props){
 const [outlineOpen,setOutlineOpen]=useState(false);
 const [activeId,setActiveId]=useState(value.sections[0].id);
 const [preset,setPreset]=useState<string>("Prior knowledge");
 const [wakEnabled,setWakEnabled]=useState(false),[message,setMessage]=useState("");
 const current=useRef(value);current.current=value;
 const section=value.sections.find(s=>s.id===activeId)??value.sections[0];
 const position=value.sections.findIndex(s=>s.id===section.id);
 function commit(next:LessonPlan):boolean{
  try{
   const normalized=validateLessonPlan(next);current.current=normalized;onChange(normalized);setMessage("");return true;
  }catch(error){setMessage(error instanceof Error?error.message:"Could not update lesson plan.");return false;}
 }
 function patch(metadata:Partial<Pick<LessonPlan,"week"|"date"|"durationMinutes">>){commit({...current.current,...metadata});}
 function patchSection(fn:(s:LessonSection)=>LessonSection){
  return commit({...current.current,sections:current.current.sections.map(s=>s.id===section.id?fn(s):s)});
 }
 function addSection(){
  const next=emptyLessonSection(id(),preset==="custom"?"Additional section":preset);
  if(commit({...current.current,sections:[...current.current.sections,next]}))setActiveId(next.id);
 }
 function removeSection(){
  if(value.sections.length<=1)return;
  if((lessonSectionHasContent(section)||section.minutes!==null)&&!window.confirm("Delete this section and its contents?"))return;
  const remaining=current.current.sections.filter(s=>s.id!==section.id);
  if(commit({...current.current,sections:remaining}))setActiveId(remaining[Math.max(0,position-1)].id);
 }
 function move(step:-1|1){
  const sections=[...current.current.sections],from=sections.findIndex(s=>s.id===section.id),to=from+step;
  if(to<0||to>=sections.length)return;
  [sections[from],sections[to]]=[sections[to],sections[from]];commit({...current.current,sections});
 }
 const scheduled=lessonScheduledMinutes(value);
 const filled=value.sections.filter(lessonSectionHasContent).length;
 return <div className="lesson-editor">
  <style>{css}</style>
  <RibbonSlot tab="content" label="Lesson schedule"><div className="lesson-metadata">
   <label>Week<input type="number" min={1} max={53} step={1} placeholder="Optional" value={value.week??""} onChange={e=>patch({week:e.target.value===""?null:Number(e.target.value)})}/></label>
   <label>Lesson date<input type="date" value={value.date} onChange={e=>patch({date:e.target.value})}/></label>
   <label>Duration (minutes)<input type="number" min={1} max={1440} step={1} placeholder="Optional" value={value.durationMinutes??""} onChange={e=>patch({durationMinutes:e.target.value===""?null:Number(e.target.value)})}/></label>
  </div>
  <div className="lesson-summary"><span>{filled} of {value.sections.length} sections filled</span>{scheduled>0&&<span>{scheduled} min planned{value.durationMinutes!==null?" / "+value.durationMinutes+" min lesson":""}</span>}</div></RibbonSlot>
  {value.durationMinutes!==null&&scheduled>value.durationMinutes&&<small className="lesson-muted">Planned section time exceeds the lesson duration. You can adjust the timings or save the plan as it is.</small>}
  {message&&<div className="lesson-message" role="status">{message}</div>}
  <div className="lesson-layout">
   <aside className="lesson-sections" aria-label="Lesson sections">
    <button type="button" className="lesson-outline-toggle" aria-expanded={outlineOpen} aria-controls="lesson-outline-items" onClick={()=>setOutlineOpen(v=>!v)}>{outlineOpen?"Hide lesson sections":"Lesson sections"} {outlineOpen?"▴":"▾"}</button>
    <div id="lesson-outline-items" className={"lesson-outline-items"+(outlineOpen?" is-open":"")}>
    {value.sections.map(s=><button type="button" className={"lesson-section"+(s.id===section.id?" lesson-active":"")} aria-pressed={s.id===section.id} key={s.id} onClick={()=>{setActiveId(s.id);setMessage("");setOutlineOpen(false);}}>
      <span className={"lesson-dot"+(lessonSectionHasContent(s)?" lesson-filled":"")} aria-hidden="true"/><span><strong>{s.title.trim()||"Lesson section"}</strong>{s.minutes!==null&&<small>{s.minutes} min</small>}</span><span aria-hidden="true">›</span>
    </button>)}
    </div>
    <RibbonSlot tab="content" label="Add section"><div className="lesson-add"><select aria-label="Section to add" value={preset} onChange={e=>setPreset(e.target.value)}>{LESSON_SECTION_PRESETS.map(([name])=><option key={name}>{name}</option>)}<option value="custom">Custom section</option></select><button type="button" disabled={value.sections.length>=MAX_LESSON_SECTIONS} onClick={addSection}>+ Section</button></div></RibbonSlot>
   </aside>
   <section className="lesson-detail">
    <strong className="author-field-heading">{section.title.trim()||"Lesson section"}</strong>
    <RibbonSlot tab="content" label="Selected section"><div className="lesson-section-controls">
     <label>Section title<input value={section.title} maxLength={160} onChange={e=>patchSection(s=>({...s,title:e.target.value}))}/></label>
     <label>Time (minutes)<input type="number" min={0} max={1440} step={1} placeholder="Optional" value={section.minutes??""} onChange={e=>patchSection(s=>({...s,minutes:e.target.value===""?null:Number(e.target.value)}))}/></label>
    </div>
    <div className="lesson-tools">{defaultHint(section.title)&&<small className="lesson-muted">{defaultHint(section.title)}</small>}<button type="button" aria-label="Move section up" disabled={position===0} onClick={()=>move(-1)}>↑</button><button type="button" aria-label="Move section down" disabled={position===value.sections.length-1} onClick={()=>move(1)}>↓</button><button type="button" disabled={value.sections.length<=1} onClick={removeSection}>Delete section</button></div></RibbonSlot>
    <RichDocumentEditor fragment showDocumentDesign key={section.id} reuseContext={reuseContext} title={title} onTitleChange={onTitleChange} body={richPlainText(section.content)} content={section.content} bodyLabel={section.title.trim()||"Lesson section"} onContentChange={content=>patchSection(s=>({...s,content}))} wakEnabled={wakEnabled} onWakToggle={setWakEnabled}/>
   </section>
  </div>
 </div>;
}
const css=`
.lesson-editor{min-width:0}.lesson-metadata{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.lesson-summary{display:flex;justify-content:space-between;gap:7px;flex-wrap:wrap;font-size:12px;color:var(--muted,#64748b);margin:4px 0 10px}
.lesson-layout{display:grid;grid-template-columns:minmax(158px,.62fr) minmax(0,1.8fr);gap:10px;align-items:start}
.lesson-sections,.lesson-detail{min-width:0}.lesson-sections{border:1px solid var(--border,#d4dae3);border-radius:10px;overflow:hidden}
.lesson-editor .lesson-outline-toggle{display:none}.lesson-outline-items{min-width:0}
.lesson-editor .lesson-section{display:flex;gap:8px;align-items:center;border:0;border-bottom:1px solid var(--border,#d4dae3);width:100%;border-radius:0;text-align:left;padding:11px 9px}
.lesson-section>span:nth-child(2){flex:1;min-width:0;overflow-wrap:anywhere}.lesson-section strong{font-size:12px}.lesson-section small{display:block;margin-top:3px;color:var(--muted,#64748b);font-weight:400}
.lesson-editor .lesson-active{background:color-mix(in srgb,var(--primary-color,#8a38cb) 12%,var(--surface,#fff));box-shadow:inset 3px 0 var(--primary-color,#8a38cb)}
.lesson-dot{width:8px;height:8px;border:1px solid var(--muted,#64748b);border-radius:50%;flex:none}.lesson-dot.lesson-filled{background:#16a34a;border-color:#16a34a}
.lesson-add{display:grid;gap:5px;padding:6px}.lesson-section-controls{display:grid;grid-template-columns:minmax(0,1fr) minmax(85px,.45fr);gap:7px}
.lesson-tools{display:flex;gap:5px;flex-wrap:wrap;align-items:center;justify-content:flex-end;margin-bottom:6px}.lesson-tools small{margin-right:auto;flex:1;min-width:140px}
.lesson-muted{font-size:12px;color:var(--muted,#64748b)}.lesson-message{padding:8px;font-size:12px;background:color-mix(in srgb,var(--primary-color,#8a38cb) 12%,var(--surface,#fff));border-radius:8px;margin:6px 0}
@media(max-width:1120px){.lesson-detail .rich-layout{grid-template-columns:minmax(0,1fr)}}
@media(max-width:820px){.lesson-layout{grid-template-columns:1fr}.lesson-sections{min-width:0}.lesson-editor .lesson-outline-toggle{display:block;width:100%;text-align:left;border:0;border-radius:0}.lesson-outline-items:not(.is-open){display:none}.lesson-outline-items.is-open{max-height:220px;overflow:auto}.lesson-add{grid-template-columns:minmax(0,1fr) auto;position:static;background:var(--surface,#fff)}}
@media(max-width:520px){.lesson-metadata{grid-template-columns:1fr 1fr}.lesson-metadata label:last-child{grid-column:1/-1}}
`;
