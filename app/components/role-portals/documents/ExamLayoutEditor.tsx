"use client";
import React from "react";
import {DEFAULT_EXAM_LAYOUT,EXAM_TEMPLATES,EXAM_TEMPLATE_LABELS,examAccent,candidateFields,formatExamDate,type ExamLayout} from "../../../lib/documents/exam-layout";
import type {ExamBranding} from "../../../lib/documents/exam-branding";

type Props={value:ExamLayout;onChange:(v:ExamLayout)=>void;school:string;branch:string;branding:ExamBranding;title:string;pageLayoutOverride?:boolean};
const options=[
 ["showLogo","School logo"],["showMotto","School motto"],["showContact","Contact details"],["showCandidateName","Candidate name"],["showCandidateNumber","Candidate number"],["showCandidateClass","Class / stream"],["showMarks","Question marks"],["sectionPageBreaks","New page for each section"],["pageNumbers","Page numbers"],["inkSaving","Monochrome headings"],
] as const;
export default function ExamLayoutEditor({value,onChange,school,branch,branding,title,pageLayoutOverride}:Props){
 const patch=(v:Partial<ExamLayout>)=>onChange({...value,...v});
 const accent=examAccent(value,branding.primaryColor);
 return <section className="exam-options" aria-label="Examination paper layout">
  <style>{css}</style>
  <div className="question-toolbar"><strong>Paper template</strong><button type="button" onClick={()=>onChange({...DEFAULT_EXAM_LAYOUT})}>Reset layout</button></div>
  <div className="exam-template-grid">{EXAM_TEMPLATES.map(t=><button type="button" key={t} aria-pressed={value.template===t} className={value.template===t?"question-selected":""} onClick={()=>patch({template:t})}><span className={"exam-mini exam-mini-"+t} style={{color:examAccent({...value,template:t},branding.primaryColor)}}><i/><b/><em/><span/><span/><span/></span>{EXAM_TEMPLATE_LABELS[t]}</button>)}</div>
  <div className={"exam-preview exam-mini-"+value.template} style={{"--exam-accent":accent} as React.CSSProperties}>
   <div className="exam-preview-head">{value.showLogo&&branding.logo&&<img alt="School logo" src={branding.logo.data}/>}<div><strong>{school||"School name"}</strong>{branch&&<small>{branch}</small>}{value.showMotto&&branding.motto&&<small><i>{branding.motto}</i></small>}{value.showContact&&branding.contact&&<small>{branding.contact}</small>}</div></div>
   <h4>{title||"Examination title"}</h4><small>{[value.paperCode,formatExamDate(value.date)].filter(Boolean).join(" · ")}</small>
   <div className="exam-preview-fields">{candidateFields(value).map(f=><div key={f}>{f}: __________________</div>)}</div>
   <div className="exam-preview-rule"/><small>1. Question text {value.showMarks?"[marks]":""}</small>
  </div>
  {pageLayoutOverride&&<small className="question-muted">Paper size and page numbers are controlled by Page layout.</small>}
  <div className="exam-fields">
   <label>Paper size<select disabled={pageLayoutOverride} value={value.paperSize} onChange={e=>patch({paperSize:e.target.value as ExamLayout["paperSize"]})}><option>A4</option><option>Letter</option></select></label>
   <label>Font size<select value={value.fontSize} onChange={e=>patch({fontSize:Number(e.target.value) as ExamLayout["fontSize"]})}>{[10,11,12].map(n=><option key={n} value={n}>{n} pt</option>)}</select></label>
   <label>Exam date<input type="date" value={value.date} onChange={e=>patch({date:e.target.value})}/></label>
   <label>Paper code<input maxLength={60} value={value.paperCode} onChange={e=>patch({paperCode:e.target.value})}/></label>
   <label>Answer lines per written question<select value={value.answerLines} onChange={e=>patch({answerLines:Number(e.target.value)})}>{Array.from({length:13},(_,n)=><option key={n} value={n}>{n===0?"None":n}</option>)}</select></label>
  </div>
  <div className="exam-toggles">{options.filter(([k])=>!pageLayoutOverride||k!=="pageNumbers").map(([k,label])=><label key={k}><input type="checkbox" checked={value[k]} onChange={e=>patch({[k]:e.target.checked})}/>{label}</label>)}</div>
  {value.showLogo&&!branding.logo&&<small className="question-muted">The school logo appears when its image is available on this device.</small>}
 </section>;
}
const css=`
.exam-options{margin:8px 0 12px;border:1px solid var(--border,#d4dae3);border-radius:10px;padding:10px}
.exam-template-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.exam-template-grid button{display:grid;gap:6px;justify-items:center;text-align:center;font-size:11px;padding:6px!important}
.exam-mini{display:grid;width:53px;height:70px;background:white;border:1px solid #cbd5e1;padding:5px;gap:3px;border-radius:3px;align-content:start}.exam-mini i{width:13px;height:10px;border:1px solid currentColor;justify-self:center}.exam-mini b{background:currentColor;height:4px;width:80%;justify-self:center}.exam-mini em{border-top:1px solid currentColor;display:block}.exam-mini span{height:2px;background:#cbd5e1;width:100%;display:block}
.exam-mini-modern_clean i{justify-self:start}.exam-mini-modern_clean b{justify-self:start}.exam-mini-compact_print{padding:3px}.exam-mini-letterhead_premium{border-top:5px solid currentColor}
.exam-preview{max-width:450px;background:#fff;color:#172033!important;border:1px solid #cbd5e1;border-radius:4px;margin:10px auto;padding:13px;overflow-wrap:anywhere;font-size:11px}.exam-preview-head{display:flex;gap:8px;align-items:center;justify-content:center;text-align:center}.exam-preview-head img{width:34px;height:34px;object-fit:contain}.exam-preview-head strong{color:var(--exam-accent);font-size:16px;display:block}.exam-preview small{display:block;font-size:10px}.exam-preview h4{text-align:center;color:var(--exam-accent);border-bottom:1px solid var(--exam-accent);margin:8px 0 3px;padding:3px;font-size:12px}.exam-preview.exam-mini-modern_clean .exam-preview-head{justify-content:flex-start;text-align:left}.exam-preview.exam-mini-letterhead_premium{border-top:6px solid var(--exam-accent)}.exam-preview.exam-mini-compact_print{padding:8px}.exam-preview-fields{display:grid;gap:3px;margin:7px 0}.exam-preview-rule{border-top:1px solid #cbd5e1;margin:8px 0}
.exam-fields,.exam-toggles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.exam-fields label{margin:0!important}.exam-toggles{margin:10px 0}.exam-options .exam-toggles label{display:flex;flex-direction:row;align-items:center;gap:5px;margin:0;line-height:1.25;font-size:12px}.exam-options .exam-toggles input{width:auto;flex-shrink:0}
@media(max-width:670px){.exam-template-grid,.exam-fields,.exam-toggles{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
