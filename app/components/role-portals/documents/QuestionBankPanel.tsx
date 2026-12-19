"use client";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {liveQuery} from "dexie";
import {activeDocumentCatalogue} from "../../../lib/documents/document-catalog";
import {canReuseFrom} from "../../../lib/documents/document-reuse";
import {bankQuestions,bankQuestionKey,matchesBankQuestion,previewQuestionCopies,type BankQuestion} from "../../../lib/documents/question-bank-tools";
import {groupKey,scopeKey,type DocumentGroup,type DocumentScope,type Relations} from "../../../lib/documents/document-model";
import {listQuestionCopySources,resolveQuestionCopyBatch,refreshReusableDocumentParts,type DocumentEntry} from "../../../lib/documents/documentStore";
import {choicesFor,optionLabel,QUESTION_LABELS,QUESTION_TYPES,MAX_QUESTIONS,questionCount,questionReadiness,type QuestionSet} from "../../../lib/documents/question-set";
import {richPlainText} from "../../../lib/documents/rich-document";
type Props={scope:DocumentScope;group:DocumentGroup;relations:Relations;currentDocumentId?:string;value:QuestionSet;sectionId:string;onClose:()=>void;onApply:(rows:readonly BankQuestion[],sectionId:string,approval:string)=>boolean};
const errorText=(e:unknown)=>e instanceof Error?e.message:"Unable to copy questions.";
export default function QuestionBankPanel({scope,group,relations,currentDocumentId,value,sectionId,onClose,onApply}:Props){
 const [sourceKind,setSourceKind]=useState<"question_bank"|"test">("question_bank");
 const pairs=useMemo(()=>activeDocumentCatalogue(scope,relations).pairs,[scope,relations]);
 const pairKey=(p:{classId:string;subjectId:string})=>JSON.stringify([p.classId,p.subjectId]);
 const [requestedPair,setRequestedPair]=useState(pairKey(group));
 const pair=pairs.find(p=>pairKey(p)===requestedPair);
 const source:DocumentGroup={classId:pair?.classId??"",subjectId:pair?.subjectId??"",kind:sourceKind};
 const sourceGroupId=groupKey(source);
 const available=!!pair&&canReuseFrom({scope,group,relations},source);
 const contextKey=JSON.stringify([scopeKey(scope),groupKey(group),sourceGroupId,currentDocumentId??"",available]);
 const generation=useRef(contextKey);generation.current=contextKey;
 const alive=useRef(true);useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
 const [entries,setEntries]=useState<DocumentEntry[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [search,setSearch]=useState(""),[period,setPeriod]=useState(""),[type,setType]=useState("");
 const [selection,setSelection]=useState<Map<string,BankQuestion>>(new Map()),[approval,setApproval]=useState(""),[expanded,setExpanded]=useState("");
 const [destination,setDestination]=useState(sectionId);
 const actualDestination=value.sections.some(s=>s.id===destination)?destination:"";
 useEffect(()=>{
  setEntries([]);setSelection(new Map());setPeriod("");setApproval("");setExpanded("");setBusy(false);setMessage("");
  if(!available)return;
  let active=true;
  const sub=liveQuery(()=>listQuestionCopySources(scope,group,source,currentDocumentId)).subscribe({next:rows=>{if(active)setEntries(rows);},error:()=>{if(active)setMessage("Could not read locally saved questions.");}});
  return ()=>{active=false;sub.unsubscribe();};
 },[contextKey]);
 const rows=useMemo(()=>bankQuestions({scope,group,relations,currentDocumentId},source,entries),[scope,group,relations,currentDocumentId,sourceGroupId,entries]);
 const current=new Map(rows.map(r=>[bankQuestionKey(r),r]));
 const stale=[...selection].some(([key,row])=>JSON.stringify(current.get(key))!==JSON.stringify(row));
 const visible=rows.filter(r=>matchesBankQuestion(r,search,period,type));
 const selected=[...selection.values()];
 const remaining=MAX_QUESTIONS-questionCount(value);
 const review=useMemo(()=>previewQuestionCopies(value,actualDestination,[...selection.values()]),[value,actualDestination,selection]);
 const periodLabel=(p:string)=>{const item=relations.academicPeriods.find(r=>r.id===p);const year=relations.academicStructures?.find(r=>r.id===item?.academicStructureId);return p?[String(year?.name??""),String(item?.name??"Earlier period")].filter(Boolean).join(" · "):"Any period";};
 const periodIds=[...new Set(rows.map(q=>q.periodId).filter(Boolean))];
 function replaceSource(fn:()=>void){if(selection.size&&!window.confirm("Clear the selected questions and switch source?"))return;setSelection(new Map());setApproval("");setExpanded("");fn();}
 function toggle(r:BankQuestion){const key=bankQuestionKey(r);setSelection(before=>{const next=new Map(before);if(next.has(key))next.delete(key);else if(next.size<remaining)next.set(key,r);return next;});}
 function selectVisible(){const next=new Map(selection);for(const row of visible){if(next.size>=remaining)break;const key=bankQuestionKey(row);if(!next.has(key))next.set(key,row);}setSelection(next);}
 function clearVisible(){const next=new Map(selection);for(const r of visible)next.delete(bankQuestionKey(r));setSelection(next);}
 async function refresh(){if(busy||!available)return;if(!navigator.onLine){setMessage("Offline — showing locally saved questions.");return;}const at=contextKey;setBusy(true);setMessage("");try{const ok=await refreshReusableDocumentParts(scope,group,source);if(alive.current&&generation.current===at)setMessage(ok?"Source refreshed.":"Showing saved questions.");}catch(e){if(alive.current&&generation.current===at)setMessage(errorText(e));}finally{if(alive.current&&generation.current===at)setBusy(false);}}
 async function apply(){
  if(busy||!available||stale||!selected.length||review.error||approval!==review.token)return;
  const at=contextKey,target=actualDestination,approved=approval;setBusy(true);setMessage("");
  try{
   const resolved=await resolveQuestionCopyBatch(scope,group,source,selected,currentDocumentId);
   if(alive.current&&generation.current===at&&onApply(resolved,target,approved))onClose();
  }catch(e){if(alive.current&&generation.current===at)setMessage(errorText(e));}
  finally{if(alive.current&&generation.current===at)setBusy(false);}
 }
 return <section className="bank-panel" aria-label="Question bank selection">
  <style>{css}</style>
  <div className="question-toolbar"><strong>Copy questions</strong><button type="button" onClick={()=>{if(!selection.size||window.confirm("Discard the unapplied question selection?"))onClose();}}>Back to paper</button></div>
  <div className="bank-controls">
   <label>Source<select disabled={busy} value={sourceKind} onChange={e=>replaceSource(()=>setSourceKind(e.target.value as "question_bank"|"test"))}><option value="question_bank">Question Bank</option><option value="test">Saved Test Papers</option></select></label>
   <label>Class and subject<select disabled={busy} value={pair?requestedPair:""} onChange={e=>replaceSource(()=>setRequestedPair(e.target.value))}><option value="">Choose class subject</option>{pairs.map(p=><option key={pairKey(p)} value={pairKey(p)}>{p.className} · {p.subjectName}</option>)}</select></label>
   <label>Academic period<select disabled={busy} value={period} onChange={e=>setPeriod(e.target.value)}><option value="">All periods</option>{periodIds.map(p=><option key={p} value={p}>{periodLabel(p)}</option>)}</select></label>
   <label>Question type<select disabled={busy} value={type} onChange={e=>setType(e.target.value)}><option value="">All types</option>{QUESTION_TYPES.map(t=><option key={t} value={t}>{QUESTION_LABELS[t]}</option>)}</select></label>
   <label>Search<input disabled={busy} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Question, topic or collection"/></label>
   <label>Insert into<select disabled={busy} value={actualDestination} onChange={e=>setDestination(e.target.value)}><option value="">Choose section</option>{value.sections.map((s,i)=><option key={s.id} value={s.id}>{s.title||"Section "+(i+1)}</option>)}</select></label>
  </div>
  <div className="question-toolbar"><strong>{visible.length} results · {selected.length} selected · {remaining} spaces</strong><button type="button" disabled={busy||!available} onClick={()=>void refresh()}>Refresh source</button><button type="button" disabled={busy||selection.size>=remaining||!visible.length} onClick={selectVisible}>Select visible</button><button type="button" disabled={busy||!selection.size} onClick={clearVisible}>Deselect visible</button><button type="button" disabled={busy||!selection.size} onClick={()=>setSelection(new Map())}>Clear selection</button></div>
  <small className="question-muted">Copies the complete question and confidential key, not a link to the source. Older periods are available from saved active collections. Archived documents must be restored first.</small>
  {message&&<p role="status" className="question-status">{message}</p>}
  {stale&&<p role="alert" className="question-status">A selected source changed or is no longer available. Clear the selection and choose again.</p>}
  <div className="bank-results">{visible.map(r=>{const q=r.question,key=bankQuestionKey(r),checked=selection.has(key),issue=questionReadiness(q);return <article key={key} className="bank-row">
   <div className="bank-row-main"><label><input type="checkbox" checked={checked} disabled={busy||(!checked&&selection.size>=remaining)} onChange={()=>toggle(r)}/><span><strong>{richPlainText(q.prompt).trim()||"Illustration / draft question"}</strong><small>{r.title} · Q{r.number} · {periodLabel(r.periodId)} · {QUESTION_LABELS[q.type]} · {q.marks} marks{q.topic?" · "+q.topic:""}{issue?" · Draft":""}{review.duplicates.includes(key)?" · Matching wording":""}</small></span></label><button type="button" aria-expanded={expanded===key} onClick={()=>setExpanded(expanded===key?"":key)}>{expanded===key?"Hide":"Review"}</button></div>
   {expanded===key&&<div className="bank-details"><p>{richPlainText(q.prompt)}</p>{choicesFor(q).map((c,i)=><div key={i}>{optionLabel(i)}. {c}{q.correctIndex===i?" — Correct":""}</div>)}<strong>Teacher only</strong><p>{q.answer||"No answer notes"}</p>{q.rubric?.map(r=><div key={r.id}>{r.description} — {r.marks} marks</div>)}{issue&&<small>{issue}</small>}</div>}
  </article>;})}{!visible.length&&<p className="question-muted">No matching cached questions for this class subject.</p>}</div>
  <div className="bank-review">
   {selected.length>0&&review.preview&&<strong>After insertion: {review.preview.questions} questions · {review.preview.marks} marks</strong>}
   {selected.length>0&&review.error&&<p role="alert">{review.error}</p>}
   {selected.length>0&&<details><summary>Selected questions in insertion order ({selected.length})</summary><ol>{selected.map(r=><li key={bankQuestionKey(r)}>{r.title} · Q{r.number} — {richPlainText(r.question.prompt).trim()||"Illustration"}{review.duplicates.includes(bankQuestionKey(r))?" — matching wording":""}</li>)}</ol></details>}
   {review.duplicates.length>0&&<p>{review.duplicates.length} selected questions have matching wording in the current paper or selection. Copies will remain separate. Review before keeping them.</p>}
   {review.drafts>0&&<p>{review.drafts} selected questions are drafts and may need editing.</p>}
   <label className="bank-check"><input type="checkbox" disabled={busy||stale||!selected.length||!!review.error} checked={approval===review.token} onChange={e=>setApproval(e.target.checked?review.token:"")}/> I have reviewed the selected questions, including any repeated wording, and want to append them to this section.</label>
   <button type="button" disabled={busy||!available||stale||!selected.length||!!review.error||approval!==review.token} onClick={()=>void apply()}>{busy?"Working…":"Insert "+selected.length+" selected"}</button>
  </div>
 </section>;
}
const css=`
.bank-panel{min-width:0}.bank-controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}.bank-controls label{min-width:0}.bank-controls select,.bank-controls input{width:100%;box-sizing:border-box}
.bank-results{max-height:46vh;overflow:auto;border:1px solid var(--border,#d4dae3);border-radius:8px;margin:8px 0}.bank-row{padding:8px;border-bottom:1px solid var(--border,#d4dae3)}.bank-row-main{display:flex;gap:6px;align-items:center}.bank-row-main label,.bank-check{display:flex!important;flex-direction:row!important;align-items:flex-start;gap:8px;min-width:0;margin:0!important;flex:1}.bank-row-main input,.bank-check input{width:auto!important;flex-shrink:0;margin-top:3px}.bank-row-main span{min-width:0}.bank-row-main strong{display:block;overflow-wrap:anywhere;font-size:13px}.bank-row-main small{display:block;color:var(--muted,#68758a);font-size:11px}.bank-row-main button{flex-shrink:0}.bank-details{margin:8px 0 0 22px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}.bank-details p{margin:5px 0}.bank-review{display:grid;gap:7px;padding:10px;background:color-mix(in srgb,var(--primary-color,#8a38cb) 7%,var(--surface,#fff));border-radius:8px;font-size:12px}.bank-review p{margin:0}.bank-review button{justify-self:end}.bank-check{font-weight:500!important}
@media(max-width:600px){.bank-controls{grid-template-columns:repeat(2,minmax(0,1fr))}.bank-results{max-height:40vh}.bank-review button{width:100%}}
`;
