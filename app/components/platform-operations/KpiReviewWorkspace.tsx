"use client";
import React,{useEffect,useRef,useState} from "react";
import {apiClient} from "../../lib/api/apiClient";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
import {safeFinanceCsv} from "../../lib/finance/financeAuditCore";
import {REVIEW_PERIODS,type KpiReview} from "../../lib/platform-operations/kpiReview";
import {titleOf,type OpsRecord,type Scope} from "../../lib/platform-operations/operationsCore";
import BranchViewportPortal from "../role-portals/shell/BranchViewportPortal";
import {printBranchTable} from "../role-portals/shell/BranchTablePrint";

type Page={items:KpiReview[];next:string|null};
type Filters={goalId:string;period:string;q:string};
const empty:Filters={goalId:"",period:"",q:""};
const base="/platform-operations/performance-reviews";
const date=()=>new Date().toISOString().slice(0,10);
const fmt=(v:number|null)=>v===null?"—":v.toLocaleString("en-GH",{maximumFractionDigits:4});
const time=(v:string)=>new Date(v).toLocaleString("en-GH",{dateStyle:"medium",timeStyle:"short"});
const err=(e:unknown)=>e instanceof Error?e.message:"Unable to load reviews.";
const columns=["Goal","Scope","Period","Target","Actual","Result","Revision","Confirmed"];
const rowValues=(r:KpiReview)=>[r.title,[r.departmentName,r.teamName,r.assigneeName].filter(Boolean).join(" · ")||"Organisation",r.start+" – "+r.end,fmt(r.target)+" "+r.unit,r.actual===null?"—":fmt(r.actual)+" "+r.unit,r.outcome,String(r.revision),time(r.createdAt)];
function Outcome({r}:{r:KpiReview}){return <span className="po-pill" style={{"--po-status":r.outcome==="met"?"#16a34a":r.outcome==="not met"?"#dc2626":"#64748b"} as React.CSSProperties}>{r.outcome}</span>;}
function url(f:Filters,after?:string){const q=new URLSearchParams();for(const [k,v] of Object.entries(f))if(v)q.set(k,v);if(after)q.set("after",after);return base+(q.size?"?"+q:"");}
export default function KpiReviewWorkspace({scope,goals,onReload}:{scope:Scope;goals:OpsRecord[];onReload:()=>void}){
 const dev=scope.role==="developer";
 const [applied,setApplied]=useState<Filters>(empty),[draft,setDraft]=useState<Filters>(empty),[filter,setFilter]=useState(false),[more,setMore]=useState(false),[layout,setLayout]=useState("auto");
 const [rows,setRows]=useState<KpiReview[]>([]),[next,setNext]=useState<string|null>(null),[cursor,setCursor]=useState<string|undefined>(),[back,setBack]=useState<(string|undefined)[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [detail,setDetail]=useState<KpiReview|null>(null),[open,setOpen]=useState(false),[goalId,setGoalId]=useState(""),[notes,setNotes]=useState(""),[prior,setPrior]=useState<KpiReview|null>(null),[priorReady,setPriorReady]=useState(false),[priorBusy,setPriorBusy]=useState(false),[formError,setFormError]=useState(""),[saving,setSaving]=useState(false);
 const mounted=useRef(true),generation=useRef(getSessionGeneration()),listRun=useRef(0),priorRun=useRef(0),lock=useRef(false);
 const current=()=>mounted.current&&isSessionGenerationCurrent(generation.current);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;listRun.current++;priorRun.current++;};},[]);
 async function load(f=applied,after=cursor){
  const run=++listRun.current;setBusy(true);setError("");setRows([]);setNext(null);
  try{const page=await apiClient<Page>(url(f,after));if(!current()||run!==listRun.current)return;setRows(page.items);setNext(page.next);}
  catch(e){if(current()&&run===listRun.current)setError(err(e));}
  finally{if(current()&&run===listRun.current)setBusy(false);}
 }
 useEffect(()=>{void load(applied,cursor);},[applied,cursor]);
 const selected=goals.find(g=>g.id===goalId),eligible=goals.filter(g=>String(g.data.end||"")&&String(g.data.end)<date());
 async function loadPrior(id:string){
  const run=++priorRun.current;setPrior(null);setPriorReady(false);setFormError("");if(!id){setPriorBusy(false);return;}setPriorBusy(true);
  try{const page=await apiClient<Page>(url({goalId:id,period:"",q:""}));if(!current()||run!==priorRun.current)return;setPrior(page.items[0]||null);setPriorReady(true);}
  catch(e){if(current()&&run===priorRun.current)setFormError(err(e));}
  finally{if(current()&&run===priorRun.current)setPriorBusy(false);}
 }
 useEffect(()=>{if(open)void loadPrior(goalId);else priorRun.current++;},[open,goalId,selected?.version]);
 function start(id=""){if(!dev)return;setGoalId(eligible.some(g=>g.id===id)?id:"");setNotes("");setFormError("");setPrior(null);setPriorReady(false);setDetail(null);setOpen(true);}
 function apply(f:Filters){setApplied({...f});setDraft({...f});setBack([]);setCursor(undefined);setFilter(false);}
 function print(){printBranchTable({title:"Period reviews",subtitle:"Confirmed KPI results · displayed page",columns:columns.map((label,i)=>({key:String(i),label})),rows:rows.map(r=>Object.fromEntries(rowValues(r).map((v,i)=>[String(i),v])))});}
 function download(){const a=document.createElement("a"),link=URL.createObjectURL(new Blob(["\uFEFF"+safeFinanceCsv([columns,...rows.map(rowValues)])],{type:"text/csv;charset=utf-8"}));a.href=link;a.download="eleeveon-period-reviews-"+date()+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(link),1000);setMore(false);}
 useEffect(()=>{const handlers:Record<string,EventListener>={
  "add":()=>start(applied.goalId),"filter":()=>{setDraft(applied);setFilter(f=>!f);},"more":()=>setMore(v=>!v),"print":()=>print(),
  "search":e=>apply({...applied,q:String((e as CustomEvent).detail||"").slice(0,200)})
 };for(const [key,fn] of Object.entries(handlers))window.addEventListener("eleeveon-kpi-review-"+key,fn);return()=>{for(const [key,fn] of Object.entries(handlers))window.removeEventListener("eleeveon-kpi-review-"+key,fn);};});
 async function confirm(){
  if(!selected||!priorReady||lock.current||!dev||prior&&!notes.trim())return;
  lock.current=true;setSaving(true);setFormError("");
  try{const result=await apiClient<KpiReview>(base,{method:"POST",body:{goalId:selected.id,goalVersion:selected.version,previousReviewId:prior?.id??null,notes:notes.trim()}});if(!current())return;if(result.goalId!==selected.id)throw Error("Unexpected review response.");setOpen(false);setNotes("");setDetail(result);if(cursor===undefined)void load(applied,undefined);else{setBack([]);setCursor(undefined);}}
  catch(e){if(current())setFormError(err(e));}
  finally{lock.current=false;if(current())setSaving(false);}
 }
 const nextPage=()=>{if(next){setBack(b=>[...b,cursor]);setCursor(next);}};
 const prevPage=()=>{if(back.length){setCursor(back.at(-1));setBack(b=>b.slice(0,-1));}};
 return <div>
  {filter&&<div className="po-filter"><label>Search<input value={draft.q} maxLength={200} onChange={e=>setDraft(d=>({...d,q:e.target.value}))}/></label><label>Goal<select value={draft.goalId} onChange={e=>setDraft(d=>({...d,goalId:e.target.value}))}><option value="">All goals</option>{goals.map(g=><option key={g.id} value={g.id}>{titleOf(g)}</option>)}</select></label><label>Period<select value={draft.period} onChange={e=>setDraft(d=>({...d,period:e.target.value}))}><option value="">All periods</option>{REVIEW_PERIODS.map(p=><option key={p}>{p}</option>)}</select></label><button onClick={()=>apply(empty)}>Clear</button><button className="po-primary" onClick={()=>apply(draft)}>Apply</button></div>}
  {more&&<div className="po-actions"><button onClick={()=>void load()}>Refresh</button><button onClick={download}>Export CSV (displayed)</button><button onClick={print}>Print</button>{["table","list","auto"].map(v=><button key={v} className={layout===v?"active":""} onClick={()=>setLayout(v)}>{v==="auto"?"Automatic":v==="table"?"Table":"List"}</button>)}<button onClick={()=>setMore(false)}>Close</button></div>}
  <div className="po-actions po-list-heading"><span>{applied.q||applied.period||applied.goalId?"Filtered reviews":"Confirmed reviews"} · {rows.length} displayed</span>{dev&&<button onClick={()=>start(applied.goalId)}>Record review</button>}</div>
  {error&&<div className="po-error" role="alert">{error} <button onClick={()=>void load()}>Retry</button></div>}
  {busy?<div className="po-state">Loading reviews…</div>:!error&&!rows.length?<div className="po-state">No confirmed reviews.</div>:rows.length>0&&<div className={"po-table po-layout-"+layout}><table><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}<th>Actions</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}>{rowValues(r).map((v,i)=><td key={i} data-label={columns[i]}>{i===0?<b>{v}</b>:i===5?<Outcome r={r}/>:v}</td>)}<td data-label="Actions"><button onClick={()=>setDetail(r)}>View</button>{dev&&eligible.some(g=>g.id===r.goalId)&&<button onClick={()=>start(r.goalId)}>New revision</button>}</td></tr>)}</tbody></table></div>}
  {(next||back.length>0)&&<div className="po-actions"><button disabled={busy||!back.length} onClick={prevPage}>Previous</button><span>Page {back.length+1}</span><button disabled={busy||!next} onClick={nextPage}>Next</button></div>}
  {detail&&<BranchViewportPortal><div className="ba-modal-backdrop"><div className="ba-modal po-dialog po"><header><b>{detail.title} · Revision {detail.revision}</b><button aria-label="Close review" onClick={()=>setDetail(null)}>×</button></header><div className="po-dialog-body"><dl className="po-details">
   {([["KPI",detail.metric+(detail.metricKey?" · "+detail.metricKey:"")],["Period",detail.start+" – "+detail.end],["Scope",rowValues(detail)[1]],["Goal revision",String(detail.goalVersion)],["Target",rowValues(detail)[3]],["Actual",rowValues(detail)[4]],["Preferred direction",detail.direction],["Result",detail.outcome],["Source count",String(detail.count)],["Confirmed by",detail.reviewerName],["Confirmed at",time(detail.createdAt)],["Observations",detail.notes||"—"],["Measurement note",detail.reason||"—"]] as [string,string][]).map(([k,v])=><React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}
  </dl></div><footer><button onClick={()=>setDetail(null)}>Close</button></footer></div></div></BranchViewportPortal>}
  {open&&<BranchViewportPortal><div className="ba-modal-backdrop"><form className="ba-modal po-dialog po" onSubmit={e=>{e.preventDefault();void confirm();}}><header><b>Confirm period review</b><button type="button" aria-label="Close form" disabled={saving} onClick={()=>setOpen(false)}>×</button></header><div className="po-dialog-body">
   {formError&&<div className="po-error" role="alert">{formError} <button type="button" onClick={()=>{onReload();void loadPrior(goalId);}}>Reload goal and history</button></div>}
   <div className="po-form-grid"><label className="po-span">Ended goal<select value={goalId} disabled={saving} required onChange={e=>{setPriorReady(false);setGoalId(e.target.value);}}><option value="">Choose goal</option>{eligible.map(g=><option key={g.id} value={g.id}>{titleOf(g)} · {String(g.data.start)} – {String(g.data.end)}</option>)}</select></label>
   {selected&&<><label>Target<input readOnly value={fmt(Number(selected.data.target))+" "+String(selected.data.unit||"")}/></label><label>Next revision<input readOnly value={priorReady?String((prior?.revision||0)+1):"—"}/></label></>}
   <label className="po-span">{prior?"Reason for correction *":"Observations (optional)"}<textarea rows={4} maxLength={6000} value={notes} required={!!prior} disabled={saving} onChange={e=>setNotes(e.target.value)}/></label></div>
   {priorBusy&&<small>Loading review history…</small>}{priorReady&&prior&&<small>Previous review: {fmt(prior.actual)} {prior.unit} · {prior.outcome} · {time(prior.createdAt)}</small>}
   <small>Actuals are calculated by the server when you confirm. Confirmed reviews cannot be edited or deleted; a correction creates a new revision. Review observations are visible to authorized goal viewers.</small>
  </div><footer><button type="button" disabled={saving} onClick={()=>setOpen(false)}>Cancel</button><button className="po-primary" disabled={saving||!selected||!priorReady||!!prior&&!notes.trim()} type="submit">{saving?"Confirming…":prior?"Confirm new revision":"Confirm review"}</button></footer></form></div></BranchViewportPortal>}
 </div>;
}
