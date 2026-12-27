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
import {auditWorkspaceStyles} from "../../../lib/audit/auditWorkspaceStyles";
import {recordHistoryProjection,type RecordHistoryRow} from "../../../lib/audit/recordHistory";
import {AUDIT_AREA_LABEL,AUDIT_TABLE_LABELS,auditEventTimes,auditRecordName,devicePendingEvent,type AuditArea,type EventRow} from "../../../lib/audit/recordAudit";

type History=Scope&{events:EventRow[];nextCursor:string|null};
type RecordHistory=Scope&{records:RecordHistoryRow[];nextCursor:string|null};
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
  const [historySource,setHistorySource]=useState<"cloud"|"device"|"local-records"|"server-records">("local-records");
  const [source,setSource]=useState<"device"|"cloud">("device");
  const [report,setReport]=useState<Reconciliation|null>(null);
  const [asOf,setAsOf]=useState("");
  const [events,setEvents]=useState<EventRow[]>([]);
  const [records,setRecords]=useState<RecordHistoryRow[]>([]);
  const recordView=historySource==="local-records"||historySource==="server-records";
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
    setHistorySource("cloud");setRecords([]);setPage(0);if(action==="change")setAction("");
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
    const {n,g}=start();setHistorySource("device");setRecords([]);if(action==="conflict")setAction("");setEvents([]);setLoaded(false);setNext(null);setPage(0);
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
  async function recordHistory(target:"local-records"|"server-records",cursor?:string){
    const {n,g,signal}=start();setHistorySource(target);setAction("");setPage(0);setEvents([]);
    if(!cursor){setRecords([]);setLoaded(false);setNext(null);}
    try{
      if(target==="server-records"){
        const params=new URLSearchParams({membershipId:scope.membershipId,area});
        for(const [k,v] of Object.entries({from,to,table,record,cursor:cursor||""}))if(v.trim())params.set(k,v.trim());
        const result=await syncHttp<RecordHistory>("/finance/audit/records?"+params,{signal});
        verifyCloud(result,g,n);
        if(!Array.isArray(result.records))throw Error("Invalid record history response.");
        setRecords(result.records);setNext(result.nextCursor);setLoaded(true);
      }else{
        const tables=Object.keys(AUDIT_TABLE_LABELS[area]);
        const rows:RecordHistoryRow[]=[];
        await db.transaction("r",tables.map(t=>db.table(t)),async()=>{
          for(const name of tables){
            if(table&&table!==name)continue;
            const local=await db.table(name).where("accountId").equals(scope.accountId).toArray() as AuditRow[];
            for(const row of local){
              if(!scoped(row,scope)||!row.id||name==="classSubjects"&&!row.teacherId)continue;
              if(record&&String(row.id)!==record.trim()&&row.cloudId!==record.trim())continue;
              const r=recordHistoryProjection(name,String(row.id),row);
              const day=r.reportedUpdatedAt?.slice(0,10)||"";
              if((from&&(!day||day<from))||(to&&(!day||day>to)))continue;
              rows.push(r);
            }
          }
        });check(g,n);
        rows.sort((a,b)=>(b.reportedUpdatedAt||"").localeCompare(a.reportedUpdatedAt||"")||a.key.localeCompare(b.key));
        setRecords(rows);setLoaded(true);
      }
    }catch(e){if(seq.current===n)setError(e instanceof Error?e.message:"Unable to load record history.");}finally{if(seq.current===n)setBusy(false);}
  }
  // Opening the audit history is an explicit user action. Read existing local
  // data once, without triggering sync, even when offline. Server reads remain on demand.
  useEffect(()=>{if(tab==="history"&&historySource==="local-records"&&!loaded&&!busy)void recordHistory("local-records");},[tab]);
  // Never run cloud history/reconciliation in the background. No extra sync polling.
  const switchTab=(t:typeof tab)=>{controller.current?.abort();seq.current++;setBusy(false);setError("");setTab(t);setQuery("");setTable("");setPage(0);setShowFilter(false);setShowMore(false);if(t==="history"){setHistorySource("local-records");setLoaded(false);setRecords([]);setEvents([]);setNext(null);setFrom("");setTo("");setRecord("");setAction("");}};
  // A dirty history filter invalidates any previously fetched page and cursor.
  const historyDirty=()=>{if(tab==="history"){controller.current?.abort();seq.current++;setBusy(false);setLoaded(false);setEvents([]);setRecords([]);setNext(null);setError("");}setPage(0);};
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
  const shownRecords=records.filter(r=>matches(r.recordId,r.name,r.reference,r.state,r.createdByDeviceId,r.updatedByDeviceId,r.recordDeviceId,r.linkedStudentId,r.linkedTeacherId,r.linkedClassId,r.linkedSubjectId,label(r.table)));
  const visibleRecords=historySource==="local-records"?shownRecords.slice(page*pageSize,(page+1)*pageSize):shownRecords;
  const recordSource=historySource==="server-records"?"Server record metadata":"Device record metadata (may be incomplete)";
  const recordColumns=["Record type","Record","Record ID","State","Revision","Created (reported, UTC)","Last modified (reported, UTC)","Creating device","Updating device","Stored record device","First stored on server (UTC)","Stored revision timestamp (UTC; not acceptance time)","Local sync status","Student ID","Teacher ID","Class ID","Subject ID","Snapshot key"];
  const recordRows=visibleRecords.map(r=>[label(r.table),r.name+(r.reference&&r.reference!==r.name?" · "+r.reference:""),r.recordId,r.state,r.revision,r.reportedCreatedAt,r.reportedUpdatedAt,r.createdByDeviceId,r.updatedByDeviceId,r.recordDeviceId,r.serverFirstStoredAt,r.serverRevisionTime,r.syncStatus,r.linkedStudentId,r.linkedTeacherId,r.linkedClassId,r.linkedSubjectId,r.key]);
  const filePrefix="eleeveon-"+area+"-"+tab+"-"+new Date().toISOString().slice(0,10);
  function exportCsv(){
    if(tab==="history"&&recordView){download(filePrefix+"-records.csv","\uFEFF"+safeFinanceCsv([["Branch",scope.branchId],["Source",recordSource+" · displayed page"],["Evidence","Retained metadata only; not a complete history of edits or confirmed authors."],[],recordColumns,...recordRows]),"text/csv;charset=utf-8");setShowMore(false);return;}
    const info=[["Branch",scope.branchId],["Source",tab==="history"?(historySource==="cloud"?"Cloud audit (displayed page)":"Device pending snapshot (displayed page)"):source==="cloud"?"Cloud reconciliation":"Device snapshot"],["As of",tab==="history"?new Date().toISOString():asOf],[]];
    const rows=tab==="history"?[["Reported device time (UTC)","Server event time (UTC)","Server outcome","Action","Record type","Record ID","Authenticated submitter","Role","Device","Device-reported user ID","Device-reported membership ID","Device status","Before","After","Event ID"],...visibleEvents.map(e=>{const t=auditEventTimes(e);return [t.deviceTime,t.serverTime,t.outcome,e.action,label(e.entityType),e.entityId,e.actorEmail||e.actorUserId,e.actorRole,e.deviceId,e.metadata?.reportedLocalUserId,e.metadata?.reportedLocalMembershipId,e.metadata?.syncStatus,JSON.stringify(e.before||null),JSON.stringify(e.after||null),e.id];})]:
      tab==="cashbook"?[["Date","Currency","Method","Fee receipts","Other income","Expenses"],...shownBook.map(r=>[r.date,r.currency,r.method,r.fees,r.income,r.expense])]:
      [["Severity","Type","Record ID","Reference","Issue","Details"],...shownIssues.map(r=>[r.severity,label(r.table),r.recordId,r.reference,r.code,r.message])];
    download(filePrefix+".csv","\uFEFF"+safeFinanceCsv([...info,...rows]),"text/csv;charset=utf-8");setShowMore(false);
  }
  function exportEvidence(){
    if(tab==="history"&&recordView){download(filePrefix+"-records.json",JSON.stringify({scope,source:historySource,kind:"record-metadata",asOf:new Date().toISOString(),filters:{from,to,table,record,query},records:visibleRecords,morePages:Boolean(next)||historySource==="local-records"&&(page+1)*pageSize<shownRecords.length},null,2),"application/json");setShowMore(false);return;}
    download(filePrefix+".json",JSON.stringify({scope,source:tab==="history"?historySource:source,asOf:tab==="history"?new Date().toISOString():asOf,
      ...(tab==="history"?{filters:{from,to,table,action,record,query},events:visibleEvents.map(e=>({...e,times:auditEventTimes(e)})),morePages:Boolean(next)||historySource==="device"&&(page+1)*pageSize<shownEvents.length}:{report,filters:{from,to,table,severity,currency,query}})},null,2),"application/json");setShowMore(false);
  }
  function printAudit(){
    if(tab==="history"?!loaded:!report)return;
    if(tab==="history"&&recordView){
      const columns=["Record","Status / revision","Created / modified (reported)","Creating / updating device","First stored on server","Details"];
      const rows=visibleRecords.map(r=>[label(r.table)+" · "+r.name+" · "+r.recordId,r.state+" / "+text(r.revision),date(r.reportedCreatedAt)+" / "+date(r.reportedUpdatedAt),text(r.createdByDeviceId)+" / "+text(r.updatedByDeviceId),date(r.serverFirstStoredAt),"Stored device: "+text(r.recordDeviceId)+" · stored revision time: "+date(r.serverRevisionTime)+" · sync status: "+text(r.syncStatus)]);
      printBranchTable({title:areaTitle+" record history",subtitle:recordSource+" · displayed page · retained metadata, not confirmed historical authors or events",columns:columns.map((label,key)=>({key:String(key),label})),rows:rows.map(r=>Object.fromEntries(r.map((value,key)=>[String(key),value])))});
      return;
    }
    const columns=tab==="history"?["Device time (reported)","Server event time / outcome","Action","Record","Submitted by","Details"]:tab==="cashbook"?["Date","Currency","Method","Fee receipts","Other income","Expenses"]:["Level","Record","Finding"];
    const rows=tab==="history"?visibleEvents.map(e=>{const t=auditEventTimes(e);return [date(t.deviceTime),date(t.serverTime)+" · "+t.outcome,e.action,label(e.entityType)+" · "+auditRecordName(e),e.actorEmail||e.actorUserId||"Not confirmed",fieldsFor(e).map(k=>k+": "+text(e.before?.[k])+" → "+text(e.after?.[k])).join("; ")];}):tab==="cashbook"?shownBook.map(r=>[r.date,r.currency,r.method,money(r.fees),money(r.income),money(r.expense)]):shownIssues.map(i=>[i.severity,label(i.table)+" · "+i.reference+" · "+i.recordId,i.message]);
    printBranchTable({title:areaTitle+" "+(tab==="history"?"audit history":tab==="cashbook"?"cashbook":"reconciliation"),subtitle:tab==="history"?(historySource==="cloud"?"Cloud history · displayed page":"Device pending snapshot · displayed page"):(source==="cloud"?"Cloud ledger":"Device snapshot (may be incomplete)")+" · "+date(asOf),columns:columns.map((label,key)=>({key:String(key),label})),rows:rows.map(r=>Object.fromEntries(r.map((value,key)=>[String(key),value])))});
  }
  const tools:BranchToolbarHandlers={search:v=>{setQuery(v);setPage(0);},filter:()=>setShowFilter(v=>!v),more:()=>setShowMore(v=>!v),print:printAudit};
  useRegisterBranchWorkspaceToolbar(people?area:"financeWorkspace",tools);

  const ready=tab==="history"?loaded:!!report;
  return <section className="fa-workspace">
    <style>{auditWorkspaceStyles}</style>
    <div className="fa-bar report-no-print">
      <div className="fa-tabs" role="group" aria-label="Audit sections">
        {people?null:(["reconcile","history","cashbook"] as const).map(t=><button key={t} className={tab===t?"active":""} aria-pressed={tab===t} onClick={()=>switchTab(t)}>{t==="reconcile"?"Reconciliation":t==="history"?"History":"Cashbook"}</button>)}
      </div>
      <div className="fa-actions">{tab==="history"?<><button className={historySource==="local-records"?"active":""} disabled={busy} onClick={()=>recordHistory("local-records")}>Device records</button>{!independent&&<><button className={historySource==="server-records"?"active":""} disabled={busy} onClick={()=>recordHistory("server-records")}>Server records</button><button className={historySource==="cloud"?"active":""} disabled={busy} onClick={()=>history()}>Audit events</button></>}<button className={historySource==="device"?"active":""} disabled={busy} onClick={deviceChanges}>Device changes</button></>:<>
        <button disabled={busy} className={source==="device"?"active":""} onClick={()=>reconcile("device")}>Check device</button>
        {!independent&&<button disabled={busy} className={source==="cloud"?"active":""} onClick={()=>reconcile("cloud")}>Check cloud</button>}</>}
      </div>
    </div>
    {showMore&&<div className="fa-bar fa-panel report-no-print"><button disabled={!ready} onClick={exportCsv}>Export CSV{tab==="history"?" (page)":""}</button><button disabled={!ready} onClick={exportEvidence}>Export evidence (JSON)</button><button disabled={!ready} onClick={printAudit}>Print</button></div>}
    {showFilter&&<div className="fa-panel fa-filters report-no-print">
      {(tab==="history"||tab==="cashbook")&&<><label>{tab==="history"&&recordView?(historySource==="server-records"?"First stored from":"Last modified from"):"From"}<input type="date" value={from} onChange={e=>{setFrom(e.target.value);historyDirty();}}/></label><label>{tab==="history"&&recordView?(historySource==="server-records"?"First stored to":"Last modified to"):"To"}<input type="date" value={to} onChange={e=>{setTo(e.target.value);historyDirty();}}/></label></>}
      {tab!=="cashbook"&&<label>Record type<select value={table} onChange={e=>{setTable(e.target.value);historyDirty();}}><option value="">All records</option>{Object.entries(AUDIT_TABLE_LABELS[area]).filter(([t])=>tab==="history"||RECONCILIATION_TABLES.includes(t as typeof RECONCILIATION_TABLES[number])).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>}
      {tab==="history"&&<>{!recordView&&<label>Action<select value={action} onChange={e=>{setAction(e.target.value);historyDirty();}}><option value="">All actions</option>{(historySource==="device"?["create","update","delete","restore","change"]:(people?["create","update","delete","restore"]:["create","update","delete","restore","conflict"])).map(a=><option key={a} value={a}>{a}</option>)}</select></label>}<label>Exact record ID<input value={record} onChange={e=>{setRecord(e.target.value);historyDirty();}}/></label></>}
      {tab==="reconcile"&&<label>Level<select value={severity} onChange={e=>{setSeverity(e.target.value);setPage(0);}}><option value="">All levels</option><option value="warning">Warning</option><option value="review">Review</option></select></label>}
      {tab==="cashbook"&&<label>Currency<select value={currency} onChange={e=>{setCurrency(e.target.value);setPage(0);}}><option value="">All currencies</option>{report?.totals.map(r=><option key={r.currency}>{r.currency}</option>)}</select></label>}
      <label>Search {tab==="history"?"current page":""}<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
      {tab==="history"&&<button disabled={busy||(historySource==="cloud"||historySource==="server-records")&&independent} onClick={()=>recordView?recordHistory(historySource as "local-records"|"server-records"):historySource==="device"?deviceChanges():history()}>Apply filters</button>}
    </div>}
    {error&&<div role="alert" className="fa-state error">{error}</div>}
    {tab==="history"?recordView?<>
      <div className="fa-note"><b>{recordSource}</b> · Creation and modification metadata retained on existing records, including retained deletions. These dates are reported by the stored record; devices do not establish who performed past edits. {historySource==="server-records"?"First stored is the server row creation time, not the time of the latest sync.":independent?"Server timestamps are not available in a device snapshot.":"Server timestamps are not available in a device snapshot. Use Server records for stored cloud evidence."}</div>
      {busy?<div className="fa-state">Loading record history…</div>:!loaded?<div className="fa-state">Select a record source or apply filters.</div>:!shownRecords.length?<div className="fa-state">No matching records in this {historySource==="server-records"?"server page":"device snapshot"}.{historySource==="local-records"&&!independent&&<> <button onClick={()=>recordHistory("server-records")}>Check server records</button></>}</div>:<div className="fa-records">
        <table><thead><tr><th>Record</th><th>State / revision</th><th>Created (reported)</th><th>Last modified (reported)</th><th>First stored on server</th><th>Details</th></tr></thead><tbody>{visibleRecords.map(r=><tr key={r.key}>
          <td data-label="Record"><b>{r.name}</b><small>{label(r.table)}{r.reference&&r.reference!==r.name?" · "+r.reference:""}</small></td>
          <td data-label="State / revision"><span className="fa-badge">{r.state}</span><small>Revision {text(r.revision)}{r.syncStatus?" · "+r.syncStatus:""}</small></td>
          <td data-label="Created">{date(r.reportedCreatedAt)}<small>{r.createdByDeviceId?"Device: "+r.createdByDeviceId:"Device not recorded"}</small></td>
          <td data-label="Last modified">{date(r.reportedUpdatedAt)}<small>{r.updatedByDeviceId?"Device: "+r.updatedByDeviceId:"Device not recorded"}</small></td>
          <td data-label="First stored">{r.serverFirstStoredAt?date(r.serverFirstStoredAt):"Not available"}</td>
          <td data-label="Details"><details className="fa-details"><summary>Details</summary><small>Record ID: {r.recordId}</small><small>Snapshot: {r.key}</small><small>Stored device: {text(r.recordDeviceId)}</small>{r.serverRevisionTime&&<small>Stored revision time: {date(r.serverRevisionTime)} (not confirmed acceptance time)</small>}{r.linkedStudentId&&<small>Student: {r.linkedStudentId}</small>}{r.linkedTeacherId&&<small>Teacher: {r.linkedTeacherId}</small>}{r.linkedClassId&&<small>Class: {r.linkedClassId}</small>}{r.linkedSubjectId&&<small>Subject: {r.linkedSubjectId}</small>}<small>Historical author and individual edits are not confirmed by this metadata.</small></details></td>
        </tr>)}</tbody></table></div>}
      {historySource==="local-records"&&shownRecords.length>pageSize&&<div className="fa-bar report-no-print"><button disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button><small>Page {page+1}</small><button disabled={(page+1)*pageSize>=shownRecords.length} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
      {historySource==="server-records"&&loaded&&<div className="fa-bar report-no-print"><button disabled={busy} onClick={()=>recordHistory("server-records")}>First page</button><button disabled={busy||!next} onClick={()=>next&&recordHistory("server-records",next)}>Older records</button></div>}
    </>:<>
      <div className="fa-note">{historySource==="device"?"Latest locally pending, failed or conflicting revisions. Server acceptance and submitter are not confirmed.":independent?"Cloud audit history is unavailable in Independent mode. Device changes remain available.":"Verified server audit events show reported device save and server acceptance or rejection times. For existing records, use Device records or Server records."}</div>
      {busy?<div className="fa-state">Loading audit history…</div>:!loaded?<div className="fa-state">Select Audit events or inspect pending device changes.</div>:shownEvents.length===0?<div className="fa-state">No matching audit events. Existing record metadata is available under Device records or Server records.</div>:<div className="fa-records">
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
