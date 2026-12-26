"use client";
import React,{useEffect,useState} from "react";
import {db,type Subject,type SchoolBranchSetting,type GradingStructure} from "../../lib/db/db";
import {useSettings} from "../../context/settings-context";
import {normalizeGpaPolicy,DEFAULT_GPA_POLICY,type GpaPolicy} from "../../lib/grade-points";
import {useBranchWorkspaceScope} from "../../hooks/useBranchWorkspaceScope";

export default function GpaPolicyDialog({systems,onClose}:{systems:GradingStructure[];onClose:()=>void}){
 const scope=useBranchWorkspaceScope(),{updateSettings}=useSettings();
 const [policy,setPolicy]=useState<GpaPolicy>(DEFAULT_GPA_POLICY),[scale,setScale]=useState(""),[subjects,setSubjects]=useState<Subject[]>([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const [query,setQuery]=useState("");
 const key=JSON.stringify([scope.accountId,scope.schoolId,scope.branchId,scope.membership?.id]);
 useEffect(()=>{let live=true;setLoading(true);setError("");void (async()=>{
  if(!scope.accountId||!scope.schoolId||!scope.branchId||scope.role!=="branch_admin")throw Error("Open your branch administrator workspace.");
  const matches=(row:{accountId?:string;schoolId?:string;branchId?:string;isDeleted?:boolean;active?:boolean})=>!row.isDeleted&&row.active!==false&&String(row.accountId)===String(scope.accountId)&&String(row.schoolId)===String(scope.schoolId)&&String(row.branchId)===String(scope.branchId);
  const [settings,allSubjects]=await Promise.all([db.schoolBranchSettings.where("branchId").equals(String(scope.branchId)).toArray(),db.subjects.where("branchId").equals(String(scope.branchId)).toArray()]);
  const row=settings.filter(matches).sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0))[0];
  if(live){const p=normalizeGpaPolicy(row?.gpaPolicy);setPolicy(p);setScale(p.scaleMax===undefined?"":String(p.scaleMax));setSubjects(allSubjects.filter(matches).sort((a,b)=>a.name.localeCompare(b.name)));}
 })().catch(e=>{if(live)setError(e instanceof Error?e.message:String(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[key]);
 const save=async()=>{
  if(saving||loading||!scope.accountId||!scope.schoolId||!scope.branchId||scope.role!=="branch_admin")return;
  try{
   setSaving(true);setError("");
   const max=scale.trim()?Number(scale):undefined;if(max!==undefined&&(!Number.isFinite(max)||max<=0))throw Error("Enter a positive maximum GPA or leave blank to derive it from grade rules.");
   if(policy.method==="percentage-average"&&!policy.percentageGradingStructureId)throw Error("Choose the grading system for the overall percentage.");
   const next=normalizeGpaPolicy({...policy,scaleMax:max});
   await updateSettings({accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId,gpaPolicy:next});
   onClose();
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setSaving(false);}
 };
 const change=(patch:Partial<GpaPolicy>)=>setPolicy(p=>({...p,...patch}));
 const filtered=subjects.filter(s=>s.name.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="ba-modal-backdrop" role="dialog" aria-modal="true" aria-label="GPA configuration"><form className="ba-modal" onSubmit={e=>{e.preventDefault();void save();}}>
 <div className="ba-modal-head"><div><h2>GPA Configuration</h2><p>Overall student GPA · Branch grading policy</p></div><button type="button" onClick={onClose} disabled={saving}>✕</button></div>
 {loading?<section className="ba-note">Opening GPA configuration…</section>:<><section className="ba-form-section"><div className="ba-form">
 <label className="wide"><span>Calculation method</span><select value={policy.method} onChange={e=>change({method:e.target.value as GpaPolicy["method"]})}><option value="subject-mean">Average subject grade points (default)</option><option value="percentage-average">Convert overall percentage average</option><option value="credit-weighted">Credit-weighted grade points</option></select></label>
 <label><span>Maximum GPA</span><input type="number" min="0.01" step="any" placeholder="From grade rules" value={scale} onChange={e=>setScale(e.target.value)}/></label>
 <label><span>Decimal places</span><select value={policy.decimals} onChange={e=>change({decimals:Number(e.target.value)})}>{[0,1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>
 {policy.method==="percentage-average"&&<label className="wide"><span>Overall percentage grading system</span><select value={policy.percentageGradingStructureId||""} onChange={e=>change({percentageGradingStructureId:e.target.value})}><option value="">Select grading system</option>{systems.filter(s=>s.active!==false&&!s.isDeleted).map(s=><option key={String(s.id)} value={String(s.id)}>{s.name}</option>)}</select></label>}
 <label><span>Incomplete results</span><select value={policy.incomplete} onChange={e=>change({incomplete:e.target.value as GpaPolicy["incomplete"]})}><option value="block">Wait until complete</option><option value="exclude">Exclude incomplete</option></select></label>
 <label><span>Absent / exempt results</span><select value={policy.nonparticipation} onChange={e=>change({nonparticipation:e.target.value as GpaPolicy["nonparticipation"]})}><option value="exclude">Exclude non-participation</option><option value="block">Wait until resolved</option></select></label>
 </div></section>
 <section className="ba-form-section"><h3>Subjects</h3><div className="ba-form"><label className="wide"><span>Search subjects</span><input value={query} placeholder="Search subjects" onChange={e=>setQuery(e.target.value)}/></label></div>
 <div style={{maxHeight:220,overflowY:"auto"}}>{filtered.map(s=>{const id=String(s.id);return <div key={id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,borderBottom:"1px solid var(--border,#ddd)",padding:"7px 3px"}}><label style={{display:"flex",alignItems:"center",gap:6,fontSize:12}}><input type="checkbox" checked={!policy.excludedSubjectIds.includes(id)} onChange={e=>change({excludedSubjectIds:e.target.checked?policy.excludedSubjectIds.filter(x=>x!==id):[...policy.excludedSubjectIds,id]})}/>{s.name}</label>{policy.method==="credit-weighted"&&<input aria-label={s.name+" credit override"} style={{width:90}} type="number" min="0.01" max="1000" step="any" placeholder={s.credits?String(s.credits):"Credits"} value={policy.creditOverrides[id]??""} onChange={e=>{const next={...policy.creditOverrides};if(e.target.value&&Number(e.target.value)>0)next[id]=Number(e.target.value);else delete next[id];change({creditOverrides:next});}}/>}</div>;})}</div>
 </section><section className="ba-note">Grade points are entered per rule. GPA uses only applicable results; no grade-point values are generated automatically.</section></>}
 {error&&<section className="ba-note" role="alert">{error}</section>}
 <div className="ba-modal-actions"><button type="button" disabled={saving} onClick={onClose}>Cancel</button><button type="submit" disabled={saving||loading}>{saving?"Saving…":"Save"}</button></div>
 </form></div>;
}
