"use client";
import React,{useEffect,useRef,useState} from "react";
import dynamic from "next/dynamic";
import {useAccount} from "../../context/account-context";
import {apiClient} from "../../lib/api/apiClient";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
import {WorkspacePickerGrid,WorkspacePickerCard,WorkspacePickerTrail} from "../role-portals/assessments/WorkspacePickerCards";
import {useRegisterBranchWorkspaceToolbar} from "../role-portals/shell/BranchWorkspaceToolbar";
import {printBranchTable} from "../role-portals/shell/BranchTablePrint";
import BranchViewportPortal from "../role-portals/shell/BranchViewportPortal";
import {FINANCIAL_METRICS,FIELDS,LABEL,METRICS,SCHOOL_STAGES,goalScopeMatches,metricActual,periodBounds,titleOf,validateData, type Kind,type OpsData,type OpsRecord,type Scope,type Staff,roleCanReadKind,roleCanWriteKind,roleCanMetric,roleCanTask,isRestrictedOperations,workspaceForRole} from "../../lib/platform-operations/operationsCore";
import {safeFinanceCsv} from "../../lib/finance/financeAuditCore";
import type {Coordinate,MapMarker} from "../../lib/maps";
import "./platform-operations.css";
import {buildReminders,reminderOwnership,reminderLabel,type ReminderBucket,type ReminderOwnership} from "../../lib/platform-operations/operationsReminders";
import ReleaseReadinessWorkspace from "./ReleaseReadinessWorkspace";
import KpiReviewWorkspace from "./KpiReviewWorkspace";
import PortalAccess from "./PortalAccess";
import HubCaseWorkspace from "./HubCaseWorkspace";

const SchoolMap=dynamic(()=>import("../maps/SchoolMap").then(m=>m.SchoolMap),{ssr:false,loading:()=> <div className="po-state">Opening map…</div>});
const LocationPicker=dynamic(()=>import("../maps/inputs/LocationPicker").then(m=>m.LocationPicker),{ssr:false,loading:()=> <div className="po-state">Opening map…</div>});
type Section="organisation"|"outreach"|"customer"|"platform"|"performance";
type View=Kind|"map"|"dashboard"|"audit"|"calendar"|"portalAccess"|"hubCases"|"reminders"|"reviews"|"readiness";
type Snapshot={scope:Scope;records:OpsRecord[];staff:Staff[];asOf:string};
type Form={id:string;kind:Kind;version?:number;departmentId:string;teamId:string;assigneeId:string;schoolRecordId:string;data:OpsData};
type AuditRow={id:string;recordId:string;kind:Kind;actorUserId:string;action:string;version:number;createdAt:string};
type BillingActual={from:string;to:string;currency:string;revenueMinor:number;payments:number;newPayingAccounts:number};
const SECTIONS:{key:Section;label:string;icon:string;views:View[]}[]=[
 {key:"organisation",label:"Organisation",icon:"👥",views:["department","team","member","portalAccess","audit"]},
 {key:"outreach",label:"Outreach",icon:"🏫",views:["school","map","encounter","task","reminders","calendar","campaign","proposal","expense","report"]},
 {key:"customer",label:"Customer service",icon:"🎧",views:["school","hubCases","support","onboarding","training","task","reminders","calendar","report"]},
 {key:"platform",label:"Platform work",icon:"🛠️",views:["technical","task","reminders","calendar","report","audit"]},
 {key:"performance",label:"Performance",icon:"📊",views:["dashboard","goal","actual","reviews","report","audit"]},
];
const VIEW_LABEL:Record<View,string>={...LABEL,portalAccess:"Portal access",hubCases:"Hub cases",map:"School map",dashboard:"Overview",audit:"Audit",calendar:"Calendar",reminders:"Reminders",reviews:"Period reviews",readiness:"Release readiness"};
const ICON:Record<View,string>={department:"🏢",team:"👥",member:"👤",portalAccess:"🔑",hubCases:"💬",school:"🏫",encounter:"💬",task:"✅",campaign:"📣",proposal:"📄",expense:"💰",support:"🎫",onboarding:"📋",training:"📚",technical:"🛠️",goal:"🎯",actual:"📈",report:"📝",map:"📍",dashboard:"📊",audit:"📜",calendar:"📅",reminders:"🔔",reviews:"📋",readiness:"🛡️"};
const MANAGE=new Set<Kind>(["department","team","member","goal"]);
const LINKED=new Set<Kind>(["encounter","proposal","onboarding","support","training"]);
const today=()=>new Date().toISOString().slice(0,10);
const show=(v:unknown)=>v===undefined||v===null||v===""?"—":typeof v==="number"?v.toLocaleString("en-GH",{maximumFractionDigits:2}):String(v);
const stamp=(v:string)=>new Date(v).toLocaleString("en-GH",{dateStyle:"medium",timeStyle:"short"});
const statusColor:Record<string,string>={prospect:"#94a3b8",contacted:"#3b82f6",interested:"#f59e0b","demonstration scheduled":"#8b5cf6",trial:"#0d9488",customer:"#16a34a","not interested":"#dc2626",inactive:"#64748b",completed:"#16a34a",resolved:"#16a34a",open:"#f59e0b",overdue:"#dc2626",today:"#d97706"};
const UUID=()=>crypto.randomUUID();
function createForm(kind:Kind,scope:Scope,schoolRecordId="",coordinate?:Coordinate):Form{
 const data:OpsData={};
 for(const f of FIELDS[kind]){
  if(f.required&&f.options)data[f.key]=f.options[0];
  else if(f.required&&f.type==="date")data[f.key]=today();
 }
 if(kind==="goal"){data.period="month";Object.assign(data,periodBounds("month",today()));}
 if(kind==="school"&&coordinate){data.latitude=coordinate.latitude;data.longitude=coordinate.longitude;}
 if(kind==="task")data.type="follow-up";
 return {id:UUID(),kind,departmentId:"",teamId:scope.role==="developer"?"":scope.teamIds.length===1?scope.teamIds[0]:"",assigneeId:MANAGE.has(kind)?"":scope.userId,schoolRecordId,data};
}
function toForm(r:OpsRecord):Form{return {id:r.id,kind:r.kind,version:r.version,departmentId:r.departmentId||"",teamId:r.teamId||"",assigneeId:r.assigneeId||"",schoolRecordId:r.schoolRecordId||"",data:{...r.data}};}
function exportFile(name:string,content:string,type:string){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function Pill({children}:{children:React.ReactNode}){return <span className="po-pill" style={{"--po-status":statusColor[String(children)]||"var(--primary-color,#2563eb)"} as React.CSSProperties}>{children}</span>;}
const colsFor:Partial<Record<Kind,string[]>>={school:["status","locality","contactName","phone","population"],encounter:["type","date","outcome","followUp","followUpStatus"],task:["type","status","priority","dueDate","completedDate"],member:["responsibility"],department:["notes"],team:["region"],goal:["metric","period","start","end","target"],actual:["date","value","denominator"],report:["period","start","end"],expense:["amount","date","reference"],proposal:["status","amount","date"],campaign:["status","start","end"],support:["status","priority","date","dueDate","completedDate"],onboarding:["status","dueDate","completedDate"],training:["status","date","completedDate"],technical:["type","status","priority","dueDate","completedDate"]};

function OperationsInner({routeKey,initialSection,initialView,accountId,userId,onBack,sessionDeveloper}:{routeKey:string;initialSection?:Section;initialView?:View;accountId:string;userId:string;onBack?:()=>void;sessionDeveloper:boolean}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [section,setSection]=useState<Section|null>(initialSection||null),[view,setView]=useState<View|null>(initialView||null);
 const [query,setQuery]=useState(""),[filter,setFilter]=useState(false),[more,setMore]=useState(false),[status,setStatus]=useState(""),[teamFilter,setTeamFilter]=useState(""),[departmentFilter,setDepartmentFilter]=useState(""),[periodFilter,setPeriodFilter]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState("");
 const [layout,setLayout]=useState<"auto"|"table"|"list">("auto"),[form,setForm]=useState<Form|null>(null),[formError,setFormError]=useState(""),[saving,setSaving]=useState(false),[audit,setAudit]=useState<AuditRow[]|null>(null),[details,setDetails]=useState<OpsRecord|null>(null),[billing,setBilling]=useState<Record<string,BillingActual>>({});
 const [mapSelected,setMapSelected]=useState(""),[mapAdd,setMapAdd]=useState(false),[geoError,setGeoError]=useState(""),[page,setPage]=useState(0);
 const [reminderDay,setReminderDay]=useState(today),[reminderBucket,setReminderBucket]=useState<ReminderBucket|"all">("all"),[reminderOwner,setReminderOwner]=useState<ReminderOwnership|null>(null),[reminderKind,setReminderKind]=useState(""),[reminderPriority,setReminderPriority]=useState("");
 // Date-only reminder rollover; no server requests, no running timer while hidden.
 useEffect(()=>{let timer:ReturnType<typeof setInterval>|undefined;const update=()=>{if(timer)clearInterval(timer);timer=undefined;if(document.visibilityState==="visible"){setReminderDay(today());timer=setInterval(()=>setReminderDay(today()),60000);}};update();document.addEventListener("visibilitychange",update);return()=>{if(timer)clearInterval(timer);document.removeEventListener("visibilitychange",update);};},[]);
 const active=useRef(true),seq=useRef(0),abort=useRef<AbortController|null>(null),saveLock=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;seq.current++;abort.current?.abort();};},[]);
 const check=(generation:number)=>{if(!active.current||!isSessionGenerationCurrent(generation))throw Error("Workspace changed. Reopen Operations.");};
 async function load(){
  abort.current?.abort();const controller=new AbortController();abort.current=controller;const id=++seq.current,g=getSessionGeneration();
  setBusy(true);setError("");
  try{const result=await apiClient<Snapshot>("/platform-operations/snapshot",{signal:controller.signal});check(g);if(result.scope.accountId!==accountId||result.scope.userId!==userId||!Array.isArray(result.records))throw Error("The response belongs to another workspace.");if(id===seq.current){setSnapshot(result);setBilling({});}}
  catch(e){if(id===seq.current&&active.current)setError(e instanceof Error?e.message:"Unable to load operations.");}
  finally{if(id===seq.current&&active.current)setBusy(false);}
 }
 useEffect(()=>{void load();},[accountId,userId]);
 const scope=snapshot?.scope,records=snapshot?.records||[],staff=snapshot?.staff||[],dev=scope?.role==="developer";
 const names=new Map(records.map(r=>[r.id,titleOf(r)])),staffNames=new Map(staff.map(r=>[r.id,r.fullName||r.email]));
 const name=(id:string|null|undefined)=>id?names.get(id)||"Retained reference":"—",person=(id:string|null|undefined)=>id?staffNames.get(id)||"Retained member":"—";
 const schools=records.filter(r=>r.kind==="school"),teams=records.filter(r=>r.kind==="team"),departments=records.filter(r=>r.kind==="department"),goals=records.filter(r=>r.kind==="goal");
 const restricted=!!scope&&isRestrictedOperations(scope.role),manager=scope?.role==="marketing_manager";
 const permitted=(k:Kind)=>!!scope&&roleCanWriteKind(scope.role,k);
 const editable=(r:OpsRecord)=>!!scope&&permitted(r.kind)&&(dev||manager&&!!r.teamId&&scope.teamIds.includes(r.teamId)||r.ownerUserId===scope.userId||r.assigneeId===scope.userId);
 const visibleSections=SECTIONS.filter(s=>restricted?s.key===workspaceForRole(scope?.role)||s.key==="performance":dev||s.key!=="organisation");
 const visibleView=(v:View)=>v==="hubCases"?dev||scope?.role==="customer_service":v==="portalAccess"?dev:scope&&!isRestrictedOperations(scope.role)?dev||!["department","team","member"].includes(v):scope&&(v==="map"?scope.role!=="customer_service":v==="calendar"||v==="reminders"||v==="reviews"||v==="dashboard"||v==="audit"||roleCanReadKind(scope.role,v as Kind));
 const selectSection=(s:Section|null)=>{setSection(s);setView(null);resetFilters();setMore(false);setFilter(false);};
 function resetFilters(){setQuery("");setStatus("");setTeamFilter("");setDepartmentFilter("");setPeriodFilter("");setFrom("");setTo("");setReminderBucket("all");setReminderOwner(null);setReminderKind("");setReminderPriority("");setPage(0);}
 function openView(v:View){setView(v);resetFilters();setMore(false);setFilter(false);setMapSelected("");if(v==="audit")void loadAudit();}
 const isKind=(v:View|null):v is Kind=>!!v&&Object.prototype.hasOwnProperty.call(LABEL,v);
 function newRecord(k:Kind,school="",coordinate?:Coordinate){if(!scope||!permitted(k)){setError("This operation requires developer access.");return;}const next=createForm(k,scope,school,coordinate);
 if(restricted){
   const selectedSchool=schools.find(r=>r.id===school);
   if(selectedSchool?.teamId&&scope.teamIds.includes(selectedSchool.teamId)){next.teamId=selectedSchool.teamId;next.departmentId=selectedSchool.departmentId||"";}
   if(k==="goal"&&!roleCanMetric(scope.role,next.data.metric))next.data.metric=scope.role==="customer_service"?"support resolved":"visits";
 }
 setForm(next);setFormError("");setGeoError("");}
 function edit(r:OpsRecord,complete=false){if(!editable(r))return;const f=toForm(r);
  if(complete&&r.kind==="encounter"){f.data.followUpStatus="completed";f.data.followUpCompletedDate=today();}
  if(complete&&r.kind==="task"){f.data.status="completed";f.data.completedDate=today();}
  setForm(f);setFormError("");setGeoError("");}
 async function save(archive=false){
  if(!form||!scope||saveLock.current)return;
  if(archive&&!window.confirm("Archive this record? The audit entry and retained record remain on the server."))return;
  saveLock.current=true;setSaving(true);setFormError("");const g=getSessionGeneration(),f=form;
  try{
   const data=archive?{}:validateData(f.kind,f.data);
   const body={...f,data,archive};
   const result=await apiClient<OpsRecord>("/platform-operations/records"+(f.version?"/"+encodeURIComponent(f.id):""),{method:f.version?"PATCH":"POST",body});check(g);
   if(result.id!==f.id||result.kind!==f.kind)throw Error("Unexpected saved record.");
   setSnapshot(old=>old?{...old,records:result.isDeleted?old.records.filter(r=>r.id!==result.id):[result,...old.records.filter(r=>r.id!==result.id)]}:old);
   setForm(null);setDetails(null);setBilling({});
  }catch(e){if(active.current)setFormError(e instanceof Error?e.message:"Unable to save. Your form remains open.");}
  finally{saveLock.current=false;if(active.current)setSaving(false);}
 }
 async function loadAudit(){
  const g=getSessionGeneration();setError("");setAudit(null);
  try{const result=await apiClient<AuditRow[]>("/platform-operations/audit");check(g);setAudit(result);}
  catch(e){if(active.current)setError(e instanceof Error?e.message:"Unable to load audit.");}
 }
 async function loadBilling(goal:OpsRecord){
  const key=String(goal.data.start)+"/"+String(goal.data.end),g=getSessionGeneration();setError("");
  try{const result=await apiClient<BillingActual>("/platform-operations/billing-actuals?"+new URLSearchParams({from:String(goal.data.start),to:String(goal.data.end)}));check(g);setBilling(b=>({...b,[key]:result}));}
  catch(e){if(active.current)setError(e instanceof Error?e.message:"Unable to load billing actuals.");}
 }
 const filtered=(r:OpsRecord)=>{
  const metricPeriod=view==="dashboard"||view==="goal"||view==="report";
  const d=String(r.data.date||r.data.dueDate||r.data.completedDate||r.createdAt).slice(0,10);
  const rangeMatch=metricPeriod&&r.data.start&&r.data.end?(!from||String(r.data.end)>=from)&&(!to||String(r.data.start)<=to):(!from||d>=from)&&(!to||d<=to);
  return (!query||[titleOf(r),...Object.values(r.data),name(r.teamId),name(r.departmentId),name(r.schoolRecordId),person(r.assigneeId)].some(v=>show(v).toLowerCase().includes(query.trim().toLowerCase())))&&(!status||String(r.data.status)===status)&&(!teamFilter||r.teamId===teamFilter)&&(!departmentFilter||r.departmentId===departmentFilter)&&(!periodFilter||r.data.period===periodFilter)&&rangeMatch;
 };
 const kindRows=isKind(view)?records.filter(r=>r.kind===view&&filtered(r)):[];
 const ownership=reminderOwner??(dev||manager?"all":"mine");
 const allReminders=scope?buildReminders(records,scope,reminderDay):[];
 const defaultReminders=scope?allReminders.filter(x=>reminderOwnership(x.record,scope,dev||manager?"all":"mine")):[];
 const alertCount=defaultReminders.filter(x=>x.days<=0).length;
 const reminderRows=scope?allReminders.filter(x=>{
  const r=x.record;
  return reminderOwnership(r,scope,ownership)&&(!reminderKind||r.kind===reminderKind)&&(!reminderPriority||r.data.priority===reminderPriority)&&(!teamFilter||r.teamId===teamFilter)&&(!departmentFilter||r.departmentId===departmentFilter)&&(!from||x.dueDate>=from)&&(!to||x.dueDate<=to)&&(!query||[titleOf(r),...Object.values(r.data),name(r.teamId),name(r.schoolRecordId),person(r.assigneeId)].some(v=>show(v).toLowerCase().includes(query.trim().toLowerCase())));
 }):[];
 const matchingReminders=reminderRows.filter(x=>reminderBucket==="all"||x.bucket===reminderBucket);
 const pageSize=50;const reminderPage=Math.min(page,Math.max(0,Math.ceil(matchingReminders.length/pageSize)-1));const shownReminders=matchingReminders.slice(reminderPage*pageSize,(reminderPage+1)*pageSize);const shown=kindRows.slice(page*pageSize,(page+1)*pageSize);
 const displayTitle=(r:OpsRecord)=>r.kind==="member"?person(String(r.data.userId)):titleOf(r);
 const fields=isKind(view)?colsFor[view]||[]:[];
 const columnNames=["Record",...fields.map(k=>FIELDS[view as Kind].find(f=>f.key===k)?.label||k),"Team","Assigned to","School"];
 const values=(r:OpsRecord)=>[displayTitle(r),...fields.map(k=>show(r.data[k])),name(r.teamId),person(r.assigneeId),name(r.schoolRecordId)];
 const goalActual=(r:OpsRecord)=>{
  const a=metricActual(r,records),b=billing[String(r.data.start)+"/"+String(r.data.end)];
  if(b&&r.data.metric==="new paying accounts")return {...a,value:b.newPayingAccounts,reason:undefined};
  if(b&&r.data.metric==="subscription revenue GHS")return {...a,value:b.revenueMinor/100,reason:undefined};
  return a;
 };
 const perfGoals=goals.filter(filtered);
 const performanceRows=perfGoals.map(r=>[titleOf(r),show(r.data.metric),show(r.data.start)+" – "+show(r.data.end),name(r.teamId),person(r.assigneeId),show(r.data.target),show(goalActual(r).value),goalActual(r).unit]);
 const performanceColumns=["Goal","KPI","Period","Team","Assigned to","Target","Actual","Unit"];
 const reminderColumns=["Activity","Type","School","Assigned to","Due date","Timing","Priority"];
 const reminderValues=(x:typeof allReminders[number])=>[titleOf(x.record),LABEL[x.record.kind],name(x.record.schoolRecordId),person(x.record.assigneeId),x.dueDate,reminderLabel(x),show(x.record.data.priority)];
 const reportRows=view==="reminders"?shownReminders.map(reminderValues):view==="dashboard"?performanceRows:shown.map(values);
 const reportColumns=view==="reminders"?reminderColumns:view==="dashboard"?performanceColumns:columnNames;
 function print(){if(view==="readiness"){window.dispatchEvent(new Event("eleeveon-operations-readiness-print"));return;}if(view==="reviews"){window.dispatchEvent(new Event("eleeveon-kpi-review-print"));return;}if(view==="hubCases"){window.dispatchEvent(new Event("eleeveon-hub-case-print"));return;}if(view==="portalAccess"){window.dispatchEvent(new Event("eleeveon-portal-access-print"));return;}if(!isKind(view)&&view!=="dashboard"&&view!=="reminders"){setMore(true);return;}printBranchTable({title:VIEW_LABEL[view!],subtitle:"Eleeveon platform operations · visible records",columns:reportColumns.map((label,i)=>({key:String(i),label})),rows:reportRows.map(row=>Object.fromEntries(row.map((v,i)=>[String(i),v])))});}
 function download(){if(!isKind(view)&&view!=="dashboard"&&view!=="reminders")return;exportFile("eleeveon-operations-"+view+"-"+today()+".csv","\uFEFF"+safeFinanceCsv([reportColumns,...reportRows]),"text/csv;charset=utf-8");setMore(false);}
 function add(){if(view==="readiness")return;if(view==="reviews"){window.dispatchEvent(new Event("eleeveon-kpi-review-add"));return;}if(view==="hubCases"){window.dispatchEvent(new Event("eleeveon-hub-case-add"));return;}if(view==="portalAccess"){window.dispatchEvent(new Event("eleeveon-portal-access-add"));return;}if(isKind(view)){newRecord(view);return;}if(view==="map"&&permitted("school")){setMapAdd(true);return;}if(view==="dashboard"){newRecord(dev||manager?"goal":"actual");return;}if(view==="calendar"||view==="reminders"){newRecord("task");return;}if(section==="organisation"){newRecord("team");return;}if(section==="performance"){newRecord(permitted("goal")?"goal":"actual");return;}if(section==="customer"&&restricted){newRecord("support");return;}if(section==="platform"){newRecord("technical");return;}newRecord("school");}
 useRegisterBranchWorkspaceToolbar(routeKey,{add,search:v=>{if(view==="reviews"){window.dispatchEvent(new CustomEvent("eleeveon-kpi-review-search",{detail:v}));return;}if(view==="hubCases"){window.dispatchEvent(new CustomEvent("eleeveon-hub-case-search",{detail:v}));return;}if(view==="portalAccess"){window.dispatchEvent(new CustomEvent("eleeveon-portal-access-search",{detail:v}));return;}setQuery(v);setPage(0);},filter:()=>view==="readiness"?undefined:view==="reviews"?window.dispatchEvent(new Event("eleeveon-kpi-review-filter")):view==="hubCases"?window.dispatchEvent(new Event("eleeveon-hub-case-filter")):view==="portalAccess"?window.dispatchEvent(new Event("eleeveon-portal-access-filter")):setFilter(v=>!v),more:()=>view==="readiness"?window.dispatchEvent(new Event("eleeveon-operations-readiness-refresh")):view==="reviews"?window.dispatchEvent(new Event("eleeveon-kpi-review-more")):view==="hubCases"?window.dispatchEvent(new Event("eleeveon-hub-case-more")):view==="portalAccess"?window.dispatchEvent(new Event("eleeveon-portal-access-more")):setMore(v=>!v),print});
 const currentSection=SECTIONS.find(s=>s.key===section);
 const setData=(key:string,v:string|number|null)=>setForm(f=>{
  if(!f)return f;const data={...f.data,[key]:v};
  if(f.kind==="encounter"&&key==="followUp"&&v!==f.data.followUp){data.followUpStatus=v?"pending":null;data.followUpCompletedDate=null;}
  if(f.kind==="encounter"&&key==="followUpStatus"){data.followUpCompletedDate=v==="completed"?data.followUpCompletedDate||today():null;}
  return {...f,data};
 });
 const setField=(key:string,v:string)=>setForm(f=>f?{...f,[key]:v,...(key==="departmentId"?{teamId:""}: {})}:f);
 const setPeriod=(period:string,anchor?:string)=>setForm(f=>f?{...f,data:{...f.data,period,...(periodBounds(period,anchor||String(f.data.start||today()))||{})}}:f);
 const coordinates=(r:OpsRecord)=>typeof r.data.latitude==="number"&&typeof r.data.longitude==="number"?{latitude:r.data.latitude,longitude:r.data.longitude}:null;
 const markers:MapMarker[]=schools.filter(filtered).flatMap(r=>{const c=coordinates(r);return c?[{id:r.id,entityType:"school",coordinate:c,title:displayTitle(r),subtitle:show(r.data.status),description:show(r.data.locality),layerId:String(r.data.status||"prospect"),status:String(r.data.status||"prospect"),accuracyMeters:typeof r.data.accuracy==="number"?r.data.accuracy:null}]:[];});
 const selectedSchool=schools.find(r=>r.id===mapSelected);
 function gps(){
  if(!form)return;setGeoError("");if(!navigator.geolocation){setGeoError("Location services are unavailable.");return;}
  const id=form.id;
  navigator.geolocation.getCurrentPosition(p=>setForm(f=>f?.id===id?{...f,data:{...f.data,latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:Math.round(p.coords.accuracy)}}:f),()=>setGeoError("Could not obtain your location. Check device permissions or drop a pin manually."),{enableHighAccuracy:true,timeout:15000,maximumAge:0});
 }
 function chooseCoordinates(c:Coordinate|null){
  setForm(f=>f?{...f,data:{...f.data,latitude:c?.latitude??null,longitude:c?.longitude??null,accuracy:null}}:f);
 }
 const calendar=records.filter(r=>["task","encounter","onboarding","training","technical"].includes(r.kind)&&filtered(r)&&(r.data.dueDate||r.data.followUp||r.data.date)).sort((a,b)=>String(a.data.dueDate||a.data.followUp||a.data.date).localeCompare(String(b.data.dueDate||b.data.followUp||b.data.date)));
 const reportSummary=(r:OpsRecord)=>METRICS.filter(m=>scope&&roleCanMetric(scope.role,m)&&!["manual sum","manual ratio",...FINANCIAL_METRICS].includes(m)).map(m=>({metric:m,actual:metricActual({...r,kind:"goal",data:{...r.data,metric:m}},records)}));
 return <section className="po">
  {(section||view)&&view!=="hubCases"&&<WorkspacePickerTrail back={view?{label:currentSection?.label||"Operations",onClick:()=>view===initialView&&onBack?onBack():setView(null)}:initialSection?undefined:{label:"Operations",onClick:()=>selectSection(null)}} context={view?VIEW_LABEL[view]:currentSection?.label}/>}
  {error&&view!=="readiness"&&<div className="po-error" role="alert">{error} <button onClick={()=>void load()}>Reload records</button>{sessionDeveloper&&<button onClick={()=>openView("readiness")}>Release readiness</button>}</div>}
  {view==="readiness"&&(sessionDeveloper||dev)?<ReleaseReadinessWorkspace onRetry={()=>{selectSection(null);void load();}}/>:busy&&!snapshot?<div className="po-state">Loading operations…</div>:!snapshot?<div className="po-state"><button onClick={()=>void load()}>Load operations</button></div>:!section&&!view?<WorkspacePickerGrid label="Business operations">{dev&&<WorkspacePickerCard kind="setup" title="Release readiness" icon={ICON.readiness} onOpen={()=>openView("readiness")}/>}<WorkspacePickerCard kind="setup" title="Reminders" icon={ICON.reminders} detail={alertCount?alertCount+" due or overdue":"No work due today"} status={alertCount?"orange":"green"} onOpen={()=>openView("reminders")}/>{visibleSections.map(s=><WorkspacePickerCard key={s.key} kind="setup" title={s.label} icon={s.icon} onOpen={()=>selectSection(s.key)}/>)}</WorkspacePickerGrid>:!view?<WorkspacePickerGrid label={currentSection?.label}>{currentSection?.views.filter(visibleView).map(v=><WorkspacePickerCard key={v} kind="setup" title={VIEW_LABEL[v]} icon={ICON[v]} detail={v==="reminders"?(alertCount?alertCount+" due or overdue":"No work due today"):undefined} status={v==="reminders"?(alertCount?"orange":"green"):undefined} onOpen={()=>openView(v)}/>)}</WorkspacePickerGrid>:view==="reviews"&&scope?<KpiReviewWorkspace scope={scope} goals={goals} onReload={()=>void load()}/>:view==="hubCases"&&scope?<HubCaseWorkspace scope={scope} records={records} staff={staff} onChanged={()=>void load()} onBackToWork={initialView==="hubCases"?undefined:()=>setView(null)}/>:<>
    {filter&&<div className="po-filter"><label>Search<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label><label>Department<select value={departmentFilter} onChange={e=>{setDepartmentFilter(e.target.value);setPage(0);}}><option value="">All departments</option>{departments.map(r=><option key={r.id} value={r.id}>{titleOf(r)}</option>)}</select></label><label>Team<select value={teamFilter} onChange={e=>{setTeamFilter(e.target.value);setPage(0);}}><option value="">All teams</option>{teams.map(r=><option key={r.id} value={r.id}>{titleOf(r)}</option>)}</select></label>{(view==="dashboard"||view==="goal"||view==="report")&&<label>Period<select value={periodFilter} onChange={e=>setPeriodFilter(e.target.value)}><option value="">All periods</option>{["year","quarter","month","week","custom","daily","weekly","monthly","annual"].map(v=><option key={v}>{v}</option>)}</select></label>}
     {isKind(view)&&FIELDS[view].some(f=>f.key==="status")&&<label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}><option value="">All statuses</option>{FIELDS[view].find(f=>f.key==="status")?.options?.map(v=><option key={v}>{v}</option>)}</select></label>}
     {view==="reminders"&&<><label>Assignment<select value={ownership} onChange={e=>{setReminderOwner(e.target.value as ReminderOwnership);setPage(0);}}><option value="mine">My work</option><option value="all">All accessible work</option><option value="unassigned">Unassigned</option></select></label><label>Activity<select value={reminderKind} onChange={e=>{setReminderKind(e.target.value);setPage(0);}}><option value="">All activities</option>{(["encounter","task","support","onboarding","training","technical"] as Kind[]).filter(k=>scope&&roleCanReadKind(scope.role,k)).map(k=><option value={k} key={k}>{LABEL[k]}</option>)}</select></label><label>Priority<select value={reminderPriority} onChange={e=>{setReminderPriority(e.target.value);setPage(0);}}><option value="">All priorities</option>{["urgent","high","normal","low"].map(v=><option key={v}>{v}</option>)}</select></label></>}
     {view==="map"&&<label>Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{SCHOOL_STAGES.map(v=><option key={v}>{v}</option>)}</select></label>}
     <label>From<input type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(0);}}/></label><label>To<input type="date" value={to} onChange={e=>{setTo(e.target.value);setPage(0);}}/></label><button onClick={resetFilters}>Clear</button><button className="po-primary" onClick={()=>setFilter(false)}>Apply</button></div>}
    {more&&<div className="po-actions"><button onClick={()=>void load()}>Refresh</button>{(isKind(view)||view==="dashboard"||view==="reminders")&&<><button onClick={download}>Export CSV (displayed)</button><button onClick={print}>Print</button></>}{(isKind(view)||view==="reminders")&&<><button className={layout==="table"?"active":""} onClick={()=>setLayout("table")}>Table</button><button className={layout==="list"?"active":""} onClick={()=>setLayout("list")}>List</button><button className={layout==="auto"?"active":""} onClick={()=>setLayout("auto")}>Automatic</button></>}<button onClick={()=>setMore(false)}>Close</button></div>}
    {view==="portalAccess"&&dev?<PortalAccess teams={teams} onChanged={()=>void load()}/>:view==="dashboard"?<><div className="po-actions">{permitted("goal")&&<button onClick={()=>newRecord("goal")}>Add goal</button>}<button onClick={()=>newRecord("actual")}>Record actual</button></div><div className="po-kpi-grid">{perfGoals.map(r=>{const a=goalActual(r),target=Number(r.data.target),value=a.value,ratio=value===null?null:target>0?value/target:null,max=Math.max(1,target,value||0);return <article className="po-card" key={r.id}><header><b>{titleOf(r)}</b><Pill>{String(r.data.period)}</Pill></header><small>{show(r.data.start)} – {show(r.data.end)} · {r.teamId?name(r.teamId):r.departmentId?name(r.departmentId):"Organisation"}{r.assigneeId?" · "+person(r.assigneeId):""}</small><div className="po-kpi-value"><strong>{value===null?"—":show(value)}</strong><span>/ {show(target)} {a.unit}</span></div><div className="po-bar-row"><small>Target</small><div className="po-bar"><i style={{width:100*target/max+"%"}}/></div><span>{show(target)}</span></div><div className="po-bar-row"><small>Actual</small><div className="po-bar actual"><i style={{width:100*(value||0)/max+"%"}}/></div><span>{show(value)}</span></div>{value!==null&&<small>{ratio===null?(target===0?"Zero target":"") : (ratio*100).toFixed(1)+"% of target"} · {r.data.direction==="lower"?"Lower is better":"Higher is better"}</small>}{a.reason&&<small>{a.reason}</small>}{dev&&FINANCIAL_METRICS.includes(r.data.metric as typeof FINANCIAL_METRICS[number])&&<button onClick={()=>void loadBilling(r)}>Load verified actual</button>}{editable(r)&&<button onClick={()=>edit(r)}>Edit goal</button>}</article>;})}</div>{!perfGoals.length&&<div className="po-state">No matching goals.</div>}</>:
    view==="map"?<><div className="po-actions"><button className={mapAdd?"active":""} onClick={()=>setMapAdd(v=>!v)}>{mapAdd?"Select location on map":"Add at map pin"}</button><button onClick={()=>newRecord("school")}>Add school</button><span>{markers.length} pinned · {schools.filter(filtered).length} visible</span></div><SchoolMap markers={markers} height="min(63vh,680px)" searchable filterable fitMarkers onMarkerSelect={m=>setMapSelected(m?.id||"")} onCoordinateSelect={c=>{if(mapAdd){newRecord("school","",c);setMapAdd(false);}}} tileUrl={process.env.NEXT_PUBLIC_ELEEVEON_MAP_TILE_URL||undefined} tileAttribution={process.env.NEXT_PUBLIC_ELEEVEON_MAP_ATTRIBUTION||undefined}/>{selectedSchool&&<div className="po-card"><b>{displayTitle(selectedSchool)}</b><small>{show(selectedSchool.data.status)} · {show(selectedSchool.data.locality)}</small><div className="po-actions"><button onClick={()=>setDetails(selectedSchool)}>Details</button>{editable(selectedSchool)&&<button onClick={()=>edit(selectedSchool)}>Edit location</button>}<button onClick={()=>newRecord("encounter",selectedSchool.id)}>Record encounter</button>{coordinates(selectedSchool)&&<a href={"https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(String(selectedSchool.data.latitude)+","+String(selectedSchool.data.longitude))} target="_blank" rel="noreferrer">Directions ↗</a>}</div></div>}</>:
    view==="reminders"?<>
     <div className="po-actions" aria-label="Reminder timing">{([{key:"all",label:"All"},{key:"overdue",label:"Overdue"},{key:"today",label:"Today"},{key:"upcoming",label:"Next 7 days"},{key:"later",label:"Later"}] as const).map(b=><button key={b.key} className={reminderBucket===b.key?"active":""} aria-pressed={reminderBucket===b.key} onClick={()=>{setReminderBucket(b.key);setPage(0);}}>{b.label} ({b.key==="all"?reminderRows.length:reminderRows.filter(x=>x.bucket===b.key).length})</button>)}<span className="po-spacer"/><small>{ownership==="mine"?"My work":ownership==="unassigned"?"Unassigned":"All accessible work"} · {reminderDay}</small></div>
     {matchingReminders.length?<><div className={"po-table po-layout-"+layout}><table><thead><tr>{reminderColumns.map(c=><th key={c}>{c}</th>)}<th>Actions</th></tr></thead><tbody>{shownReminders.map(x=><tr key={x.record.id}>{reminderValues(x).map((v,i)=><td key={i} data-label={reminderColumns[i]}>{i===0?<b>{v}</b>:i===5?<span className="po-pill" style={{"--po-status":statusColor[x.bucket]||"var(--po-primary)"} as React.CSSProperties}>{v}</span>:v}</td>)}<td data-label="Actions"><button onClick={()=>setDetails(x.record)}>View</button>{editable(x.record)&&<><button onClick={()=>edit(x.record)}>Edit</button>{["task","encounter"].includes(x.record.kind)&&<button onClick={()=>edit(x.record,true)}>Complete</button>}</>}</td></tr>)}</tbody></table></div>{matchingReminders.length>pageSize&&<div className="po-actions"><button disabled={!reminderPage} onClick={()=>setPage(reminderPage-1)}>Previous</button><span>Page {reminderPage+1}</span><button disabled={(reminderPage+1)*pageSize>=matchingReminders.length} onClick={()=>setPage(reminderPage+1)}>Next</button></div>}</>:<div className="po-state">No matching reminders.</div>}
    </>:
    view==="calendar"?<><div className="po-actions"><button onClick={()=>newRecord("task")}>Add appointment or follow-up</button></div>{calendar.length?<div className="po-table"><table><thead><tr><th>Date</th><th>Activity</th><th>School</th><th>Status</th><th>Actions</th></tr></thead><tbody>{calendar.map(r=><tr key={r.id}><td data-label="Date">{show(r.data.dueDate||r.data.followUp||r.data.date)}</td><td data-label="Activity">{titleOf(r)}</td><td data-label="School">{name(r.schoolRecordId)}</td><td data-label="Status">{show(r.data.status)}</td><td data-label="Actions"><button onClick={()=>setDetails(r)}>View</button>{editable(r)&&<button onClick={()=>edit(r)}>Edit</button>}</td></tr>)}</tbody></table></div>:<div className="po-state">No scheduled activities.</div>}</>:
    view==="audit"?<><div className="po-actions"><button onClick={()=>void loadAudit()}>Refresh</button><small>Latest 100 {dev?"platform":manager?"team":"personal"} record actions · server acceptance times</small></div>{audit===null?<div className="po-state">Loading audit…</div>:audit.length?<div className="po-table"><table><thead><tr><th>Server time</th><th>Record</th><th>Action</th><th>Revision</th><th>Actor</th></tr></thead><tbody>{audit.map(r=><tr key={r.id}><td data-label="Server time">{stamp(r.createdAt)}</td><td data-label="Record">{VIEW_LABEL[r.kind]}<small>{name(r.recordId)} · {r.recordId}</small></td><td data-label="Action"><Pill>{r.action}</Pill></td><td data-label="Revision">{r.version}</td><td data-label="Actor">{person(r.actorUserId)}</td></tr>)}</tbody></table></div>:<div className="po-state">No recorded operations yet.</div>}</>:
    isKind(view)?<><div className="po-actions po-list-heading"><span>{kindRows.length} records</span>{permitted(view)&&<button onClick={()=>newRecord(view)}>Add {view==="actual"?"actual":view}</button>}</div>{!kindRows.length?<div className="po-state">No matching records.</div>:<><div className={"po-table po-layout-"+layout}><table><thead><tr>{columnNames.map(c=><th key={c}>{c}</th>)}<th>Actions</th></tr></thead><tbody>{shown.map(r=><tr key={r.id}>{values(r).map((v,i)=><td key={i} data-label={columnNames[i]}>{i===0?<b>{v}</b>:fields[i-1]==="status"?<Pill>{v}</Pill>:v}</td>)}<td data-label="Actions"><button onClick={()=>setDetails(r)}>View</button>{editable(r)&&<button onClick={()=>edit(r)}>Edit</button>}{r.kind==="school"&&permitted("encounter")&&<button onClick={()=>newRecord("encounter",r.id)}>Encounter</button>}{r.kind==="school"&&restricted&&scope?.role==="customer_service"&&<button onClick={()=>newRecord("support",r.id)}>Support</button>}</td></tr>)}</tbody></table></div>{kindRows.length>pageSize&&<div className="po-actions"><button disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1}</span><button disabled={(page+1)*pageSize>=kindRows.length} onClick={()=>setPage(p=>p+1)}>Next</button></div>}</>}</>:null}
  </>}
  {details&&<BranchViewportPortal><div className="ba-modal-backdrop"><div className="ba-modal po-dialog po"><header><b>{displayTitle(details)}</b><button aria-label="Close details" onClick={()=>setDetails(null)}>×</button></header><div className="po-dialog-body"><dl className="po-details">{FIELDS[details.kind].filter(f=>details.data[f.key]!=null&&details.data[f.key]!=="").map(f=><React.Fragment key={f.key}><dt>{f.label}</dt><dd>{show(details.data[f.key])}</dd></React.Fragment>)}<dt>Department</dt><dd>{name(details.departmentId)}</dd><dt>Team</dt><dd>{name(details.teamId)}</dd><dt>Assigned to</dt><dd>{person(details.assigneeId)}</dd><dt>Created</dt><dd>{stamp(details.createdAt)}</dd><dt>Updated</dt><dd>{stamp(details.updatedAt)}</dd><dt>Revision</dt><dd>{details.version}</dd></dl>
   {details.kind==="school"&&<><b>Relationship history</b>{records.filter(r=>r.schoolRecordId===details.id).sort((a,b)=>String(b.data.date||b.createdAt).localeCompare(String(a.data.date||a.createdAt))).map(r=><button className="po-timeline" key={r.id} onClick={()=>setDetails(r)}><small>{show(r.data.date||r.createdAt.slice(0,10))} · {LABEL[r.kind]}</small><b>{titleOf(r)}</b><span>{show(r.data.outcome||r.data.status||r.data.notes)}</span></button>)}</>}
   {details.kind==="report"&&<><b>Activity summary from retained records</b><dl className="po-details">{reportSummary(details).map(r=><React.Fragment key={r.metric}><dt>{r.metric}</dt><dd>{show(r.actual.value)} {r.actual.unit}</dd></React.Fragment>)}</dl></>}</div><footer>{details.kind==="school"&&permitted("encounter")&&<button onClick={()=>{setDetails(null);newRecord("encounter",details.id);}}>Record encounter</button>}{details.kind==="school"&&scope?.role==="customer_service"&&<button onClick={()=>{setDetails(null);newRecord("support",details.id);}}>Record support</button>}{editable(details)&&<button className="po-primary" onClick={()=>{const r=details;setDetails(null);edit(r);}}>Edit</button>}<button onClick={()=>setDetails(null)}>Close</button></footer></div></div></BranchViewportPortal>}
  {form&&<BranchViewportPortal><div className="ba-modal-backdrop"><form className="ba-modal po-dialog po" onSubmit={e=>{e.preventDefault();void save();}}><header><b>{form.version?"Edit":"Add"} · {LABEL[form.kind]}</b><button type="button" aria-label="Close form" disabled={saving} onClick={()=>setForm(null)}>×</button></header><div className="po-dialog-body">
  {formError&&<div className="po-error" role="alert">{formError}</div>}
  <div className="po-form-grid">
    {form.kind!=="department"&&form.kind!=="team"&&form.kind!=="member"&&form.kind!=="school"&&<label>School{LINKED.has(form.kind)?" *":""}<select value={form.schoolRecordId} required={LINKED.has(form.kind)} disabled={!!form.version&&!dev} onChange={e=>setField("schoolRecordId",e.target.value)}><option value="">No school</option>{schools.map(r=><option key={r.id} value={r.id}>{titleOf(r)}</option>)}</select></label>}
    {form.kind!=="department"&&<label>Department<select value={form.departmentId} disabled={!dev} required={form.kind==="team"} onChange={e=>setField("departmentId",e.target.value)}><option value="">Organisation</option>{departments.map(r=><option key={r.id} value={r.id}>{titleOf(r)}</option>)}</select></label>}
    {!["department","team"].includes(form.kind)&&<label>Team<select value={form.teamId} required={form.kind==="member"||restricted} disabled={!!form.version&&(!dev||["encounter","actual","expense","report"].includes(form.kind))} onChange={e=>{const team=teams.find(r=>r.id===e.target.value);setForm(f=>f?{...f,teamId:e.target.value,departmentId:team?.departmentId||f.departmentId}:f);}}><option value="">No team</option>{teams.filter(r=>!form.departmentId||r.departmentId===form.departmentId).map(r=><option key={r.id} value={r.id}>{titleOf(r)}</option>)}</select></label>}
    {!["department","team","member"].includes(form.kind)&&<label>Assigned to<select value={form.assigneeId} disabled={(!dev&&!manager)||!!form.version&&["encounter","actual","expense","report"].includes(form.kind)} onChange={e=>setField("assigneeId",e.target.value)}><option value="">Organisation / unassigned</option>{staff.map(r=><option key={r.id} value={r.id}>{r.fullName}</option>)}</select></label>}
    {FIELDS[form.kind].filter(f=>!(form.kind==="encounter"&&(f.key==="followUpStatus"&&!form.data.followUp||f.key==="followUpCompletedDate"&&form.data.followUpStatus!=="completed"))&&!(form.kind==="school"&&["latitude","longitude","accuracy"].includes(f.key))&&!(["linkedAccountId","supportTeamId"].includes(f.key)&&!dev)&&!(form.kind==="goal"&&["metricKey","unit"].includes(f.key)&&!String(form.data.metric).startsWith("manual "))).map(f=><label key={f.key} className={f.type==="textarea"?"po-span":""}>{f.label}{f.required?" *":""}
    {f.key==="userId"&&form.kind==="member"?<select required value={String(form.data[f.key]||"")} onChange={e=>setData(f.key,e.target.value)}><option value="">Choose staff member</option>{staff.map(r=><option key={r.id} value={r.id}>{r.fullName}</option>)}</select>:
    f.key==="supportTeamId"?<select value={String(form.data[f.key]||"")} onChange={e=>setData(f.key,e.target.value)}><option value="">No customer service team</option>{teams.filter(t=>t.data.workspace==="customer").map(t=><option key={t.id} value={t.id}>{titleOf(t)}</option>)}</select>:
    f.key==="parentGoalId"?<select value={String(form.data[f.key]||"")} onChange={e=>setData(f.key,e.target.value)}><option value="">No parent</option>{goals.filter(r=>r.id!==form.id).map(r=><option key={r.id} value={r.id}>{titleOf(r)} · {r.data.start} – {r.data.end}</option>)}</select>:
    f.type==="select"?<select required={f.required} value={String(form.data[f.key]??"")} onChange={e=>f.key==="period"&&form.kind==="goal"?setPeriod(e.target.value):setData(f.key,e.target.value)}><option value="">Select</option>{f.options?.filter(x=>scope&&((form.kind==="goal"&&f.key==="metric")?roleCanMetric(scope.role,x):(form.kind==="task"&&f.key==="type")?roleCanTask(scope.role,x):true)).map(v=><option key={v} value={v}>{v}</option>)}</select>:
    f.type==="textarea"?<textarea maxLength={f.max} value={String(form.data[f.key]??"")} onChange={e=>setData(f.key,e.target.value)} rows={4}/>:
    <input type={f.type||"text"} required={f.required} step={f.type==="number"?"any":undefined} min={f.min} max={f.type==="number"?f.max:undefined} maxLength={f.type==="number"?undefined:f.max} value={String(form.data[f.key]??"")} onChange={e=>{if(form.kind==="goal"&&f.key==="start"&&form.data.period!=="custom")setPeriod(String(form.data.period),e.target.value);else setData(f.key,f.type==="number"?e.target.value===""?null:Number(e.target.value):e.target.value);}}/>}</label>)}
  </div>
  {form.kind==="school"&&<div className="po-location"><div className="po-actions"><b>Location</b><button type="button" onClick={gps}>Use current location</button>{typeof form.data.accuracy==="number"&&<small>GPS accuracy ±{form.data.accuracy} m</small>}</div>{geoError&&<small role="alert">{geoError}</small>}<LocationPicker value={typeof form.data.latitude==="number"&&typeof form.data.longitude==="number"?{latitude:form.data.latitude,longitude:form.data.longitude}:null} onChange={chooseCoordinates} onAddressResolved={r=>setData("address",r.displayName.slice(0,200))} searchable showCoordinateFields countryCodes={["gh"]} height={320}/></div>}
  {form.kind==="goal"&&<small>Actuals are calculated from recorded activities within the selected scope and period. Parent goals calculate from the same underlying activity, not sums of child totals.</small>}
  </div><footer>{form.version&&<button type="button" className="po-danger" disabled={saving} onClick={()=>void save(true)}>Archive</button>}<span className="po-spacer"/><button type="button" disabled={saving} onClick={()=>setForm(null)}>Cancel</button><button className="po-primary" disabled={saving} type="submit">{saving?"Saving…":"Save"}</button></footer></form></div></BranchViewportPortal>}
 </section>;
}
export default function PlatformOperationsWorkspace({routeKey="operationsWorkspace",initialSection,initialView,onBack}:{routeKey?:string;initialSection?:Section;initialView?:View;onBack?:()=>void}){
 const {user,accountId,authenticated}=useAccount();
 if(!user?.id||!accountId||!authenticated)return <div className="po-state">Sign in to an authorised platform workspace.</div>;
 return <OperationsInner key={accountId+"/"+user.id+"/"+routeKey} routeKey={routeKey} initialSection={initialSection} initialView={initialView} onBack={onBack} accountId={accountId} userId={user.id} sessionDeveloper={user.role==="developer"}/>;
}
