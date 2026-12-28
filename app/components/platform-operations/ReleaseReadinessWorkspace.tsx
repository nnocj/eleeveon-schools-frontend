"use client";
import React,{useEffect,useRef,useState} from "react";
import {apiClient} from "../../lib/api/apiClient";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
import {printBranchTable} from "../role-portals/shell/BranchTablePrint";

type Check={key:string;label:string;status:"ready"|"blocked"|"warning";detail:string};
type Readiness={checks:Check[];capacity:{active:number;archived:number;reviews:number;auditRows:number;limit:number}|null;ready:boolean;asOf:string};
const color={ready:"#16a34a",warning:"#d97706",blocked:"#dc2626"};
const stamp=(v:string)=>new Date(v).toLocaleString("en-GH",{dateStyle:"medium",timeStyle:"short"});
export default function ReleaseReadinessWorkspace({onRetry}:{onRetry:()=>void}){
 const [result,setResult]=useState<Readiness|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const run=useRef(0),active=useRef(true),generation=useRef(getSessionGeneration()),abort=useRef<AbortController|null>(null);
 const current=()=>active.current&&isSessionGenerationCurrent(generation.current);
 async function load(){
  abort.current?.abort();const controller=new AbortController();abort.current=controller;const seq=++run.current;setBusy(true);setResult(null);setError("");
  try{const data=await apiClient<Readiness>("/platform-operations/readiness",{signal:controller.signal});if(current()&&seq===run.current)setResult(data);}
  catch(e){if(current()&&seq===run.current)setError(e instanceof Error?e.message:"Unable to check release readiness.");}
  finally{if(current()&&seq===run.current)setBusy(false);}
 }
 useEffect(()=>{active.current=true;void load();return()=>{active.current=false;run.current++;abort.current?.abort();};},[]);
 function print(){if(!result)return;printBranchTable({title:"Platform operations readiness",subtitle:"Checked "+stamp(result.asOf),columns:[{key:"label",label:"Check"},{key:"status",label:"Status"},{key:"detail",label:"Details"}],rows:result.checks.map(r=>({label:r.label,status:r.status,detail:r.detail}))});}
 useEffect(()=>{const refresh=()=>void load(),printing=()=>print();window.addEventListener("eleeveon-operations-readiness-refresh",refresh);window.addEventListener("eleeveon-operations-readiness-print",printing);return()=>{window.removeEventListener("eleeveon-operations-readiness-refresh",refresh);window.removeEventListener("eleeveon-operations-readiness-print",printing);};});
 return <div>
  <div className="po-actions po-list-heading"><span>{result?"Checked "+stamp(result.asOf):"Phase 16 database"}</span><div className="po-actions"><button onClick={()=>void load()} disabled={busy}>Check again</button><button onClick={onRetry}>Open operations</button></div></div>
  {error?<div className="po-error" role="alert">{error}<p>Verify that the backend is deployed, the platform account ID is configured and the database connection is available.</p></div>:busy?<div className="po-state">Checking readiness…</div>:result&&<>
   <div className="po-actions"><span className="po-pill" style={{"--po-status":result.ready?color.ready:color.blocked} as React.CSSProperties}>{result.ready?"Database ready":"Action required"}</span>{result.checks.some(c=>c.status==="warning")&&<span className="po-pill" style={{"--po-status":color.warning} as React.CSSProperties}>Capacity warning</span>}<small>Read-only checks. No database changes are made here.</small></div>
   {result.capacity&&<div className="po-kpi-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))"}}>{([["Active records",result.capacity.active],["Archived records",result.capacity.archived],["Confirmed reviews",result.capacity.reviews],["Audit entries",result.capacity.auditRows]] as const).map(([label,value])=><article className="po-card" key={label}><small>{label}</small><div className="po-kpi-value"><strong>{value.toLocaleString("en-GH")}</strong></div></article>)}</div>}
   <div className="po-table po-layout-auto"><table><thead><tr><th>Check</th><th>Status</th><th>Details</th></tr></thead><tbody>{result.checks.map(c=><tr key={c.key}><td data-label="Check"><b>{c.label}</b></td><td data-label="Status"><span className="po-pill" style={{"--po-status":color[c.status]} as React.CSSProperties}>{c.status}</span></td><td data-label="Details">{c.detail}</td></tr>)}</tbody></table></div>
   {!result.ready&&<div className="po-card"><b>Database setup</b><span>Use the Phase 16 deployment instructions and apply <code>prisma/phase16-platform-operations.sql</code> to the intended backend database. Do not reset the database or disable RLS.</span></div>}
  </>}
 </div>;
}
