"use client";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {db} from "../../../lib/db/db";
import {readFinanceAssessmentPreview,type FinanceAssessmentPreviewResponse} from "../../../lib/sync/financeAssessmentPreview";
import {readFinancePortalMembership} from "../../../lib/sync/financePortalMembership";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../../lib/auth/sessionGeneration";
import {sameReportScope} from "../../../lib/assessments/contextReportSelection";
import type {Scope} from "../../../lib/sync/financeAssessmentOutbox";
import type {ReportEngineDataset} from "../reports/engine/report-types";
import {certificateBasisResults,certificateContextOptions,emptyBasis,matchesCertificateBasis,type Basis,type BasisResult} from "./certificateAssessmentBasis";
const tableNames=["schools","branches","schoolBranchSettings","academicStructures","academicPeriods","students","teachers","parents","studentParents","classes","subjects","classSubjects","studentEnrollments","classTeachers","assessmentApplicabilities","assessmentStructures","assessmentStructureItems","assessmentEntries","gradingStructures","gradeRules","attendance","studentAttendanceSummaries","computedResults","reportCards","reportCardItems"] as const;
export type AppliedCertificateBasis={basis:Basis;label:string;values:Map<string,number>;eligible:Set<string>};
type Tenant={accountId:string;schoolId:string;branchId:string};
async function readDataset(scope:Tenant):Promise<ReportEngineDataset>{
 const data=await Promise.all(tableNames.map(async name=>{
  const rows=await db.table(name).where("accountId").equals(scope.accountId).toArray();
  return [name,rows.filter(r=>!r.isDeleted&&(name==="schools"?r.id===scope.schoolId:name==="branches"?r.id===scope.branchId:r.schoolId===scope.schoolId&&r.branchId===scope.branchId))] as const;
 }));
 return Object.fromEntries(data) as unknown as ReportEngineDataset;
}
export default function CertificateBasisFilter({scope,classIds,ready,draft,onDraft,onApply,onCancel,revision,refreshData}:{scope:Tenant;classIds:string[];ready:boolean;draft:Basis;onDraft:(v:Basis)=>void;onApply:(v:AppliedCertificateBasis|null)=>void;onCancel:()=>void;revision:number|string;refreshData:()=>void}){
 const [data,setData]=useState<ReportEngineDataset>(),[cloud,setCloud]=useState<FinanceAssessmentPreviewResponse>(),[busy,setBusy]=useState(false),[error,setError]=useState(""),[localError,setLocalError]=useState("");
 const generation=useRef(0);
 const live=()=>{const m=readFinancePortalMembership(scope.accountId);if(m.role!=="branch_admin"||m.schoolId!==scope.schoolId||m.branchId!==scope.branchId)throw Error("Assessment access changed.");return {...scope,membershipId:m.membershipId,role:"branch_admin" as const} satisfies Scope;};
 useEffect(()=>{let current=true;if(draft.assessment==="manual"||!ready){setData(undefined);return;}void readDataset(scope).then(d=>{if(current){setData(d);setLocalError("");}}).catch(e=>{if(current)setLocalError(e instanceof Error?e.message:"Unable to read reports.");});return()=>{current=false;};},[ready,draft.assessment==="manual",scope.accountId,scope.schoolId,scope.branchId,revision]);
 useEffect(()=>()=>{generation.current++;},[]);
 async function loadOther(){const ticket=++generation.current;setBusy(true);setError("");try{const actual=live(),session=getSessionGeneration(),resp=await readFinanceAssessmentPreview();if(ticket!==generation.current||!isSessionGenerationCurrent(session)||!sameReportScope(actual,resp)||!sameReportScope(live(),resp))return;setCloud(resp);}catch(e){if(ticket===generation.current){setCloud(undefined);setError(e instanceof Error?e.message:"Could not load assessments. Reconnect and retry.");}}finally{if(ticket===generation.current)setBusy(false);}}
 const scopeKey:Scope={...scope,role:"branch_admin",membershipId:cloud?.membershipId??""};
 const options=useMemo(()=>data&&cloud?certificateContextOptions(cloud.records,scopeKey,data,classIds):[],[data,cloud,classIds.join("|")]);
 const periods=data?.academicPeriods.slice().sort((a,b)=>String(b.startDate).localeCompare(String(a.startDate)))??[];
 const periodLabel=(id:string)=>{const p=periods.find(p=>p.id===id);return p?[data?.academicStructures.find(a=>a.id===p.academicStructureId)?.name,p.name].filter(Boolean).join(" · "):id;};
 useEffect(()=>{if(draft.assessment==="continuous"&&data&&!draft.period){const id=data.schoolBranchSettings[0]?.currentAcademicPeriodId;const period=periods.find(p=>p.id===id)??periods[0];if(period)onDraft({...draft,period:period.id});}},[data,draft.assessment,draft.period]);
 const {result,problem}=useMemo<{result?:BasisResult;problem:string}>(()=>{if(data&&draft.assessment!=="manual"&&draft.assessment!=="other")try{return {result:certificateBasisResults(data,scopeKey,cloud?.records??[],classIds,draft),problem:""};}catch(e){return {problem:e instanceof Error?e.message:"Unable to compute results."};}return {problem:""};},[data,cloud,classIds.join("|"),draft.assessment,draft.period,draft.metric]);
 const match=result?[...result.values].filter(([,v])=>matchesCertificateBasis(draft,v)):[],metric=result?.metrics.find(m=>m.id===draft.metric);
 const valid=draft.assessment==="manual"||!!result&&!!metric&&ready&&!!draft.minimum.trim()&&Number.isFinite(Number(draft.minimum))&&(draft.comparison!=="between"||!!draft.maximum.trim()&&Number.isFinite(Number(draft.maximum))&&Number(draft.minimum)<=Number(draft.maximum))&&!!(draft.assessment==="continuous"?draft.period:options.find(o=>o.id===draft.assessment))&&!problem&&!result.warning;
 function patch(value:Partial<Basis>){onDraft({...draft,...value});}
 return <><label>Certificate basis<select value={draft.assessment} onChange={e=>patch({assessment:e.target.value,metric:"average",period:""})}><option value="manual">Manual selection</option><option value="continuous">Continuous assessment</option><option value="other">Mock / other assessment</option>{draft.assessment!=="manual"&&draft.assessment!=="continuous"&&draft.assessment!=="other"&&!options.some(o=>o.id===draft.assessment)&&<option value={draft.assessment}>Previous assessment · reload results</option>}{options.map(o=><option key={o.id} value={o.id}>{o.name} · {periodLabel(o.periodId)}</option>)}</select></label>
 {draft.assessment!=="manual"&&<>{!ready?<div role="status">Preparing report records… <button type="button" onClick={refreshData}>Resume</button></div>:localError?<div role="alert">{localError}</div>:!data?<small>Reading report records…</small>:<>
 <button type="button" disabled={busy} onClick={()=>void loadOther()}>{busy?"Loading assessments…":cloud?"Refresh other assessments":"Load mock and other assessments"}</button>{error&&<small role="status">{error}</small>}
 {draft.assessment==="other"&&cloud&&<label>Assessment<select value="" onChange={e=>patch({assessment:e.target.value})}><option value="">Choose assessment</option>{options.map(o=><option key={o.id} value={o.id}>{o.name} · {periodLabel(o.periodId)}</option>)}</select></label>}{draft.assessment==="continuous"&&<label>Academic period<select value={draft.period} onChange={e=>patch({period:e.target.value})}><option value="">Choose period</option>{periods.map(p=><option key={p.id} value={p.id}>{periodLabel(p.id)}</option>)}</select></label>}
 <label>Result basis<select value={draft.metric} onChange={e=>{const metric=e.target.value;patch({metric,comparison:metric==="position"||metric.startsWith("aggregateRank:")?"atMost":draft.comparison,minimum:metric==="position"||metric.startsWith("aggregateRank:")?"3":draft.minimum});}}>{!result?.metrics.some(m=>m.id===draft.metric)&&<option value={draft.metric}>Select result basis</option>}{result?.metrics.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
 <label>Condition<select value={draft.comparison} onChange={e=>patch({comparison:e.target.value as Basis["comparison"]})}><option value="atLeast">At least (≥)</option><option value="atMost">At most (≤)</option><option value="exact">Exactly</option><option value="between">Between (inclusive)</option></select></label>
 <label>{draft.comparison==="between"?"From":"Value"}<input type="number" step="any" value={draft.minimum} onChange={e=>patch({minimum:e.target.value})}/></label>{draft.comparison==="between"&&<label>To<input type="number" step="any" value={draft.maximum} onChange={e=>patch({maximum:e.target.value})}/></label>}
 {result?.warning||problem?<small role="alert">{result?.warning||problem}</small>:result&&<small role="status">{match.length} eligible · {result.population-result.values.size} without a complete result for this basis</small>}</>}</>}
 <button type="button" className="cert-primary" disabled={!valid||busy} onClick={()=>{if(draft.assessment==="manual"){onApply(null);return;}if(!result||!metric)return;onApply({basis:draft,label:(draft.assessment==="continuous"?"Continuous assessment":options.find(o=>o.id===draft.assessment)?.name||"Assessment")+" · "+metric.label,values:result.values,eligible:new Set(match.map(([id])=>id))});}}>Done</button></>;
}
