"use client";
import React,{useState} from "react";
import {QUESTION_LABELS,optionLabel} from "../../../lib/documents/question-set";
import type {ImportMatchKind,ImportReviewRow,QuestionComparison} from "../../../lib/documents/question-import-review";

export const MATCH_LABELS:Record<ImportMatchKind,string>={identical:"Identical match",conflict:"Same question · different details",similar:"Possible match"};
function ComparisonCard({q}:{q:QuestionComparison}){
 const correct=q.correctIndex!==null&&q.correctIndex>=0&&q.correctIndex<q.options.length?optionLabel(q.correctIndex)+". "+q.options[q.correctIndex]:q.correctIndex===null?"Not set":"Invalid choice";
 return <article className="import-compare-card">
  <strong>{q.label}</strong><small className="question-muted">{q.section} · {QUESTION_LABELS[q.type]} · {q.marks===null?"Marks missing":q.marks+" marks"}</small>
  <p className="import-compare-text">{q.prompt||"Empty question"}</p>
  {!!q.options.length&&<ol type="A">{q.options.map((o,i)=><li key={i}>{o||"Empty option"}</li>)}</ol>}
  {q.topic&&<small>Topic: {q.topic}</small>}
  {q.format!=="plain"&&<small className="question-muted">{q.format==="nontext"?"Includes a rich object; open the original document to inspect it.":"Includes rich text formatting."}</small>}
  <div className="import-compare-key"><strong>Teacher only</strong>{q.options.length>0&&<small>Correct choice: {correct}</small>}<p className="import-compare-text">{q.answer||"No answer notes"}</p>{!!q.criteria.length&&<ul>{q.criteria.map((r,i)=><li key={i}>{r.description} · {r.marks} marks</li>)}</ul>}</div>
 </article>;
}
type Props={review:ImportReviewRow;included:boolean;approved:boolean;onApproval:(keep:boolean)=>void;onExclude:()=>void;onOther:(id:string)=>void};
export default function QuestionImportComparison({review,included,approved,onApproval,onExclude,onOther}:Props){
 const [chosenKey,setChosenKey]=useState("");
 const required=review.matches.filter(m=>m.required);
 const match=review.matches.find(m=>m.key===chosenKey)??required[0]??review.matches[0];
 if(!match)return null;
 return <section className="import-comparison" aria-label="Question matches">
  <style>{css}</style>
  <div className="question-toolbar"><strong>{review.matches.length} matching {review.matches.length===1?"question":"questions"}</strong>{required.length>0&&<small role="status">{approved?"Keep decision confirmed":required.length+" require review"}</small>}</div>
  <label>Compare with<select value={match.key} onChange={e=>setChosenKey(e.target.value)}>{review.matches.map(m=><option key={m.key} value={m.key}>{m.required?"Review · ":""}{MATCH_LABELS[m.kind]} · {m.other.label}{m.other.origin==="incoming"&&!m.otherSelected?" (excluded)":""}</option>)}</select></label>
  <div className="question-toolbar"><strong>{MATCH_LABELS[match.kind]}</strong>{match.other.origin==="incoming"&&<button type="button" onClick={()=>onOther(match.other.id)}>Open source question</button>}</div>
  {match.differences.length>0?<ul className="import-differences">{match.differences.map(d=><li key={d}>{d}</li>)}</ul>:<small className="question-muted">Same prompt and compared details.</small>}
  <div className="import-compare-grid"><ComparisonCard q={review.question}/><ComparisonCard q={match.other}/></div>
  {required.length>0&&<label className="paste-checkbox"><input type="checkbox" checked={approved} onChange={e=>onApproval(e.target.checked)}/>I reviewed all {required.length} applicable {required.length===1?"match":"matches"} and want to keep this incoming question anyway.</label>}
  {!required.length&&included&&<small className="question-muted">No separate keep decision is needed for this row. A matching later selected source row will need its own decision.</small>}
  {included&&<button type="button" onClick={onExclude}>Exclude this incoming question</button>}
  <small className="question-muted">Only the incoming selection changes. Existing questions are never overwritten.</small>
 </section>;
}
const css=`
.import-comparison{min-width:0;border:1px solid var(--border,#d4dae3);border-radius:8px;padding:8px;margin:8px 0;display:grid;gap:6px}
.import-differences{margin:0;padding-inline-start:19px;font-size:12px}
.import-compare-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;align-items:start}
.import-compare-card{display:grid;gap:5px;min-width:0;border:1px solid var(--border,#d4dae3);border-radius:6px;padding:7px}
.import-compare-card strong,.import-compare-card small{overflow-wrap:anywhere}.import-compare-text{white-space:pre-wrap;overflow-wrap:anywhere;max-height:160px;overflow:auto;margin:0;font-size:13px}
.import-compare-card ol,.import-compare-card ul{margin:0;padding-inline-start:20px;font-size:12px;overflow-wrap:anywhere}.import-compare-key{border-top:1px solid var(--border,#ddd);padding-top:6px;display:grid;gap:4px}.import-compare-key>strong{font-size:12px}.import-compare-key small{font-size:12px}
@media(max-width:820px){.import-compare-grid{grid-template-columns:minmax(0,1fr)}.import-compare-text{max-height:180px}}
`;
