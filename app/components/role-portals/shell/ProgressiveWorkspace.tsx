"use client";
import React,{createContext,useCallback,useContext,useEffect,useMemo,useState} from "react";
import {prepareProgressiveScope,readProgressiveProgress,type ProgressiveFocus,type ProgressiveProgress,type WorkspaceBootstrapMembership} from "../../../lib/sync/workspaceBootstrap";
import {isSyncTable} from "../../../lib/sync/syncTables";
import {isTransientSyncFailure} from "../../../lib/sync/syncRecovery";
import {WorkspacePickerTrail} from "../assessments/WorkspacePickerCards";

const managed = new Set(["assessmentEntries","assessmentEntry","students","teacherStudents","reportsWorkspace","financeWorkspace","certificatesWorkspace","studentReports","broadsheets","reportRemarks","studentAttendance"]);
export function isProgressiveWorkspaceRoute(route:string,role?:unknown) {
  return managed.has(route) && ["branch_admin","teacher","accountant"].includes(String(role||"").toLowerCase().replace(/-/g,"_"));
}
const basic = ["classes","academicPeriods","academicStructures"];
const academic = [...basic,"classSubjects","classTeachers","subjects","teachers"];
const assessmentSetup = ["assessmentStructures","assessmentStructureItems","assessmentApplicabilities","assessmentComponents","gradingStructures","gradeRules"];
export function progressiveFoundation(route:string,teacher:boolean):string[] {
  const report = /report|broadsheet|attendance/i.test(route);
  const scores = /assessment/i.test(route);
  const tables = report||scores ? academic : basic;
  return [...new Set([...tables,...(!teacher?["organizations"]:[]),...(teacher?["teachers","classTeachers","classSubjects","subjects"]:[]),...(route==="financeWorkspace"?["currencies","schoolCurrencySettings"]:[])])].filter(isSyncTable);
}
const roster=["students","studentEnrollments"];
const results=[...roster,...assessmentSetup,"assessmentEntries","computedResults","reportCards","reportCardItems","studentAttendanceSummaries","attendance","reportCardTemplates","reportCardTemplateSettings","reportCardTemplateAssignments","mediaAssets"];
const finances=[...roster,"feeStructures","studentFeeInvoices","studentFeeInvoiceItems","studentFeePayments","payments","mediaAssets"];
type Kind="scores"|"students"|"reports"|"broadsheets"|"remarks"|"attendance"|"finance"|"incomes"|"expenses"|"certificate-roster"|"certificate-assessment"|"certificate-teachers"|"none";
function scopeTables(kind:Kind,teacher:boolean):string[] {
  let tables:string[]=[];
  switch(kind) {
    case "scores": tables=[...roster,...assessmentSetup,"assessmentEntries","computedResults","mediaAssets",...(!teacher?["curriculums","curriculumPathways","curriculumSubjects"]:[])];break;
    case "students":tables=[...roster,"mediaAssets",...(!teacher?["parents","studentParents","teachers"]:[])];break;
    case "reports":case "broadsheets":case "remarks":tables=[...results,...(!teacher?["studentParents","parents","studentReportSnapshots"]:[])];break;
    case "attendance":tables=[...roster,"attendance","studentAttendanceSummaries","mediaAssets"];break;
    case "finance":tables=finances;break;
    case "incomes":case "expenses":tables=[kind,"mediaAssets"];break;
    case "certificate-assessment":tables=[...academic,...results,"schoolBranchSettings"];break;
    case "certificate-roster":tables=[...roster,"teachers","mediaAssets"];break;
    case "certificate-teachers":tables=["teachers","mediaAssets"];break;
  }
  return [...new Set(tables)].filter(isSyncTable).sort();
}
const ready:ProgressiveProgress={status:"complete",done:0,total:null,offset:0};
type Status = {key:string;value:ProgressiveProgress;retry:()=>void;online:boolean};
const Ctx=createContext<{membership:WorkspaceBootstrapMembership|null;enabled:boolean;canDownload:boolean;report:(s:Status|null)=>void}|null>(null);
export function ProgressiveWorkspaceProvider({membership,enabled,canDownload,children}:{membership:WorkspaceBootstrapMembership|null;enabled:boolean;canDownload:boolean;children:React.ReactNode}) {
  const [state,setState]=useState<Status|null>(null);
  const report=useCallback((s:Status|null)=>setState(s),[]);
  const ctx=useMemo(()=>({membership,enabled,canDownload,report}),[membership,enabled,canDownload,report]);
  return <Ctx.Provider value={ctx}>
    {enabled&&state&&state.value.status!=="complete"&&<div className="role-priority-sync-note report-no-print" role="status" aria-live="polite" style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
      {state.value.status==="downloading"&&<span className="role-priority-sync-dot" aria-hidden="true"/>}
      <span>{state.value.status==="failed"?"Download paused":!state.online?"Offline · saved records":state.value.status==="paused"?"Download paused":"Downloading records"}{state.value.total!==null? ` · ${state.value.done.toLocaleString()} / ${state.value.total.toLocaleString()}`:""}</span>
      {state.value.total!==null&&state.value.total>0&&<progress aria-label="Record download progress" value={state.value.done} max={state.value.total} style={{width:90,height:5,accentColor:"var(--primary-color)"}}/>}
      {state.online&&(state.value.status==="failed"||state.value.status==="paused")&&<button type="button" onClick={state.retry}>Resume</button>}
    </div>}
    <div data-progressive-incomplete={enabled&&state&&state.value.status!=="complete"?"true":undefined} style={{display:"contents"}}>{children}</div>
  </Ctx.Provider>;
}
export function useProgressiveScope(kind:Kind,classId?:string|null,classSubjectId?:string|null) {
  const ctx=useContext(Ctx);
  const m=ctx?.membership;
  const teacher=String(m?.role||"").toLowerCase()==="teacher";
  const tables=useMemo(()=>scopeTables(kind,teacher),[kind,teacher]);
  // "All", unassigned recipients and group filters are branch-wide scopes.
  const cls=classId && !["all","__unassigned__","unassigned","auto"].includes(classId)?classId:undefined;
  const sub=cls&&classSubjectId&&!["all","auto"].includes(classSubjectId)?classSubjectId:undefined;
  const focus=useMemo<ProgressiveFocus>(()=>({...(cls?{classId:cls}:{}),...(sub?{classSubjectId:sub}:{})}),[cls,sub]);
  const id=[m?.accountId,m?.id,m?.role,m?.schoolId,m?.branchId,m?.teacherId,tables.join(","),cls,sub].join("|");
  const enabled=Boolean(ctx?.enabled&&m&&tables.length);
  const [online,setOnline]=useState(()=>typeof navigator==="undefined"||navigator.onLine);
  const [revision,bump]=useState(0);
  const [status,setStatus]=useState<{key:string;value:ProgressiveProgress}|null>(null);
  const retry=useCallback(()=>bump(n=>n+1),[]);
  useEffect(()=>{const changed=()=>setOnline(navigator.onLine);window.addEventListener("online",changed);window.addEventListener("offline",changed);return()=>{window.removeEventListener("online",changed);window.removeEventListener("offline",changed);};},[]);
  const fallback=()=>{try{return enabled&&m?readProgressiveProgress(m,tables,focus):ready;}catch{return {status:"waiting",done:0,total:null,offset:0} as ProgressiveProgress;}};
  const value=enabled?(status?.key===id?status.value:fallback()):ready;
  const report=ctx?.report;
  useEffect(()=>{
    if(!enabled||!m){report?.(null);return;}
    let active=true;
    let backoff:number|undefined;
    const update=(p:ProgressiveProgress)=>{if(active){setStatus({key:id,value:p});report?.({key:id,value:p,retry,online});
      if(p.status==="failed"&&online&&p.error&&isTransientSyncFailure(new Error(p.error))) {window.clearTimeout(backoff);backoff=window.setTimeout(retry,60000);}
    }};
    const initial=fallback();update(initial);
    if(online&&ctx?.canDownload&&initial.status!=="complete") {
      const timer=window.setTimeout(()=>{void prepareProgressiveScope(m,tables,focus,{isCurrent:()=>active,onProgress:update}).catch(error=>update({...initial,status:"failed",error:String(error)}));},40);
      return()=>{active=false;window.clearTimeout(timer);window.clearTimeout(backoff);report?.(null);};
    }
    return()=>{active=false;window.clearTimeout(backoff);report?.(null);};
    // Primitive identity prevents repeated pulls on ordinary context rerenders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[id,enabled,ctx?.canDownload,online,revision,report,retry]);
  return {ready:value.status==="complete",progress:value,online,retry};
}
export function ScopeDownloadGate({back,onBack,context}:{back?:string;onBack?:()=>void;context?:string}) {
  return <section data-progressive-blocked="true" className="report-no-print">
    {onBack&&<WorkspacePickerTrail back={{label:back||"Classes",onClick:onBack}} context={context}/>}
    <div className="role-module-first-download-card" role="status" style={{margin:"12px auto",maxWidth:420}}>
      <strong>Preparing records</strong>
      <p>Saved records will be ready here when this selection finishes downloading.</p>
    </div>
  </section>;
}
