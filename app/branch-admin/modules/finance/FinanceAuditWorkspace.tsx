"use client";
import React,{useEffect,useRef,useState} from "react";
import {useBranchWorkspaceScope} from "../../../hooks/useBranchWorkspaceScope";
import {printBranchTable} from "../../../components/role-portals/shell/BranchTablePrint";
import {useRegisterBranchWorkspaceToolbar,type BranchToolbarHandlers} from "../../../components/role-portals/shell/BranchWorkspaceToolbar";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../../lib/auth/sessionGeneration";
import {readFinancePortalMembership} from "../../../lib/sync/financePortalMembership";
import {getAccountId} from "../../../lib/sync/syncConfig";
import {syncHttp} from "../../../lib/sync/syncHttp";
import {IS_INDEPENDENT_RUNTIME,isIndependentPwaRoute} from "../../../lib/independent/runtimeMode";
import {db} from "../../../lib/db/db";
import {FINANCE_TABLE_LABELS,RECONCILIATION_TABLES,financeReconciliation,safeFinanceCsv,type AuditRow,type Reconciliation} from "../../../lib/finance/financeAuditCore";

type Scope={accountId:string;schoolId:string;branchId:string;membershipId:string};
import {AUDIT_AREA_LABEL,AUDIT_TABLE_LABELS,auditEventTimes,auditRecordName,devicePendingEvent,type AuditArea,type EventRow} from "../../../lib/audit/recordAudit";

type History=Scope&{events:EventRow[];nextCursor:string|null};
type Ledger=Scope&{report:Reconciliation|null;asOf:string;limit?:number};
const date=(v:string|null|undefined)=>{const d=new Date(v||"");return Number.isFinite(d.getTime())?d.toLocaleString():"—";};
const money=(v:number)=>v.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
const label=(s:string)=>FINANCE_TABLE_LABELS[s]||AUDIT_TABLE_LABELS.students[s]||AUDIT_TABLE_LABELS.teachers[s]||s;
const text=(v:unknown)=>v===null||v===undefined?"—":typeof v==="object"?JSON.stringify(v):String(v);
const download=(name:string,content:string,type:string)=>{
  const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
const scoped=(row:AuditRow,s:Scope)=>row.accountId===s.accountId&&row.schoolId===s.schoolId&&row.branchId===s.branchId;
const fieldsFor=(event:EventRow)=>{
  const keys=[...new Set([...Object.keys(event.before||{}),...Object.keys(event.after||{})])];
  return keys.filter(k=>JSON.stringify(event.before?.[k])!==JSON.stringify(event.after?.[k]));
};
function Details({event}:{event:EventRow}){
  const keys=fieldsFor(event);
  return <details className="fa-details"><summary>Details</summary>
    {event.metadata?.source==="device-pending"&&<small>Latest local revision only; server acceptance is not confirmed.</small>}
    {event.metadata?.previousScopeOmitted===true&&<small>Previous branch values are not included in this workspace.</small>}
    {event.metadata?.retainedFieldsOnly===true&&<small>Only selected record fields are retained. Private profile values are omitted.</small>}
    {event.action==="conflict"&&<small>The proposed values were rejected; the server record was not changed.</small>}
    <div className="fa-detail-grid"><div className="fa-detail-head"><b>Field</b><span>Before</span><span>After</span></div>{keys.map(k=><div key={k}><b>{k.replace(/([A-Z])/g," $1")}</b><span>{text(event.before?.[k])}</span><span>{text(event.after?.[k])}</span></div>)}</div>
    {!keys.length&&<small>No differences in the retained audit fields.</small>}
    <small>Record: {event.entityId} · Event: {event.id}</small>
    <small>Device: {event.deviceId||"—"} · Source: {text(event.metadata?.source)} · Revision: {text(event.metadata?.beforeVersion)} → {text(event.metadata?.afterVersion)}</small>
    {event.metadata?.reportedLocalMembershipId!=null&&<small>Device-reported membership: {text(event.metadata.reportedLocalMembershipId)}</small>}
    {event.metadata?.reportedLocalUserId!=null&&<small>Device-reported user: {text(event.metadata.reportedLocalUserId)}{event.metadata?.reportedSameUser===false?" (differs from server submitter)":""}</small>}
    {event.metadata?.reportedLocalAction!=null&&<small>Device-reported action: {text(event.metadata.reportedLocalAction)}</small>}
  </details>;
}
function FinanceAuditInner({scope,area}:{scope:Scope;area:AuditArea}){
  const people=area!=="finance",areaTitle=AUDIT_AREA_LABEL[area];
  const [tab,setTab]=useState<"reconcile"|"history"|"cashbook">(people?"history":"reconcile");
  const [historySource,setHistorySource]=useState<"cloud"|"device">("cloud");
  const [source,setSource]=useState<"device"|"cloud">("device");
  const [report,setReport]=useState<Reconciliation|null>(null);
  const [asOf,setAsOf]=useState("");
  const [events,setEvents]=useState<EventRow[]>([]);
  const [next,setNext]=useState<string|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false), [error,setError]=useState("");
  const [showFilter,setShowFilter]=useState(false),[showMore,setShowMore]=useState(false);
  const [from,setFrom]=useState(""),[to,setTo]=useState(""),[table,setTable]=useState(""),[action,setAction]=useState(""),[record,setRecord]=useState(""),[query,setQuery]=useState("");
  const [severity,setSeverity]=useState(""),[currency,setCurrency]=useState("");
  const [page,setPage]=useState(0);
  const controller=useRef<AbortController|null>(null), seq=useRef(0);
  const independent=IS_INDEPENDENT_RUNTIME||isIndependentPwaRoute();
  // Cancel outstanding requests on scope change/unmount, not merely hide results.
  useEffect(()=>()=>{seq.current++;controller.current?.abort();},[]);
  const check=(g:number,n:number)=>{
    if(seq.current!==n||!isSessionGenerationCurrent(g)||getAccountId()!==scope.accountId)throw Error("Workspace changed.");
  };
  const verifyCloud=(result:Scope,g:number,n:number)=>{
    check(g,n);
    const member=readFinancePortalMembership(scope.accountId);
    if(result.membershipId!==scope.membershipId||member.membershipId!==scope.membershipId||member.schoolId!==scope.schoolId||member.branchId!==scope.branchId||!(people?["branch_admin"]:["branch_admin","accountant"]).includes(member.role)||!scoped(result as unknown as AuditRow,scope))throw Error("The audit response belongs to another workspace.");
  };
  const start=()=>{controller.current?.abort();controller.current=new AbortController();setBusy(true);setError("");const n=++seq.current;return {n,g:getSessionGeneration(),signal:controller.current.signal};};
  async function reconcile(target:"device"|"cloud"){
    const {n,g,signal}=start();setReport(null);setPage(0);setAsOf("");setSource(target);
    try{
      if(target==="cloud"){
        const result=await syncHttp<Ledger>("/finance/audit/reconcile?"+new URLSearchParams({membershipId:scope.membershipId}),{signal});
        verifyCloud(result,g,n);
        if(!result.report)throw Error("The cloud ledger exceeds the current "+(result.limit||12000)+"-record safety limit. No partial totals were generated.");
        setReport(result.report);setAsOf(result.asOf);
      }else{
        const data:Record<string,AuditRow[]>={};let pending=0;
        // Read a single transaction for consistent local invoice/receipt snapshots.
        await db.transaction("r",RECONCILIATION_TABLES.map(t=>db.table(t)),async()=>{
          for(const t of RECONCILIATION_TABLES){
            const list=(await db.table(t).where("accountId").equals(scope.accountId).toArray() as AuditRow[]).filter(r=>scoped(r,scope));
            data[t]=list;pending+=list.filter(r=>["0","2","3","pending","failed","conflict","error"].includes(String(r.synced??"").toLowerCase())).length;
          }
        });check(g,n);
        const snapshot=financeReconciliation(data);snapshot.pending=pending;
        setReport(snapshot);setAsOf(new Date().toISOString());
      }
    }catch(e){if(seq.current===n)setError(e instanceof Error?e.message:"Unable to check the ledger.");}finally{if(seq.current===n)setBusy(false);}
  }
  async function history(cursor?:string){
    setHistorySource("cloud");setPage(0);if(action==="change")setAction("");
    const {n,g,signal}=start();if(!cursor){setEvents([]);setLoaded(false);setNext(null);}
    try{
      const params=new URLSearchParams({membershipId:scope.membershipId,area});
      for(const [k,v] of Object.entries({from,to,table,action:action==="change"?"":action,record,cursor:cursor||""}))if(v.trim())params.set(k,v.trim());
      const result=await syncHttp<History>("/finance/audit/events?"+params,{signal});verifyCloud(result,g,n);
      if(!Array.isArray(result.events))throw Error("Invalid audit response.");
      setEvents(result.events);setLoaded(true);setNext(result.nextCursor);
    }catch(e){if(seq.current===n)setError(e instanceof Error?e.message:"Unable to load history.");}finally{if(seq.current===n)setBusy(false);}
  }
  async function deviceChanges(){
    const {n,g}=start();setHistorySource("device");if(action==="conflict")setAction("");setEvents([]);setLoaded(false);setNext(null);setPage(0);
    try{
      // On-demand, scoped read; no polling, no sync calls, and no mutation.
      const tables=Object.keys(AUDIT_TABLE_LABELS[area]);
      const rows:EventRow[]=[];
      await db.transaction("r",tables.map(t=>db.table(t)),async()=>{
        for(const name of tables){
          const local=await db.table(name).where("accountId").equals(scope.accountId).toArray() as AuditRow[];
          for(const row of local){
            if(!scoped(row,scope))continue;
            const event=devicePendingEvent(name,row);if(event)rows.push(event);
          }
        }
      });
      check(g,n);
      rows.sort((a,b)=>Number(b.metadata?.clientUpdatedAt||0)-Number(a.metadata?.clientUpdatedAt||0));
      setEvents(rows);setLoaded(true);
    }catch(e){if(seq.current===n)setError(e instanceof Error?e.message:"Unable to inspect device changes.");}finally{if(seq.current===n)setBusy(false);}
  }
  // Never run cloud history/reconciliation in the background. No extra sync polling.
  const switchTab=(t:typeof tab)=>{controller.current?.abort();seq.current++;setBusy(false);setError("");setTab(t);setQuery("");setTable("");setPage(0);setShowFilter(false);setShowMore(false);};
  // A dirty history filter invalidates any previously fetched page and cursor.
  const historyDirty=()=>{if(tab==="history"){controller.current?.abort();seq.current++;setBusy(false);setLoaded(false);setEvents([]);setNext(null);setError("");}setPage(0);};
  const matches=(...values:unknown[])=>!query.trim()||values.some(v=>String(v??"").toLowerCase().includes(query.trim().toLowerCase()));
  const shownEvents=events.filter(e=>{
    if(historySource==="device"){
      const day=auditEventTimes(e).deviceTime?.slice(0,10)||"";
      if((from&&(!day||day<from))||(to&&(!day||day>to))||(table&&e.entityType!==table)||(action&&e.action!==action)||(record&&e.entityId!==record.trim()))return false;
    }
    return matches(e.actorEmail,e.actorUserId,e.metadata?.reportedLocalUserId,e.metadata?.reportedLocalMembershipId,e.entityId,e.action,label(e.entityType),text(e.after),text(e.before));
  });
  const shownIssues=(report?.issues||[]).filter(i=>(!table||i.table===table)&&(!severity||i.severity===severity)&&matches(i.code,i.message,i.reference,i.recordId));
  const shownBook=(report?.cashbook||[]).filter(r=>(!from||r.date>=from)&&(!to||r.date<=to)&&(!currency||r.currency===currency)&&matches(r.date,r.currency,r.method));
  const pageSize=50,pageRows=(tab==="cashbook"?shownBook:shownIssues).slice(page*pageSize,(page+1)*pageSize);
  const visibleEvents=historySource==="device"?shownEvents.slice(page*pageSize,(page+1)*pageSize):shownEvents;
  const filePrefix="eleeveon-"+area+"-"+tab+"-"+new Date().toISOString().slice(0,10);
  function exportCsv(){
    const info=[["Branch",scope.branchId],["Source",tab==="history"?(historySource==="cloud"?"Cloud audit (displayed page)":"Device pending snapshot (displayed page)"):source==="cloud"?"Cloud reconciliation":"Device snapshot"],["As of",tab==="history"?new Date().toISOString():asOf],[]];
    const rows=tab==="history"?[["Reported device time (UTC)","Server event time (UTC)","Server outcome","Action","Record type","Record ID","Authenticated submitter","Role","Device","Device-reported user ID","Device-reported membership ID","Device status","Before","After","Event ID"],...visibleEvents.map(e=>{const t=auditEventTimes(e);return [t.deviceTime,t.serverTime,t.outcome,e.action,label(e.entityType),e.entityId,e.actorEmail||e.actorUserId,e.actorRole,e.deviceId,e.metadata?.reportedLocalUserId,e.metadata?.reportedLocalMembershipId,e.metadata?.syncStatus,JSON.stringify(e.before||null),JSON.stringify(e.after||null),e.id];})]:
      tab==="cashbook"?[["Date","Currency","Method","Fee receipts","Other income","Expenses"],...shownBook.map(r=>[r.date,r.currency,r.method,r.fees,r.income,r.expense])]:
      [["Severity","Type","Record ID","Reference","Issue","Details"],...shownIssues.map(r=>[r.severity,label(r.table),r.recordId,r.reference,r.code,r.message])];
    download(filePrefix+".csv","\uFEFF"+safeFinanceCsv([...info,...rows]),"text/csv;charset=utf-8");setShowMore(false);
  }
  function exportEvidence(){
    download(filePrefix+".json",JSON.stringify({scope,source:tab==="history"?historySource:source,asOf:tab==="history"?new Date().toISOString():asOf,
      ...(tab==="history"?{filters:{from,to,table,action,record,query},events:visibleEvents.map(e=>({...e,times:auditEventTimes(e)})),morePages:Boolean(next)||historySource==="device"&&(page+1)*pageSize<shownEvents.length}:{report,filters:{from,to,table,severity,currency,query}})},null,2),"application/json");setShowMore(false);
  }
  function printAudit(){
    if(tab==="history"?!loaded:!report)return;
    const columns=tab==="history"?["Device time (reported)","Server event time / outcome","Action","Record","Submitted by","Details"]:tab==="cashbook"?["Date","Currency","Method","Fee receipts","Other income","Expenses"]:["Level","Record","Finding"];
    const rows=tab==="history"?visibleEvents.map(e=>{const t=auditEventTimes(e);return [date(t.deviceTime),date(t.serverTime)+" · "+t.outcome,e.action,label(e.entityType)+" · "+auditRecordName(e),e.actorEmail||e.actorUserId||"Not confirmed",fieldsFor(e).map(k=>k+": "+text(e.before?.[k])+" → "+text(e.after?.[k])).join("; ")];}):tab==="cashbook"?shownBook.map(r=>[r.date,r.currency,r.method,money(r.fees),money(r.income),money(r.expense)]):shownIssues.map(i=>[i.severity,label(i.table)+" · "+i.reference+" · "+i.recordId,i.message]);
    printBranchTable({title:areaTitle+" "+(tab==="history"?"audit history":tab==="cashbook"?"cashbook":"reconciliation"),subtitle:tab==="history"?(historySource==="cloud"?"Cloud history · displayed page":"Device pending snapshot · displayed page"):(source==="cloud"?"Cloud ledger":"Device snapshot (may be incomplete)")+" · "+date(asOf),columns:columns.map((label,key)=>({key:String(key),label})),rows:rows.map(r=>Object.fromEntries(r.map((value,key)=>[String(key),value])))});
  }
  const tools:BranchToolbarHandlers={search:v=>{setQuery(v);setPage(0);},filter:()=>setShowFilter(v=>!v),more:()=>setShowMore(v=>!v),print:printAudit};
  useRegisterBranchWorkspaceToolbar(people?area:"financeWorkspace",tools);

  const ready=tab==="history"?loaded:!!report;
  return <section className="fa-workspace">
    <style>{styles}</style>
    <div className="fa-bar report-no-print">
      <div className="fa-tabs" role="group" aria-label="Audit sections">
        {people?null:(["reconcile","history","cashbook"] as const).map(t=><button key={t} className={tab===t?"active":""} aria-pressed={tab===t} onClick={()=>switchTab(t)}>{t==="reconcile"?"Reconciliation":t==="history"?"History":"Cashbook"}</button>)}
      </div>
      <div className="fa-actions">{tab==="history"?<><button className={historySource==="cloud"?"active":""} disabled={busy||independent} onClick={()=>history()}>{busy&&historySource==="cloud"?"Loading…":"Load history"}</button><button className={historySource==="device"?"active":""} disabled={busy} onClick={deviceChanges}>{busy&&historySource==="device"?"Loading…":"Device changes"}</button></>:<>
        <button disabled={busy} className={source==="device"?"active":""} onClick={()=>reconcile("device")}>Check device</button>
        {!independent&&<button disabled={busy} className={source==="cloud"?"active":""} onClick={()=>reconcile("cloud")}>Check cloud</button>}</>}
      </div>
    </div>
    {showMore&&<div className="fa-bar fa-panel report-no-print"><button disabled={!ready} onClick={exportCsv}>Export CSV{tab==="history"?" (page)":""}</button><button disabled={!ready} onClick={exportEvidence}>Export evidence (JSON)</button><button disabled={!ready} onClick={printAudit}>Print</button></div>}
    {showFilter&&<div className="fa-panel fa-filters report-no-print">
      {(tab==="history"||tab==="cashbook")&&<><label>From<input type="date" value={from} onChange={e=>{setFrom(e.target.value);historyDirty();}}/></label><label>To<input type="date" value={to} onChange={e=>{setTo(e.target.value);historyDirty();}}/></label></>}
      {tab!=="cashbook"&&<label>Record type<select value={table} onChange={e=>{setTable(e.target.value);historyDirty();}}><option value="">All records</option>{Object.entries(AUDIT_TABLE_LABELS[area]).filter(([t])=>tab==="history"||RECONCILIATION_TABLES.includes(t as typeof RECONCILIATION_TABLES[number])).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>}
      {tab==="history"&&<><label>Action<select value={action} onChange={e=>{setAction(e.target.value);historyDirty();}}><option value="">All actions</option>{(historySource==="device"?["create","update","delete","restore","change"]:(people?["create","update","delete","restore"]:["create","update","delete","restore","conflict"])).map(a=><option key={a} value={a}>{a}</option>)}</select></label><label>Exact record ID<input value={record} onChange={e=>{setRecord(e.target.value);historyDirty();}}/></label></>}
      {tab==="reconcile"&&<label>Level<select value={severity} onChange={e=>{setSeverity(e.target.value);setPage(0);}}><option value="">All levels</option><option value="warning">Warning</option><option value="review">Review</option></select></label>}
      {tab==="cashbook"&&<label>Currency<select value={currency} onChange={e=>{setCurrency(e.target.value);setPage(0);}}><option value="">All currencies</option>{report?.totals.map(r=><option key={r.currency}>{r.currency}</option>)}</select></label>}
      <label>Search {tab==="history"?"current page":""}<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
      {tab==="history"&&<button disabled={busy||historySource==="cloud"&&independent} onClick={()=>historySource==="device"?deviceChanges():history()}>Apply filters</button>}
    </div>}
    {error&&<div role="alert" className="fa-state error">{error}</div>}
    {tab==="history"?<>
      <div className="fa-note">{historySource==="device"?"Latest locally pending, failed or conflicting revisions. Server acceptance and submitter are not confirmed.":independent?"Cloud audit history is unavailable in Independent mode. Device changes remain available.":`Server history starts with ${people?"Phase 15C":"Phase 15"}. Device timestamps are reported by the originating device; server timestamps are recorded on acceptance or rejection.`}</div>
      {busy?<div className="fa-state">Loading audit history…</div>:!loaded?<div className="fa-state">Load history or inspect pending device changes.</div>:shownEvents.length===0?<div className="fa-state">No matching audit events.</div>:<div className="fa-records">
        <table><thead><tr><th>Device saved (reported)</th><th>Server event</th><th>Action</th><th>Record</th><th>Submitted by</th><th>Details</th></tr></thead><tbody>{visibleEvents.map(e=>{const times=auditEventTimes(e);return <tr key={e.id}>
          <td data-label="Device saved">{times.deviceTime?date(times.deviceTime):"Not recorded"}{times.clockAhead&&<small>Device clock ahead</small>}</td><td data-label="Server event">{times.serverTime?date(times.serverTime):"—"}<small>{times.outcome}</small></td><td data-label="Action"><span className="fa-badge">{e.action}</span>{e.metadata?.syncStatus!=null&&<small>{text(e.metadata.syncStatus)}</small>}</td><td data-label="Record"><b>{label(e.entityType)}</b><small>{auditRecordName(e)}</small></td>
          <td data-label="Submitted by">{e.actorEmail||e.actorUserId||"Not confirmed"}<small>{e.actorRole||"—"}</small>{e.metadata?.source==="device-pending"&&e.metadata?.reportedLocalUserId!=null&&<small>Device-reported: {text(e.metadata.reportedLocalUserId)}</small>}</td><td data-label="Details"><Details event={e}/></td>
        </tr>})}</tbody></table></div>}
      {historySource==="device"&&shownEvents.length>pageSize&&<div className="fa-bar report-no-print"><button disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button><small>Page {page+1}</small><button disabled={(page+1)*pageSize>=shownEvents.length} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
      {next&&loaded&&<div className="fa-bar report-no-print"><button disabled={busy} onClick={()=>history()}>First page</button><button disabled={busy} onClick={()=>history(next)}>Older events</button></div>}
    </>:<>
      {busy?<div className="fa-state">Checking financial records…</div>:!report?<div className="fa-state">Check the {independent?"device ledger":"device or cloud ledger"} to review financial records.</div>:<>
        <div className="fa-note"><b>{source==="device"?"Device snapshot":"Cloud ledger"}</b> · {date(asOf)} · {Object.values(report.counts).reduce((a,b)=>a+b,0)} active records{source==="device"?` · ${report.pending} pending/failed/conflicting rows. Device records may be incomplete.`:""} <span>Amounts remain separate by currency. Fee receipts are not added to other income.</span></div>
        {tab==="reconcile"&&<><div className="fa-totals">{report.totals.map(r=><article key={r.currency}><strong>{r.currency}</strong><dl><dt>Billed</dt><dd>{money(r.billed)}</dd><dt>Recorded paid</dt><dd>{money(r.recordedPaid)}</dd><dt>Fee receipts</dt><dd>{money(r.receipts)}</dd><dt>Outstanding</dt><dd>{money(r.outstanding)}</dd><dt>Other income</dt><dd>{money(r.income)}</dd><dt>Expenses</dt><dd>{money(r.expense)}</dd></dl></article>)}</div>
          <div className="fa-note"><b>{report.issueCount} finding(s)</b>{report.issueCount>report.issues.length?` · First ${report.issues.length} retained`:""} · Review findings against original records; no balances are changed.</div>
          {!shownIssues.length?<div className="fa-state">{report.issueCount?"No matching findings.":"No discrepancies found in the checked records."}</div>:<div className="fa-records"><table><thead><tr><th>Level</th><th>Record</th><th>Finding</th></tr></thead><tbody>{(pageRows as typeof shownIssues).map((i,k)=><tr key={i.recordId+i.code+k}><td data-label="Level"><span className={"fa-badge "+i.severity}>{i.severity}</span></td><td data-label="Record"><b>{label(i.table)}</b><small>{i.reference}</small><small>{i.recordId}</small></td><td data-label="Finding">{i.message}</td></tr>)}</tbody></table></div>}
        </>}
        {tab==="cashbook"&&(!shownBook.length?<div className="fa-state">No matching transactions.</div>:<div className="fa-records"><table><thead><tr><th>Date</th><th>Currency</th><th>Method</th><th>Fee receipts</th><th>Other income</th><th>Expenses</th></tr></thead><tbody>{(pageRows as typeof shownBook).map(r=><tr key={JSON.stringify([r.date,r.currency,r.method])}><td data-label="Date">{r.date}</td><td data-label="Currency">{r.currency}</td><td data-label="Method">{r.method}</td><td data-label="Fee receipts">{money(r.fees)}</td><td data-label="Other income">{money(r.income)}</td><td data-label="Expenses">{money(r.expense)}</td></tr>)}</tbody></table></div>)}
        {((tab==="cashbook"?shownBook:shownIssues).length>pageSize)&&<div className="fa-bar report-no-print"><button disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button><small>Page {page+1}</small><button disabled={(page+1)*pageSize>=(tab==="cashbook"?shownBook:shownIssues).length} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
      </>}
    </>}
  </section>;
}
export default function FinanceAuditWorkspace({area="finance"}:{area?:AuditArea}={}){
  const s=useBranchWorkspaceScope();const membershipId=String(s.membership?.id||"");
  if(!s.ready||!s.authenticated||!s.accountId||!s.schoolId||!s.branchId||!membershipId||!(area==="finance"?["branch_admin","accountant"]:["branch_admin"]).includes(s.role||""))return <div className="fa-state">Select an authorized branch audit workspace.</div>;
  const scope={accountId:s.accountId,schoolId:s.schoolId,branchId:s.branchId,membershipId};
  return <FinanceAuditInner key={Object.values(scope).join("/")} scope={scope} area={area}/>;
}
const styles=`
.fa-workspace{--fa-bg:var(--card-bg,var(--surface,#fff));--fa-text:var(--text,#182235);--fa-muted:var(--muted,#64748b);--fa-border:var(--border,#d4dae3);color:var(--fa-text);font:12px/1.45 var(--font-family,system-ui,sans-serif);padding:5px 8px 14px}
.fa-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:7px;margin:5px 0 8px}.fa-tabs,.fa-actions{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.fa-workspace button,.fa-workspace select,.fa-workspace input{font:inherit;color:inherit;background:var(--fa-bg);border:1px solid var(--fa-border);border-radius:8px;padding:7px 9px;min-height:32px;max-width:100%;box-sizing:border-box}.fa-workspace button{font-weight:650;cursor:pointer}.fa-workspace button:disabled{opacity:.5;cursor:default}.fa-workspace button.active{border-color:var(--primary,var(--primary-color,#214b90));background:color-mix(in srgb,var(--fa-bg) 87%,var(--primary,var(--primary-color,#214b90)) 13%)}
.fa-panel,.fa-records,.fa-totals article,.fa-state{background:var(--fa-bg);border:1px solid var(--fa-border);border-radius:11px;padding:9px}.fa-filters{display:flex;flex-wrap:wrap;gap:9px;align-items:end}.fa-filters label{display:grid;gap:4px;min-width:120px}.fa-note{color:var(--fa-muted);font-size:11.5px;padding:5px 3px;overflow-wrap:anywhere}.fa-note span{display:block}.fa-state{text-align:center;color:var(--fa-muted);padding:24px 8px;margin:8px 0}.fa-state.error{text-align:left;color:var(--fa-text);border-color:#c24141;padding:10px}.fa-totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:9px;margin:6px 0}.fa-totals dl{display:grid;grid-template-columns:1fr auto;gap:5px 12px;margin:7px 0 0}.fa-totals dt{color:var(--fa-muted)}.fa-totals dd{margin:0;font-weight:650;font-variant-numeric:tabular-nums}
.fa-records{padding:5px;overflow:auto}.fa-records table{width:100%;border-collapse:collapse;text-align:left}.fa-records th,.fa-records td{padding:9px 8px;vertical-align:top;border-bottom:1px solid var(--fa-border);overflow-wrap:anywhere}.fa-records th{font-size:11px;text-transform:uppercase;letter-spacing:.025em;background:color-mix(in srgb,var(--fa-bg) 84%,var(--fa-text) 16%);color:var(--fa-text)}.fa-records tr:nth-child(even){background:color-mix(in srgb,var(--fa-bg) 92%,var(--fa-text) 8%)}.fa-records small,.fa-details small{display:block;color:var(--fa-muted);margin-top:3px;overflow-wrap:anywhere}.fa-badge{border-radius:999px;padding:3px 8px;background:color-mix(in srgb,var(--fa-bg) 84%,var(--primary,var(--primary-color,#214b90)) 16%);font-weight:650;text-transform:capitalize;white-space:nowrap}.fa-badge.warning{color:var(--fa-text);background:color-mix(in srgb,var(--fa-bg) 82%,#be6138 18%)}.fa-badge.review{color:var(--fa-text);background:color-mix(in srgb,var(--fa-bg) 84%,#d5a02b 16%)}.fa-details summary{cursor:pointer;font-weight:650}.fa-detail-grid>div{display:grid;grid-template-columns:minmax(74px,1fr) minmax(80px,1fr) minmax(80px,1fr);gap:6px;padding:5px;border-bottom:1px solid var(--fa-border);font-size:11px;overflow-wrap:anywhere}.fa-detail-grid>div:first-child::before{content:none}.fa-detail-grid span{white-space:pre-wrap}
@media(max-width:700px){.fa-workspace{padding:5px 3px}.fa-bar{align-items:flex-start}.fa-records{background:none;border:0;padding:0;overflow:visible}.fa-records thead{display:none}.fa-records table,.fa-records tbody,.fa-records tr,.fa-records td{display:block;width:100%}.fa-records tr,.fa-records tr:nth-child(even){padding:9px;margin:7px 0;background:var(--fa-bg);border:1px solid var(--fa-border);border-radius:12px;box-sizing:border-box}.fa-records td{border:0;padding:4px 2px;box-sizing:border-box}.fa-records td:before{content:attr(data-label);display:inline-block;min-width:88px;margin-right:5px;color:var(--fa-muted);font-size:10px}.fa-records td[data-label="Details"]:before{display:none}.fa-records td small{margin-left:93px}.fa-detail-grid>div{grid-template-columns:1fr 1fr}.fa-detail-grid b{grid-column:1/-1}.fa-filters label{flex:1 1 130px;min-width:0}.fa-actions button{padding:6px 7px}}
@media print{.fa-workspace .report-no-print,.fa-actions,.fa-tabs{display:none!important}.fa-records{overflow:visible}.fa-records table{font-size:10px}.fa-records tr{break-inside:avoid}}
`;
