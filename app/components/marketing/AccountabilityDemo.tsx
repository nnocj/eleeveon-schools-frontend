"use client";
import {usePublicLanguage} from "./PublicLanguage";
import React,{useMemo,useState} from "react";
import {financeExampleNumber,type FinanceExampleCurrency} from "./FinanceExampleCurrency";
import {auditWorkspaceStyles} from "../../lib/audit/auditWorkspaceStyles";
import {financeReconciliation,safeFinanceCsv,type AuditRow} from "../../lib/finance/financeAuditCore";
import {AUDIT_TABLE_LABELS,auditEventTimes,auditRecordName,devicePendingEvent,type AuditArea,type EventRow} from "../../lib/audit/recordAudit";
import {recordHistoryProjection} from "../../lib/audit/recordHistory";
export type AuditDemoView="reconciliation"|"history"|"cashbook"|"students"|"teachers";
const t=(s:string)=>Date.parse(s+"Z");
const base={accountId:"demo",schoolId:"demo",branchId:"demo-main",createdAt:t("2026-10-02T09:30:00"),updatedAt:t("2026-11-18T15:20:00"),createdByDeviceId:"DEMO-01",updatedByDeviceId:"DEMO-02",deviceId:"DEMO-02",version:3,synced:1,isDeleted:false};
const make=(p:AuditRow)=>({...base,...p});
const sample:Record<string,AuditRow[]>={
 studentFeeInvoices:[make({id:"INV-001",invoiceNumber:"INV-DEMO-001",studentId:"ST-001",subtotal:800,total:800,amountPaid:400,balance:500,currencyCode:"GHS",status:"part_paid"}),make({id:"INV-002",invoiceNumber:"INV-DEMO-002",studentId:"ST-002",subtotal:650,total:650,amountPaid:0,balance:650,currencyCode:"GHS",status:"issued"})],
 studentFeeInvoiceItems:[make({id:"IT-001",invoiceId:"INV-001",amount:800}),make({id:"IT-002",invoiceId:"INV-002",amount:650})],
 studentFeePayments:[make({id:"PAY-001",invoiceId:"INV-001",studentId:"ST-001",amount:300,status:"paid",receiptNumber:"RCPT-DEMO-001",method:"cash",date:"2026-12-27",currencyCode:"GHS"})],
 incomes:[make({id:"INC-001",title:"Donations",date:"2026-12-27",amount:250,currencyCode:"GHS",paymentMethod:"bank"})],
 expenses:[make({id:"EXP-001",title:"Maintenance",date:"2026-12-27",amount:120,currencyCode:"GHS",paymentMethod:"cash"}),make({id:"EXP-002",title:"Duplicate expense",date:"2026-12-27",amount:100,currencyCode:"GHS",paymentMethod:"cash",isDeleted:true,version:4})],
 students:[make({id:"ST-001",fullName:"Ama Example",admissionNumber:"EDCS-001",currentClassId:"Basic 7",status:"active"}),make({id:"ST-002",fullName:"Kofi Example",admissionNumber:"EDCS-002",currentClassId:"Basic 6",status:"active"})],
 studentEnrollments:[make({id:"EN-001",studentId:"ST-001",classId:"Basic 7",status:"active"})],
 teachers:[make({id:"TC-001",fullName:"Abena Example",role:"teacher",active:true}),make({id:"TC-002",fullName:"Yaw Example",role:"head_teacher",active:true})],
 classTeachers:[make({id:"CT-001",teacherId:"TC-001",classId:"Basic 7"})],
 classSubjects:[make({id:"CS-001",teacherId:"TC-001",name:"Mathematics",classId:"Basic 7"})],
};
const pending:Record<string,AuditRow[]>={
 studentFeePayments:[make({id:"PAY-002",studentId:"ST-002",invoiceId:"INV-002",receiptNumber:"RCPT-DEMO-002",amount:100,status:"paid",method:"cash",date:"2026-12-27",currencyCode:"GHS",synced:0,version:1,updatedAt:t("2026-12-27T13:10:00")})],
 students:[make({id:"ST-003",fullName:"Esi Example",admissionNumber:"EDCS-003",currentClassId:"Basic 6",status:"active",synced:0,version:1,updatedAt:t("2026-12-27T13:06:00")})],
 teachers:[make({id:"TC-003",fullName:"Kwame Example",role:"teacher",synced:0,version:1,updatedAt:t("2026-12-27T13:08:00")})],
};
const device=Object.fromEntries([...new Set([...Object.keys(sample),...Object.keys(pending)])].map(k=>[k,[...(sample[k]||[]),...(pending[k]||[])]]));
const event=(id:string,table:string,record:string,action:string,before:AuditRow|undefined,after:AuditRow,minute:string,role="branch_admin"):EventRow=>({id,entityType:table,entityId:record,action,before,after,createdAt:"2026-12-27T13:"+minute+":00Z",actorEmail:role==="accountant"?"accountant@example.test":"admin@example.test",actorRole:role,deviceId:"DEMO-02",metadata:{source:"sync",clientUpdatedAt:t("2026-12-27T12:"+minute+":00"),beforeVersion:before?2:null,afterVersion:3}});
const events:Record<AuditArea,EventRow[]>={
 finance:[event("EV-01","studentFeeInvoices","INV-001","update",{invoiceNumber:"INV-DEMO-001",balance:800,amountPaid:0},{invoiceNumber:"INV-DEMO-001",balance:500,amountPaid:300},"01","accountant"),event("EV-02","expenses","EXP-002","delete",{title:"Duplicate expense",amount:100,isDeleted:false},{title:"Duplicate expense",amount:100,isDeleted:true},"03","accountant")],
 students:[event("EV-03","students","ST-001","create",undefined,{fullName:"Ama Example",admissionNumber:"EDCS-001",status:"active"},"02"),event("EV-04","studentEnrollments","EN-001","update",{studentId:"ST-001",classId:"Basic 6"},{studentId:"ST-001",classId:"Basic 7"},"04")],
 teachers:[event("EV-05","teachers","TC-001","create",undefined,{fullName:"Abena Example",active:true},"05"),event("EV-06","classSubjects","CS-001","update",{teacherId:"TC-002",classId:"Basic 7"},{teacherId:"TC-001",classId:"Basic 7"},"07")],
};
const show=(s:unknown)=>s==null?"—":String(s);
const date=(s:unknown)=>typeof s==="string"&&s?new Date(s).toLocaleString("en-GB",{timeZone:"UTC",dateStyle:"medium",timeStyle:"short"})+" UTC":"—";
const moneyFields=new Set(["amount","subtotal","total","amountPaid","balance","discount","tax"]);
function projectExampleRow(row:AuditRow,fx:FinanceExampleCurrency):AuditRow{
 if(fx.currency==="GHS")return row;
 return Object.fromEntries(Object.entries(row).map(([key,value])=>[key,key==="currencyCode"?fx.currency:moneyFields.has(key)&&typeof value==="number"?fx.convert(value):value]));
}
function projectExampleRows(rows:Record<string,AuditRow[]>,fx:FinanceExampleCurrency){
 return Object.fromEntries(Object.entries(rows).map(([table,records])=>[table,records.map(row=>projectExampleRow(row,fx))]));
}
type DemoRow={key:string;table:string;action:string;when:string;cells:React.ReactNode[];values:unknown[]};
function DemoTable({columns,rows}:{columns:string[];rows:DemoRow[]}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 if(!rows.length)return <div className="fa-state">{t("No matching sample records.")}</div>;
 const eventMode=columns[0]==="Device saved (reported)",recordMode=columns[0]==="Record",findingsMode=columns[0]==="Level";
 if(eventMode||recordMode)return <div className="ps-audit-record-list">{tr(rows.map(r=><article className="ps-audit-record" key={r.key}>
  <div className="ps-audit-record-main"><div className="ps-audit-record-title">{tr(r.cells[eventMode?3:0])}</div><div className="ps-audit-record-state">{tr(r.cells[eventMode?2:1])}</div></div>
  {tr(eventMode&&<div className="ps-audit-actor"><span>{t("Submitted by")}</span>{tr(r.cells[4])}</div>)}
  <div className="ps-audit-times">{tr((eventMode?[0,1]:[2,3,4]).map(i=><div key={i}><span>{tr(columns[i])}</span>{tr(r.cells[i])}</div>))}</div>
  <div className="ps-audit-record-details">{tr(r.cells[5])}</div>
 </article>))}</div>;
 if(findingsMode)return <div className="ps-audit-record-list">{tr(rows.map(r=><article className="ps-audit-finding" key={r.key}><div>{tr(r.cells[1])}</div><div>{tr(r.cells[0])}</div><p>{tr(r.cells[2])}</p></article>))}</div>;
 return <div className="fa-records ps-audit-table"><table><thead><tr>{tr(columns.map(c=><th key={c}>{tr(c)}</th>))}</tr></thead><tbody>{tr(rows.map(r=><tr key={r.key}>{tr(r.cells.map((v,i)=><td key={i} data-label={t(columns[i])}>{tr(v)}</td>))}</tr>))}</tbody></table></div>;
}

function save(name:string,content:string,type:string){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function printSample(title:string,columns:string[],rows:DemoRow[]){
 const win=window.open("","_blank","width=900,height=700");
 if(!win)return false;
 const doc=win.document;doc.title=title;const style=doc.createElement("style");style.textContent="body{font:12px system-ui;margin:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #aaa;text-align:left;padding:8px;overflow-wrap:anywhere}th{background:#eef1f5}";doc.head.append(style);
 const h=doc.createElement("h2");h.textContent=title;doc.body.append(h);
 const p=doc.createElement("p");p.textContent="Fictional demonstration records only. Not a real audit report.";doc.body.append(p);
 const table=doc.createElement("table");for(const cells of [columns,...rows.map(r=>r.values)]){const tr=doc.createElement("tr");for(const v of cells){const td=doc.createElement("td");td.textContent=show(v);tr.append(td);}table.append(tr);}doc.body.append(table);
 win.focus();win.print();return true;
}
export default function AccountabilityDemo({view,fx}:{view:AuditDemoView;fx:FinanceExampleCurrency}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const amount=(v:number)=>financeExampleNumber(v,fx);
 const eventValue=(key:string,value:unknown)=>moneyFields.has(key)&&typeof value==="number"?fx.currency+" "+amount(value):show(value);
 const sampleRows=useMemo(()=>projectExampleRows(sample,fx),[fx]);
 const deviceRows=useMemo(()=>projectExampleRows(device,fx),[fx]);
 const area:AuditArea=view==="students"||view==="teachers"?view:"finance";
 const people=area!=="finance",history=people||view==="history";
 const [peopleTab,setPeopleTab]=useState<"register"|"audit">("audit"),[source,setSource]=useState<"device"|"cloud">("device"),[mode,setMode]=useState<"local-records"|"server-records"|"events"|"pending">("events");
 const [showAll,setShowAll]=useState(false);
 const [filter,setFilter]=useState(false),[more,setMore]=useState(false),[query,setQuery]=useState(""),[table,setTable]=useState(""),[action,setAction]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[feedback,setFeedback]=useState("");

 const register=people&&peopleTab==="register",recordMode=mode==="local-records"||mode==="server-records";
 const report=financeReconciliation(source==="device"?deviceRows:sampleRows);
 const names=AUDIT_TABLE_LABELS[area];const label=(k:string)=>names[k]||k;
 let columns:string[]=[],rows:DemoRow[]=[];
 const add=(key:string,table:string,action:string,when:string,values:unknown[],cells?:React.ReactNode[])=>rows.push({key,table,action,when,values,cells:cells||values.map(show)});
 if(register){
  columns=["Name",area==="students"?"Admission number":"Role","Class / status"];
  for(const r of sampleRows[area]||[]){add(String(r.id),area,"",String(r.updatedAt),[r.fullName,area==="students"?r.admissionNumber:r.role,area==="students"?r.currentClassId:r.active===true?"Active":"Inactive"]);}
 }else if(history&&recordMode){
  columns=["Record","State / revision","Created (reported)","Last modified (reported)","First stored on server","Details"];
  const data=mode==="local-records"?deviceRows:sampleRows;
  for(const type of Object.keys(names))for(const raw of data[type]||[]){
   const r=recordHistoryProjection(type,String(raw.id),raw,mode==="server-records"?{id:"SERVER-"+raw.id,createdAt:new Date("2026-10-03T08:00:00Z"),updatedAt:Number(raw.updatedAt),version:Number(raw.version),isDeleted:raw.isDeleted===true,deviceId:String(raw.deviceId)}:undefined);
   const vals=[label(type)+" · "+r.name,r.state+" / "+show(r.revision),date(r.reportedCreatedAt)+" · "+show(r.createdByDeviceId),date(r.reportedUpdatedAt)+" · "+show(r.updatedByDeviceId),date(r.serverFirstStoredAt),r.recordId+" · "+show(r.recordDeviceId)];
   add(r.key,type,r.state,(mode==="server-records"?r.serverFirstStoredAt:r.reportedUpdatedAt)?.slice(0,10)||"",vals,[<><b>{tr(r.name)}</b><small>{tr(label(type))}{tr(r.reference?" · "+r.reference:"")}</small></>,<><span className="fa-badge">{tr(r.state)}</span><small>{t("Revision ")}{tr(r.revision)}{tr(r.syncStatus?" · "+r.syncStatus:"")}</small></>,<>{tr(date(r.reportedCreatedAt))}<small>{t("Device: ")}{tr(show(r.createdByDeviceId))}</small></>,<>{tr(date(r.reportedUpdatedAt))}<small>{t("Device: ")}{tr(show(r.updatedByDeviceId))}</small></>,date(r.serverFirstStoredAt),<details className="fa-details"><summary>{t("Details")}</summary><small>{t("Record: ")}{tr(r.recordId)}</small><small>{t("Stored device: ")}{tr(show(r.recordDeviceId))}</small><small>{t("Past author not confirmed by metadata.")}</small></details>]);
  }
 }else if(history){
  columns=["Device saved (reported)","Server event","Action","Record","Submitted by","Details"];
  const list=mode==="pending"?Object.keys(names).flatMap(type=>(deviceRows[type]||[]).map(r=>devicePendingEvent(type,r)).filter((e):e is EventRow=>Boolean(e))):events[area].map(e=>area==="finance"?{...e,before:e.before?projectExampleRow(e.before,fx):undefined,after:e.after?projectExampleRow(e.after,fx):undefined}:e);
  for(const e of list){const times=auditEventTimes(e);const changed=[...new Set([...Object.keys(e.before||{}),...Object.keys(e.after||{})])].filter(k=>e.before?.[k]!==e.after?.[k]);const diff=changed.map(k=>k+": "+eventValue(k,e.before?.[k])+" → "+eventValue(k,e.after?.[k])).join("; ");const vals=[date(times.deviceTime),date(times.serverTime)+" · "+times.outcome,e.action,label(e.entityType)+" · "+auditRecordName(e),e.actorEmail||"Not confirmed",diff];
   add(e.id,e.entityType,e.action,(times.serverTime||times.deviceTime)?.slice(0,10)||"",vals,[vals[0],<>{tr(date(times.serverTime))}<small>{tr(times.outcome)}</small></>,<span className="fa-badge">{tr(e.action)}</span>,<><b>{tr(label(e.entityType))}</b><small>{tr(auditRecordName(e))}</small></>,<>{tr(e.actorEmail||"Not confirmed")}<small>{tr(e.actorRole||"—")}</small></>,<details className="fa-details"><summary>{t("Details")}</summary><div className="fa-detail-grid"><div><b>{t("Field")}</b><span>{t("Before")}</span><span>{t("After")}</span></div>{tr(changed.map(k=><div key={k}><b>{tr(k)}</b><span>{tr(eventValue(k,e.before?.[k]))}</span><span>{tr(eventValue(k,e.after?.[k]))}</span></div>))}</div><small>{t("Device: ")}{tr(e.deviceId||"—")}</small></details>]);
  }
 }else if(view==="cashbook"){
  columns=["Date","Currency","Method","Fee receipts","Other income","Expenses"];
  for(const r of report.cashbook)add(r.date+r.currency+r.method,"","",r.date,[r.date,r.currency,r.method,amount(r.fees),amount(r.income),amount(r.expense)]);
 }else{
  columns=["Level","Record","Finding"];
  for(const r of report.issues){const message=r.code==="receipt_mismatch"?r.message.replace(/\d+\.\d{2}/g,value=>fx.currency+" "+amount(Number(value))):r.message;add(r.recordId+r.code,r.table,r.severity,"",[r.severity,label(r.table)+" · "+r.reference,message],[<span className={"fa-badge "+r.severity}>{tr(r.severity)}</span>,<><b>{tr(label(r.table))}</b><small>{tr(r.reference)}</small></>,message]);}
 }
 rows=rows.filter(r=>(!table||r.table===table)&&(!action||r.action===action)&&(!from||r.when&&r.when>=from)&&(!to||r.when&&r.when<=to)&&(!query||r.values.some(v=>show(v).toLowerCase().includes(query.toLowerCase()))));
 const reset=()=>{setShowAll(false);setTable("");setAction("");setFrom("");setTo("");setQuery("");setFeedback("");};
 const changeMode=(m:typeof mode)=>{setMode(m);reset();};
 const changeSource=(s:typeof source)=>{setSource(s);reset();};
 const compactLimit=history&&!register||view==="reconciliation"?1:2;
 const canExpand=rows.length>compactLimit&&!query&&!table&&!action&&!from&&!to;
 const visibleRows=canExpand&&!showAll?rows.slice(0,compactLimit):rows;
 const title=(people?area==="students"?"Student":"Teacher":"Finance")+" "+(register?"register":view==="cashbook"?"cashbook":view==="reconciliation"?"reconciliation":recordMode?"record history":"audit events");
 return <div className="ps-audit-demo fa-workspace"><style>{tr(auditWorkspaceStyles)}</style>
  <div className="ps-audit-toolbar">
   {tr(history?<label className="ps-audit-mode"><span>{t("View")}</span><select aria-label={t("Audit history view")} value={register?"register":mode} onChange={e=>{const value=e.target.value;if(value==="register"){setPeopleTab("register");reset();}else{setPeopleTab("audit");changeMode(value as typeof mode);}}}>
    <option value="events">{t("Audit events")}</option><option value="pending">{t("Device changes")}</option><option value="local-records">{t("Device records")}</option><option value="server-records">{t("Server records")}</option>{tr(people&&<option value="register">{t("Register")}</option>)}
   </select></label>:<div className="ps-audit-source" role="group" aria-label={t("Check records")}><button aria-pressed={source==="device"} className={source==="device"?"active":""} onClick={()=>changeSource("device")}>{t("Check device")}</button><button aria-pressed={source==="cloud"} className={source==="cloud"?"active":""} onClick={()=>changeSource("cloud")}>{t("Check cloud")}</button></div>)}
   <div className="ps-audit-tool-actions"><button onClick={()=>{setFilter(s=>!s);setMore(false);}} aria-expanded={filter}>{t("Filter")}</button><button onClick={()=>{setMore(s=>!s);setFilter(false);}} aria-expanded={more}>{t("More ···")}</button></div>
  </div>
  {tr(filter&&<div className="fa-panel fa-filters"><label>{t("Search")}<input value={query} onChange={e=>setQuery(e.target.value)}/></label>{tr(!register&&view!=="cashbook"&&<label>{t("Record type")}<select value={table} onChange={e=>setTable(e.target.value)}><option value="">{t("All records")}</option>{tr(Object.entries(names).map(([k,v])=><option key={k} value={k}>{tr(v)}</option>))}</select></label>)}{tr(!register&&history&&!recordMode&&<label>{t("Action")}<select value={action} onChange={e=>setAction(e.target.value)}><option value="">{t("All actions")}</option>{tr(["create","update","delete","restore","conflict","change"].map(k=><option key={k} value={k}>{tr(k)}</option>))}</select></label>)}{tr(!register&&(history||view==="cashbook")&&<><label>{t("From")}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t("To")}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></>)}<button onClick={()=>setFilter(false)}>{t("Apply filters")}</button><button onClick={reset}>{t("Clear filters")}</button></div>)}
  {tr(more&&<div className="fa-bar fa-panel"><button onClick={()=>{save("eleeveon-demo-audit.csv","\uFEFF"+safeFinanceCsv([["Fictional demonstration only"],columns,...rows.map(r=>r.values)]),"text/csv;charset=utf-8");setFeedback("Sample CSV prepared.");}}>{t("Export CSV")}</button><button onClick={()=>{save("eleeveon-demo-audit.json",JSON.stringify({demonstration:true,title,source:history?mode:source,columns,rows:rows.map(r=>r.values)},null,2),"application/json");setFeedback("Sample evidence prepared.");}}>{t("Export evidence (JSON)")}</button><button onClick={()=>setFeedback(printSample(title,columns,rows)?"Sample print opened.":"Allow pop-ups to print the sample.")}>{t("Print")}</button></div>)}
  {tr(history&&!register&&<div className="ps-audit-context" aria-live="polite">{tr(recordMode?"Retained record dates, not verified historical authors.":mode==="pending"?"Saved on a device, not yet confirmed by the server.":"Compare device save and server event times.")}</div>)}
  {tr(view==="reconciliation"&&<><div className="ps-audit-metrics">{tr(report.totals.map(r=><div className="ps-audit-metric" key={r.currency}><div><span>{t("Recorded paid (")}{tr(r.currency)})</span><strong>{tr(amount(r.recordedPaid))}</strong></div><div><span>{t("Fee receipts (")}{tr(r.currency)})</span><strong>{tr(amount(r.receipts))}</strong></div></div>))}<div className="ps-audit-metric ps-audit-finding-count"><span>{t("Findings to review")}</span><strong aria-live="polite">{tr(report.issueCount)}</strong><small>{t("No balances changed.")}</small></div></div>
   <details className="ps-audit-ledger-details"><summary>{t("Full ledger totals")}</summary><div className="fa-totals">{tr(report.totals.map(r=><article key={r.currency}><strong>{tr(r.currency)}</strong><dl><dt>{t("Billed")}</dt><dd>{tr(amount(r.billed))}</dd><dt>{t("Recorded paid")}</dt><dd>{tr(amount(r.recordedPaid))}</dd><dt>{t("Fee receipts")}</dt><dd>{tr(amount(r.receipts))}</dd><dt>{t("Outstanding")}</dt><dd>{tr(amount(r.outstanding))}</dd><dt>{t("Other income")}</dt><dd>{tr(amount(r.income))}</dd><dt>{t("Expenses")}</dt><dd>{tr(amount(r.expense))}</dd></dl></article>))}</div></details></>)}
  {tr(feedback&&<div className="fa-note" role="status">{tr(feedback)}</div>)}
  <div id="ps-audit-results"><DemoTable columns={columns} rows={visibleRows}/></div>
  {tr(canExpand&&<button className="ps-audit-expand" type="button" aria-expanded={showAll} aria-controls="ps-audit-results" onClick={()=>setShowAll(s=>!s)}>{tr(showAll?"Show less":`Show all ${rows.length} ${view==="reconciliation"?"findings":"records"}`)} <span aria-hidden="true">{tr(showAll?"−":"+")}</span></button>)}
 </div>;
}
