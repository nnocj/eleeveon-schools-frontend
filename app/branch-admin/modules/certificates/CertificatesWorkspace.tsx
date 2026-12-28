"use client";

import {loadPrintedTemplateFonts} from "../../../lib/template-art/fonts";
import CertificateBasisFilter,{type AppliedCertificateBasis} from "./CertificateBasisFilter";
import {emptyBasis,type Basis} from "./certificateAssessmentBasis";
import {certificateHistoryKey,readCertificateHistoryPage,storeCertificateHistoryPage,clearCertificateHistoryPages} from "../../../lib/certificates/certificate-history-cache";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../../lib/auth/sessionGeneration";
import {useProgressiveScope,ScopeDownloadGate} from "../../../components/role-portals/shell/ProgressiveWorkspace";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {db} from "../../../lib/db/db";
import {useBranchWorkspaceScope} from "../../../hooks/useBranchWorkspaceScope";
import {useActiveBranch} from "../../../context/active-branch-context";
import {useDataRevision} from "../../../hooks/useDataRevision";
import {useEntityMediaUrls} from "../../../hooks/useEntityMediaUrls";
import {CertificateRecipientsDirectory,IssuedCertificatesDirectory,certificatePersonKey as personKey,type CertificatePerson as Person,type CertificateDirectoryView} from "./CertificateDirectory";
import {useIdentityCardPresentation} from "../identity/identityCardPresentation";
import {WorkspacePickerCard,WorkspacePickerEmpty,WorkspacePickerGrid,WorkspacePickerTrail} from "../../../components/role-portals/assessments/WorkspacePickerCards";
import {useRegisterBranchWorkspaceToolbar} from "../../../components/role-portals/shell/BranchWorkspaceToolbar";
import BranchViewportPortal from "../../../components/role-portals/shell/BranchViewportPortal";
import {branchWorkspaceCss} from "../finance/branchWorkspaceCss";
import {CertificatePreview,recordVisual,type CertificateVisual} from "../../../components/templates/CertificateIssuance";
import {certificateApi,certificateDraftKey,type CertificatePrint,type CertificateRecord,type CertificateRecipient,type CertificateScope,type CertificateTemplateMeta} from "../../../lib/certificates/certificate-api";
import {validateCertificateDesign,type CertificateDesign} from "../../../lib/certificates/certificate-design";
import {awardExample,certificatePreset,certificatePresetNames,type CertificatePresetName} from "../../../lib/certificates/certificate-presets";

type Scope=CertificateScope&{accountId:string};
type Group={id:string;name:string;kind:"class"|"teacher"|"guest";count:number};
const message=(error:unknown)=>error instanceof Error?error.message:"Could not complete this action.";
const catalogueMessage=(error:unknown)=>{
 const status=Number((error as {status?:number}|null)?.status);
 const detail=message(error);
 if(detail.includes("Certificate storage needs setup"))return detail;
 if(status>=500)return "Could not load certificates from the server.";
 return detail;
};
function formatDateInput(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
const subTabs=[["issued","Issued"],["issue","Issue Certificates"]] as const;
const string=(v:unknown)=>String(v??"").trim();
const hasLogo=(d:CertificateDesign)=>d.elements.some(e=>e.field==="School logo"&&!e.image);

export default function CertificatesWorkspace({navigate}:{navigate:(key:string)=>void}){
 const scope=useBranchWorkspaceScope();
 if(!scope.accountId||!scope.schoolId||!scope.branchId||!scope.authenticated||scope.role!=="branch_admin")return null;
 return <CertificateWorkspace key={[scope.accountId,scope.schoolId,scope.branchId].join(":")} scope={{accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId}} navigate={navigate}/>;
}
function CertificateWorkspace({scope,navigate}:{scope:Scope;navigate:(key:string)=>void}){
 const {schoolId,branchId,accountId}=scope;
 const {activeSchool,activeBranch}=useActiveBranch();
 const {branding}=useIdentityCardPresentation({accountId,schoolId,branchId,school:activeSchool,branch:activeBranch});
 const revision=useDataRevision();
 const [view,setView]=useState<"issued"|"issue">("issued"),[group,setGroup]=useState<Group|null>(null),[step,setStep]=useState<"people"|"details">("people"),[settingsOpen,setSettingsOpen]=useState(false);
 // Match the Students/Teachers breakpoint. Follow device size until the user
 // explicitly selects a view; retain that selection throughout this workspace.
 const [basisDraft,setBasisDraft]=useState<Basis>(emptyBasis),[appliedBasis,setAppliedBasis]=useState<AppliedCertificateBasis|null>(null);
 const progressive=useProgressiveScope(view==="issued"||group?.kind==="guest"?"none":group?.kind==="teacher"?"certificate-teachers":group?.kind==="class"&&(basisDraft.assessment!=="manual"||appliedBasis)?"certificate-assessment":"certificate-roster",group?.kind==="class"?group.id:undefined);
 const [preferredView,setPreferredView]=useState<CertificateDirectoryView|null>(null);
 const [defaultView,setDefaultView]=useState<CertificateDirectoryView>("cards");
 useEffect(()=>{
  const media=window.matchMedia("(min-width: 900px)");
  const update=()=>setDefaultView(media.matches?"table":"cards");
  update();media.addEventListener("change",update);
  return()=>media.removeEventListener("change",update);
 },[]);
 const viewMode=preferredView??defaultView;
 const [people,setPeople]=useState<Person[]>([]),[classes,setClasses]=useState<{id:string;name:string}[]>([]);
 const [picked,setPicked]=useState<string[]>([]),[guestNames,setGuestNames]=useState(""),[peopleSearch,setPeopleSearch]=useState("");
 const [records,setRecords]=useState<CertificateRecord[]>([]),[historySelection,setHistorySelection]=useState<string[]>([]),[search,setSearch]=useState(""),[status,setStatus]=useState("all"),[page,setPage]=useState(0),[hasMore,setHasMore]=useState(false),[refresh,setRefresh]=useState(0);
 const [historyCached,setHistoryCached]=useState(false);
 const historyScope=JSON.stringify([accountId,schoolId,branchId,"branch_admin"]);
 const [filterSearch,setFilterSearch]=useState(""),[filterStatus,setFilterStatus]=useState("all");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[historyError,setHistoryError]=useState("");
 const [panel,setPanel]=useState<"filter"|"more"|"preview"|"revoke"|"legacy"|null>(null),[preview,setPreview]=useState<CertificatePrint|null>(null),[revoking,setRevoking]=useState<CertificateRecord|null>(null),[reason,setReason]=useState("");
 const [templates,setTemplates]=useState<CertificateTemplateMeta[]>([]),[localDesigns,setLocalDesigns]=useState<CertificateDesign[]>([]),[legacy,setLegacy]=useState<CertificateVisual[]>([]),[templateError,setTemplateError]=useState("");
 const [template,setTemplate]=useState("preset:Achievement"),[design,setDesign]=useState<CertificateDesign>(()=>certificatePreset("Achievement")),[designLoading,setDesignLoading]=useState(false);
 const [award,setAward]=useState(awardExample("Achievement")),[awardDate,setAwardDate]=useState(formatDateInput),[publicName,setPublicName]=useState(false),[logo,setLogo]=useState("");
 const [issueError,setIssueError]=useState("");
 const printRef=useRef<HTMLDivElement>(null),lock=useRef(false),pending=useRef<{hash:string;requestId:string}|null>(null);
 const draftKey=certificateDraftKey(accountId,schoolId,branchId);
 const schoolName=string(branding.schoolName||activeSchool?.name)||"School",branchName=string(branding.branchName||activeBranch?.name);
 const colour=string((activeBranch as {primaryColor?:string}|null)?.primaryColor)||"#245B9B";
 // Local catalogue is read only; no new background sync or membership refresh.
 useEffect(()=>{
  let current=true;const scoped=(r:{accountId?:string;schoolId?:string;branchId?:string;isDeleted?:boolean})=>!r.isDeleted&&r.accountId===accountId&&r.schoolId===schoolId&&r.branchId===branchId;
  void Promise.all([db.students.where("accountId").equals(accountId).toArray(),db.teachers.where("accountId").equals(accountId).toArray(),db.classes.where("accountId").equals(accountId).toArray(),db.studentEnrollments.where("accountId").equals(accountId).toArray()]).then(([students,teachers,classRows,enrollments])=>{
   if(!current)return;const cs=classRows.filter(scoped).map(r=>({id:string(r.id),name:string(r.name)}));const cm=new Map(cs.map(c=>[c.id,c.name]));
   const enrollment=new Map<string,string>();for(const e of enrollments.filter(scoped).filter(e=>e.status==="active").sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0)))if(!enrollment.has(string(e.studentId)))enrollment.set(string(e.studentId),string(e.classId));
   setClasses(cs.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})));
   setPeople([...students.filter(scoped).filter(r=>string(r.fullName)).map(r=>{const classId=enrollment.get(string(r.id))||string(r.currentClassId);return {id:string(r.id),type:"student" as const,name:string(r.fullName),classId,className:cm.get(classId)||"Unassigned",number:string(r.admissionNumber),status:string(r.status)||"active",photo:r.photo,photoMediaId:r.photoMediaId,updatedAt:r.updatedAt};}),...teachers.filter(scoped).filter(r=>string(r.fullName)).map(r=>({id:string(r.id),type:"teacher" as const,name:string(r.fullName),classId:"",className:"",number:"",status:string(r.active===false?"inactive":"active"),photo:r.photo,photoMediaId:r.photoMediaId,updatedAt:r.updatedAt}))].sort((a,b)=>a.name.localeCompare(b.name)));
  }).catch(e=>{if(current)setNotice(message(e));});return()=>{current=false;};
 },[accountId,schoolId,branchId,revision]);
 // Explicit workspace visit and filter/pagination only. No polling.
 useEffect(()=>{
  if(view!=="issued")return;let current=true;const generation=getSessionGeneration();
  const valid=()=>current&&isSessionGenerationCurrent(generation);
  const key=certificateHistoryKey(historyScope,search,status,page);
  setLoading(true);setHistoryError("");setHistorySelection([]);setHistoryCached(false);
  const load=async()=>{
    const saved=await readCertificateHistoryPage(key);
    if(!valid())return;
    if(saved){setRecords(saved.records);setHasMore(saved.hasMore);setHistoryCached(true);setLoading(false);}
    if(!navigator.onLine){if(!saved){setRecords([]);setHasMore(false);setHistoryError("This page has not been downloaded yet.");setLoading(false);}return;}
    try{
      const data=await certificateApi.list(scope,search,status,page);
      if(!valid())return;
      await storeCertificateHistoryPage(historyScope,key,data);
      if(valid()){setRecords(data.records);setHasMore(data.hasMore);setHistoryCached(false);}
    }catch(e){
      if(!valid())return;
      const code=Number((e as {status?:number})?.status);
      if(code===401||code===403){void clearCertificateHistoryPages(historyScope);setRecords([]);setHasMore(false);setHistoryCached(false);setHistoryError(catalogueMessage(e));}
      else if(!saved){setRecords([]);setHasMore(false);setHistoryError(catalogueMessage(e));}
    }finally{if(valid())setLoading(false);}
  };
  void load();
  const online=()=>setRefresh(n=>n+1);
  window.addEventListener("online",online);
  return()=>{current=false;window.removeEventListener("online",online);};
 },[accountId,schoolId,branchId,view,search,status,page,refresh]);
 useEffect(()=>{
  if(view!=="issue")return;let current=true;
  try{const list=JSON.parse(localStorage.getItem(draftKey)||"[]");setLocalDesigns(Array.isArray(list)?list.filter((d:CertificateDesign)=>d&&d.kind==="Certificate"):[]);}catch{setLocalDesigns([]);}
  setTemplateError("");void certificateApi.templates(scope).then(list=>{if(current)setTemplates(list);}).catch(e=>{if(current)setTemplateError(catalogueMessage(e));});
  return()=>{current=false;};
 },[accountId,schoolId,branchId,view,refresh,draftKey]);
 useEffect(()=>{try{const data=JSON.parse(localStorage.getItem(draftKey+":certificates")||"[]");setLegacy(Array.isArray(data)?data.filter(r=>r&&typeof r.id==="string"&&r.design&&Array.isArray(r.design.elements)):[]);}catch{setLegacy([]);}},[draftKey]);
 // Keep an embedded, bounded snapshot of the branch logo so reprints never depend on a remote logo URL.
 useEffect(()=>{
  if(view!=="issue")return;const url=branding.branchLogoUrl||branding.schoolLogoUrl;
  if(!url){setLogo("");return;}let alive=true;
  void (async()=>{try{const response=await fetch(url);if(!response.ok)throw Error("Logo unavailable.");const blob=await response.blob();if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>8_000_000)throw Error("Invalid logo.");const bitmap=await createImageBitmap(blob);const ratio=Math.min(1,400/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();if(alive)setLogo(canvas.toDataURL("image/png"));}catch{if(alive)setLogo("");}})();
  return()=>{alive=false;};
 },[view,branding.branchLogoUrl,branding.schoolLogoUrl]);

 const groups:Group[]=useMemo(()=>{const result:Group[]=[{id:"all",name:"All students",kind:"class",count:people.filter(p=>p.type==="student").length},...classes.map(c=>({...c,kind:"class" as const,count:people.filter(p=>p.type==="student"&&p.classId===c.id).length}))];const other=people.filter(p=>p.type==="student"&&!classes.some(c=>c.id===p.classId)).length;if(other||!progressive.ready)result.push({id:"unassigned",name:"Unassigned students",kind:"class",count:other});result.push({id:"teachers",name:"Teachers",kind:"teacher",count:people.filter(p=>p.type==="teacher").length},{id:"guests",name:"Other recipients",kind:"guest",count:0});return result;},[classes,people,progressive.ready]);
 const groupPeople=useMemo(()=>group?people.filter(p=>group.kind==="teacher"?p.type==="teacher":group.kind==="class"&&p.type==="student"&&(group.id==="all"?true:group.id==="unassigned"?!classes.some(c=>c.id===p.classId):p.classId===group.id)):[],[people,group,classes]);
 const visiblePeople=useMemo(()=>groupPeople.filter(p=>(!appliedBasis||appliedBasis.eligible.has(p.id))&&[p.name,p.number,p.status].join(" ").toLowerCase().includes(peopleSearch.trim().toLowerCase())),[groupPeople,peopleSearch,appliedBasis]);
 // Reuse the directory's offline-first photo resolver. Only resolve locally scoped
 // recipients currently displayed; guests and missing profiles use initials.
 const displayedPeople=useMemo(()=>{
  if(view==="issue")return step==="people"?visiblePeople:[];
  const keys=new Set(records.filter(r=>r.recipientId&&r.recipientType!=="guest").map(r=>r.recipientType+":"+r.recipientId));
  return people.filter(p=>keys.has(personKey(p)));
 },[view,step,visiblePeople,records,people]);
 const displayedStudents=useMemo(()=>displayedPeople.filter(p=>p.type==="student"),[displayedPeople]);
 const displayedTeachers=useMemo(()=>displayedPeople.filter(p=>p.type==="teacher"),[displayedPeople]);
 const studentPhotos=useEntityMediaUrls({accountId,ownerTable:"students",rows:displayedStudents,fields:[{fieldKey:"photo",mediaIdKey:"photoMediaId"}]});
 const teacherPhotos=useEntityMediaUrls({accountId,ownerTable:"teachers",rows:displayedTeachers,fields:[{fieldKey:"photo",mediaIdKey:"photoMediaId"}]});
 const photoForPerson=(p:Person)=>(p.type==="student"?studentPhotos:teacherPhotos)[p.id]?.photo;
 const displayedPersonKeys=useMemo(()=>new Set(displayedPeople.map(personKey)),[displayedPeople]);
 const photoForRecord=(r:CertificateRecord)=>r.recipientId&&displayedPersonKeys.has(r.recipientType+":"+r.recipientId)?(r.recipientType==="student"?studentPhotos:teacherPhotos)[r.recipientId]?.photo:undefined;
 const selectedPeople=groupPeople.filter(p=>picked.includes(personKey(p))&&(!appliedBasis||appliedBasis.eligible.has(p.id)));
 const guests=Array.from(new Set(guestNames.split("\n").map(n=>n.trim()).filter(Boolean)));
 const recipients:CertificateRecipient[]=group?.kind==="guest"?guests.map(name=>({type:"guest",name})):selectedPeople.map(p=>({type:p.type,id:p.id}));
 const previewRecipients=group?.kind==="guest"?guests.map(name=>({name})):selectedPeople.map(p=>({name:p.name,admission:p.number,className:p.className}));
 const actualDesign:CertificateDesign=useMemo(()=>({...design,elements:design.elements.map(e=>e.field==="School logo"&&!e.image&&logo?{...e,image:logo}:e)}),[design,logo]);
 let designError="";try{validateCertificateDesign(actualDesign,true);}catch(e){designError=message(e);}
 // Like class report batches, render one non-official preview per selected recipient.
 // All previews share the current design and award settings but retain each identity.
 const samples:CertificateVisual[]=previewRecipients.map((recipient,index)=>({
  ...recipient,id:"preview-"+(index+1),school:schoolName,branch:branchName,award,date:awardDate,
  design:actualDesign,revoked:false,number:"EC-PREVIEW"
 }));
 const issuedSelected=records.filter(r=>historySelection.includes(r.id)&&r.status==="active");

 function openFilter(){if(view==="issue"&&step==="details"){setStep("people");}setBasisDraft(appliedBasis?.basis??emptyBasis);setFilterSearch(view==="issued"?search:peopleSearch);setFilterStatus(status);setPanel("filter");}
 function applyFilter(){if(view==="issued"){setSearch(filterSearch);setStatus(filterStatus);setPage(0);}else setPeopleSearch(filterSearch);setPanel(null);}
 function startIssue(){setBasisDraft(emptyBasis);setAppliedBasis(null);setView("issue");setGroup(null);setStep("people");setSettingsOpen(false);setPicked([]);setGuestNames("");setPeopleSearch("");setIssueError("");setNotice("");setDesign(certificatePreset("Achievement",colour));setTemplate("preset:Achievement");setAward(awardExample("Achievement"));setAwardDate(formatDateInput());setPublicName(false);}
 function openGroup(g:Group){setBasisDraft(emptyBasis);setAppliedBasis(null);setGroup(g);setPicked([]);setPeopleSearch("");setGuestNames("");setStep("people");setSettingsOpen(false);setIssueError("");}
 function switchView(v:typeof view){if(v===view)return;if(v==="issue")startIssue();else{setView("issued");setGroup(null);setIssueError("");}}
 function togglePick(id:string,checked:boolean){setPicked(old=>checked?[...new Set([...old,id])].slice(0,100):old.filter(v=>v!==id));}
 const designGeneration=useRef(0);
 async function selectDesign(value:string){
  const serial=++designGeneration.current;setTemplate(value);setDesignLoading(true);setIssueError("");
  try{
   let next:CertificateDesign;
   if(value.startsWith("preset:")){const kind=value.slice(7) as CertificatePresetName;next=certificatePreset(kind,colour);setAward(awardExample(kind));}
   else if(value.startsWith("local:")){const found=localDesigns.find(d=>d.id===value.slice(6));if(!found)throw Error("Template not found.");next=found;}
   else{next=(await certificateApi.template(scope,value.slice(6))).design;}
   if(serial===designGeneration.current)setDesign(next);
  }catch(e){if(serial===designGeneration.current){setIssueError(message(e));setTemplate("");}}finally{if(serial===designGeneration.current)setDesignLoading(false);}
 }
 async function issue(){
  if(lock.current||busy||!template||designLoading||designError||!recipients.length||recipients.length>100||!award.trim()||!awardDate)return;
  if(hasLogo(actualDesign)&&!logo&&!window.confirm("The school logo is not currently available. Issue without a logo?"))return;
  if(!window.confirm(`Issue ${recipients.length} certificate(s)? Issued records are registered permanently; corrections require revocation and reissue.`))return;
  lock.current=true;setBusy(true);setIssueError("");
  try{
   const normalized=validateCertificateDesign(actualDesign,true);
   const body={design:normalized,recipients,award:award.trim(),awardDate,showNamePublicly:publicName};
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(body))))).map(n=>n.toString(16).padStart(2,"0")).join("");
   const requestKey=draftKey+":certificate-issue-request";
   let stored:typeof pending.current=null;
   try{stored=JSON.parse(localStorage.getItem(requestKey)||"null");}catch{}
   const requestId=pending.current?.hash===hash?pending.current.requestId:stored?.hash===hash?stored.requestId:crypto.randomUUID();
   pending.current={hash,requestId};try{localStorage.setItem(requestKey,JSON.stringify(pending.current));}catch{}
   const result=await certificateApi.issue(scope,{...body,requestId});
   await clearCertificateHistoryPages(historyScope);
   pending.current=null;try{localStorage.removeItem(requestKey);}catch{}
   setNotice(`${result.records.length} certificate(s) issued.`);setView("issued");setPage(0);setSearch("");setStatus("all");setRefresh(x=>x+1);
  }catch(e){setIssueError(message(e)+" You can retry the same request safely.");setSettingsOpen(true);}finally{lock.current=false;setBusy(false);}
 }
 async function openPrint(ids:string[]){
  if(historyCached){setNotice("Reconnect and refresh before printing official certificates.");return;}
  if(lock.current||busy)return;if(!ids.length){setNotice("Select an issued certificate to preview or print.");return;}
  if(ids.length>25){setNotice("Select no more than 25 certificates per print batch.");return;}
  lock.current=true;setBusy(true);setNotice("");
  try{const result=await certificateApi.print(scope,ids);setPreview(result);setPanel("preview");}catch(e){setNotice(message(e));}finally{lock.current=false;setBusy(false);}
 }
 async function printNow(){
  if(!preview||!printRef.current)return;
  const designs=preview.designs;const dims=new Set(designs.map(d=>d.design.width+"x"+d.design.height));
  if(dims.size!==1){setNotice("Print certificates of the same paper size together.");return;}
  const d=designs[0].design;const w=window.open("","_blank");if(!w){setNotice("Allow pop-ups to print certificates.");return;}
  w.opener=null;try{
   const doc=w.document;doc.title="Eleeveon Certificates";
   const css=doc.createElement("style");css.textContent=`@page{size:${d.width}mm ${d.height}mm;margin:0}html,body{margin:0;padding:0;background:white}.certificate{break-after:page;page-break-after:always;print-color-adjust:exact;-webkit-print-color-adjust:exact}.certificate:last-child{break-after:auto;page-break-after:auto}`;doc.head.append(css);
   // Use the actual certificate DOM, including the rendered QR SVG. No string interpolation of school data.
   for(const el of printRef.current.querySelectorAll<HTMLElement>(".certificate")){
    const clone=doc.importNode(el,true);clone.style.width=d.width+"mm";clone.style.height=d.height+"mm";clone.style.aspectRatio="auto";doc.body.append(clone);
   }
   await Promise.all(Array.from(doc.images).map(img=>img.decode()));await loadPrintedTemplateFonts(doc);await doc.fonts.ready;
   const clipped=Array.from(doc.querySelectorAll<HTMLElement>('[data-certificate-text="true"]')).some(e=>e.scrollHeight>e.clientHeight+3||e.scrollWidth>e.clientWidth+3);
   if(clipped)throw Error("Text extends outside a certificate design box. Use a shorter statement or adjust the template before reissuing.");
   w.focus();w.print();
  }catch(e){w.close();setNotice(message(e));}
 }
 async function revoke(){
  if(!revoking||!reason.trim()||busy)return;lock.current=true;setBusy(true);
  try{await certificateApi.revoke(scope,revoking.id,reason.trim());await clearCertificateHistoryPages(historyScope);setPanel(null);setRevoking(null);setReason("");setNotice("Certificate revoked. Its QR verification now reports revoked.");setRefresh(x=>x+1);}catch(e){setNotice(message(e));}finally{lock.current=false;setBusy(false);}
 }
 function copyLink(r:CertificateRecord){void navigator.clipboard.writeText(r.verificationUrl).then(()=>setNotice("Verification link copied.")).catch(()=>setNotice("Could not copy the link. Open Verify to share it."));}
 useRegisterBranchWorkspaceToolbar("certificatesWorkspace",{
  add:()=>{if(!busy)startIssue();},search:q=>{if(view==="issued"){setSearch(q);setPage(0);}else setPeopleSearch(q);},
  filter:openFilter,print:()=>{if(view==="issued"&&historyCached){setNotice("Reconnect and refresh before printing official certificates.");return;}if(view==="issued")void openPrint(issuedSelected.map(r=>r.id));else setNotice("Issue the certificate before printing an official copy.");},more:()=>setPanel("more")
 });
 const selectRecord=(id:string,checked:boolean)=>setHistorySelection(s=>checked?[...new Set([...s,id])].slice(0,25):s.filter(x=>x!==id));
 return <section className="cert-workspace ba-reports-workspace">
  <style>{branchWorkspaceCss+css}</style>
  <nav className="ba-report-subtabs report-no-print" aria-label="Certificate views"><div className="ba-report-subtab-list">{subTabs.map(([id,label])=><button key={id} type="button" aria-pressed={view===id} className={view===id?"is-active":""} disabled={busy} onClick={()=>switchView(id)}>{label}</button>)}</div></nav>
  {notice&&!panel&&<div className="cert-notice" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={()=>setNotice("")}>×</button></div>}
  {view==="issued"?<>
   {historyCached&&<div className="cert-notice" role="status">Saved certificate directory · status may have changed. <button type="button" onClick={()=>setRefresh(n=>n+1)}>Refresh</button></div>}
   {loading?<WorkspacePickerEmpty>Loading certificates…</WorkspacePickerEmpty>:historyError?<WorkspacePickerEmpty><div>{historyError}<div><button type="button" onClick={()=>setRefresh(x=>x+1)}>Retry</button></div></div></WorkspacePickerEmpty>:<>
   {(search||status!=="all"||historySelection.length>0)&&<WorkspacePickerTrail context={[search,status!=="all"?status:"",historySelection.length?historySelection.length+" selected":""].filter(Boolean).join(" · ")} onContext={openFilter}/>}
   {!records.length?<WorkspacePickerEmpty>{search||status!=="all"?"No matching certificates.":"No certificates issued yet. Use + to issue."}</WorkspacePickerEmpty>:<>
    <IssuedCertificatesDirectory viewMode={viewMode} records={records} selected={historySelection} photoFor={photoForRecord} busy={busy||historyCached}
     onToggle={selectRecord} onSelectVisible={checked=>setHistorySelection(checked?records.filter(r=>r.status==="active").slice(0,25).map(r=>r.id):[])}
     onPreview={r=>void openPrint([r.id])} onCopy={copyLink} onRevoke={r=>{if(historyCached){setNotice("Reconnect and refresh before revoking a certificate.");return;}setRevoking(r);setReason("");setPanel("revoke");}}/>
    {(page>0||hasMore)&&<div className="cert-pagination"><button type="button" disabled={!page} onClick={()=>setPage(n=>n-1)}>← Previous</button><span>Page {page+1}</span><button type="button" disabled={!hasMore} onClick={()=>setPage(n=>n+1)}>Next →</button></div>}
   </>}</>}
  </>:!group?<WorkspacePickerGrid label="Certificate recipients">{groups.map(g=><WorkspacePickerCard key={g.id} kind={g.kind==="class"?"class":"setup"} icon={g.kind==="teacher"?"👩‍🏫":g.kind==="guest"?"👤":undefined} title={g.name} detail={g.kind==="guest"?"Enter recipient names":progressive.ready?`${g.count} ${g.kind==="teacher"?"teacher(s)":"student(s)"}`:undefined} onOpen={()=>openGroup(g)}/>)}</WorkspacePickerGrid>:!progressive.ready?<ScopeDownloadGate onBack={()=>{setGroup(null);setPicked([]);setGuestNames("");setAppliedBasis(null);setBasisDraft(emptyBasis);}} context={group.name}/>:<>
   <WorkspacePickerTrail back={step==="details"?{label:"Recipients",onClick:()=>setStep("people")}:{label:"Classes",onClick:()=>{setGroup(null);setPicked([]);setGuestNames("");setAppliedBasis(null);setBasisDraft(emptyBasis);}}} context={`${group.name} · ${recipients.length} selected`}>
    <div className="cert-trail-actions">
     {step==="people"?<>{group.kind!=="guest"&&<><button type="button" disabled={!visiblePeople.length} onClick={()=>setPicked(previous=>[...new Set([...previous,...visiblePeople.map(personKey)])].slice(0,100))}>Select visible</button><button type="button" disabled={!picked.length} onClick={()=>setPicked([])}>Clear selection</button>{peopleSearch&&<button type="button" onClick={()=>setPeopleSearch("")}>Clear search</button>}{appliedBasis&&<button type="button" title={appliedBasis.label} onClick={openFilter}>{appliedBasis.label} · {visiblePeople.length}</button>}{appliedBasis&&<button type="button" onClick={()=>{setAppliedBasis(null);setBasisDraft(emptyBasis);setPicked([]);}}>Clear basis</button>}</>}<button type="button" className="cert-primary" disabled={!recipients.length||recipients.length>100} onClick={()=>{setSettingsOpen(false);setStep("details");}}>Continue ({recipients.length})</button></>:
      <><button type="button" className="cert-config-toggle" aria-expanded={settingsOpen} aria-controls="certificate-settings" onClick={()=>setSettingsOpen(v=>!v)}>{settingsOpen?"Hide settings":"Settings"} {settingsOpen?"⌃":"⌄"}</button><button type="button" className="cert-primary" disabled={busy||designLoading||!template||!!designError||!award.trim()||!awardDate||!recipients.length} onClick={()=>void issue()}>{busy?"Issuing…":`Issue (${recipients.length})`}</button></>}
    </div>
   </WorkspacePickerTrail>
   {step==="people"?<>
    {group.kind==="guest"?<div className="cert-form"><label>Recipient names (one per line)<textarea rows={6} value={guestNames} onChange={e=>setGuestNames(e.target.value)} placeholder="Enter names"/></label></div>:<>

     {!visiblePeople.length?<WorkspacePickerEmpty>No recipients found.</WorkspacePickerEmpty>:<>
      <CertificateRecipientsDirectory viewMode={viewMode} people={visiblePeople} teacherGroup={group.kind==="teacher"} selected={picked} photoFor={photoForPerson} onToggle={togglePick} resultLabel={appliedBasis?.label.split(" · ").pop()} resultValues={appliedBasis?.values}/>
     </>}
    </>}
   </>:<>
    {issueError&&<div className="cert-notice" role="alert">{issueError}</div>}
    {designError&&<div className="cert-notice" role="alert">{designError}</div>}
    <div className="cert-compose" data-settings-open={settingsOpen}>
    <section className="cert-form cert-compose-settings" id="certificate-settings"><label>Certificate template<select value={template} disabled={designLoading||busy} onChange={e=>void selectDesign(e.target.value)}><option value="" disabled>Select a design</option><optgroup label="Eleeveon templates">{certificatePresetNames.map(kind=><option key={kind} value={"preset:"+kind}>{kind}</option>)}</optgroup>{templates.length>0&&<optgroup label="Branch templates">{templates.map(t=><option key={t.id} value={"cloud:"+t.id}>{t.name}</option>)}</optgroup>}{localDesigns.length>0&&<optgroup label="Local drafts">{localDesigns.map(d=><option key={d.id} value={"local:"+d.id}>{d.name}</option>)}</optgroup>}</select></label>
     {templateError&&<small role="status">{templateError} Built-in and local designs remain available.</small>}
     <label>Award / statement<textarea rows={4} maxLength={600} value={award} disabled={busy} onChange={e=>setAward(e.target.value)}/></label>
     <label>Award date<input type="date" value={awardDate} disabled={busy} onChange={e=>setAwardDate(e.target.value)}/></label>
     <label className="cert-check"><input type="checkbox" checked={publicName} disabled={busy} onChange={e=>setPublicName(e.target.checked)}/> Show full recipient name on public verification</label>
     <small>Without this option, QR verification shows initials only. The award statement and school identity are public to anyone with the QR link; avoid sensitive personal information.</small>
     <button type="button" onClick={()=>navigate("setupWorkspace")} disabled={busy}>Design templates in Setup</button>
    </section><div className="cert-paper-preview">{designLoading?<WorkspacePickerEmpty>Loading design…</WorkspacePickerEmpty>:samples.length?samples.map(record=><CertificatePreview key={record.id} record={record} sample/>):<WorkspacePickerEmpty>No recipients selected.</WorkspacePickerEmpty>}</div></div></>}
  </>}
  {panel&&<BranchViewportPortal themeSourceClass=".cert-workspace" onEscape={()=>{if(!busy){setBasisDraft(appliedBasis?.basis??emptyBasis);setPanel(null);}}}><div className="ba-sheet-backdrop"><section className={"ba-sheet cert-dialog"+(panel==="preview"?"":" small")} role="dialog" aria-modal="true" aria-label={panel==="preview"?"Certificate print preview":"Certificate options"}>
   <div className="ba-sheet-head cert-dialog-head"><strong>{panel==="preview"?"Print preview":panel==="filter"?"Filter":panel==="revoke"?"Revoke certificate":panel==="legacy"?"Previous local certificates":"More"}</strong><button type="button" aria-label="Close" disabled={busy} onClick={()=>{setBasisDraft(appliedBasis?.basis??emptyBasis);setPanel(null);}}>×</button></div>
   {notice&&<div className="cert-notice" role="status">{notice}</div>}
   {panel==="filter"?<div className="cert-form">{view==="issued"?<><label>Search<input type="search" value={filterSearch} onChange={e=>setFilterSearch(e.target.value)}/></label><label>Status<select value={filterStatus} onChange={e=>setFilterStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Issued</option><option value="revoked">Revoked</option></select></label></>:<label>Search recipients<input type="search" value={filterSearch} onChange={e=>setFilterSearch(e.target.value)}/></label>}{view==="issue"&&group?.kind==="class"&&group.id!=="unassigned"?<CertificateBasisFilter scope={scope} classIds={group.id==="all"?classes.map(c=>c.id):[group.id]} ready={progressive.ready} revision={revision} draft={basisDraft} onDraft={setBasisDraft} refreshData={progressive.retry} onCancel={()=>setPanel(null)} onApply={value=>{setAppliedBasis(value);setBasisDraft(value?.basis??emptyBasis);setPicked(old=>value?old.filter(key=>value.eligible.has(key.replace(/^student:/,""))):old);applyFilter();}}/>:<button type="button" className="cert-primary" onClick={applyFilter}>Done</button>}</div>:panel==="more"?<div className="ba-menu-list cert-more-menu">
    <button type="button" className={viewMode==="cards"?"active":""} aria-pressed={viewMode==="cards"} onClick={()=>{setPreferredView("cards");setPanel(null);}}><span aria-hidden="true">☰</span><b>List view</b><small>Simple certificate records</small></button>
    <button type="button" className={viewMode==="table"?"active":""} aria-pressed={viewMode==="table"} onClick={()=>{setPreferredView("table");setPanel(null);}}><span aria-hidden="true">☷</span><b>Table view</b><small>Dense records for laptop work</small></button>
    {view==="issue"&&group?.kind==="class"&&group.id!=="unassigned"&&<button type="button" onClick={openFilter}><span aria-hidden="true">☷</span><b>Certificate basis</b></button>}<button type="button" onClick={()=>{setRefresh(x=>x+1);setPanel(null);}}><span aria-hidden="true">↻</span><b>Refresh</b></button>
    <button type="button" onClick={()=>{setPanel(null);navigate("setupWorkspace");}}><span aria-hidden="true">▣</span><b>Design templates in Setup</b></button>
    {legacy.length>0&&<button type="button" onClick={()=>setPanel("legacy")}><span aria-hidden="true">▤</span><b>Previous local certificates ({legacy.length})</b></button>}
   </div>:panel==="revoke"&&revoking?<div className="cert-form"><strong>{revoking.recipientName} · {revoking.certificateNumber}</strong><label>Reason<textarea maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" className="cert-danger" disabled={busy||!reason.trim()} onClick={()=>void revoke()}>{busy?"Revoking…":"Revoke certificate"}</button></div>:panel==="legacy"?<div className="cert-form"><small>These records were created by the former device-only prototype. They have no public verification and are not automatically uploaded. Reissue through Issue Certificates if needed.</small>{legacy.map((r,i)=><div key={r.id||i} className="cert-record"><strong>{r.name}</strong><small>{r.award} · {r.date} · {r.revoked?"Revoked":"Local only"}</small></div>)}</div>:panel==="preview"&&preview?<><div className="cert-preview-pages" ref={printRef}>{preview.records.map(r=>{const d=preview.designs.find(d=>d.id===r.batchId)?.design;return d?<CertificatePreview key={r.id} record={recordVisual(r,d)}/>:null;})}</div><div className="cert-bottom"><button type="button" className="cert-primary" onClick={()=>void printNow()}>Print / Save PDF</button></div></>:null}
  </section></div></BranchViewportPortal>}
 </section>;
}
const css=`
.cert-workspace,.cert-dialog{--cert-text:var(--ba-text,var(--text,#182235));--cert-muted:var(--ba-muted,var(--muted,#64748b));--cert-card:var(--ba-card,var(--card-bg,var(--surface,#fff)));--cert-line:var(--ba-border,var(--border,#ccd2d9));--cert-primary:var(--ba-primary,var(--primary-color,#8a38cb));color:var(--cert-text);font-family:inherit;min-width:0}
.cert-workspace .ba-report-subtabs{margin-bottom:10px}.cert-workspace .ba-report-subtabs button[aria-pressed=true]{background:color-mix(in srgb,var(--cert-primary) 10%,var(--cert-card));border:1px solid color-mix(in srgb,var(--cert-primary) 42%,var(--cert-line));color:var(--cert-primary);font-weight:750}
.cert-workspace button:not(.workspace-picker-card):not(.workspace-picker-pill):not(.cert-directory *):not(.cert-more-menu *),.cert-dialog button{font:inherit;font-size:12px;font-weight:650;border:1px solid var(--cert-line);background:var(--cert-card);color:var(--cert-text);border-radius:7px;padding:7px 10px;min-height:30px;cursor:pointer;text-decoration:none;box-sizing:border-box}
.cert-workspace button:disabled,.cert-dialog button:disabled{opacity:.5;cursor:not-allowed}.cert-workspace button.cert-primary,.cert-dialog button.cert-primary{background:var(--cert-primary);color:var(--ba-primary-text,#fff);border-color:var(--cert-primary);font-weight:750}.cert-dialog button.cert-danger{color:#b91c1c;border-color:#b91c1c}
.cert-record{border:1px solid var(--cert-line);border-radius:10px;padding:12px;background:color-mix(in srgb,var(--cert-card) 96%,var(--cert-text) 4%);min-width:0;font-size:12px}.cert-record small{display:block;overflow-wrap:anywhere;font-size:11px;color:var(--cert-muted);margin-top:3px}
.cert-workspace .workspace-picker-trail{max-width:none}.cert-trail-actions{margin-inline-start:auto;display:flex;gap:6px;align-items:center;justify-content:flex-end;flex-wrap:wrap;min-width:0}.cert-workspace button.cert-config-toggle{display:none}
.cert-selection,.cert-pagination,.cert-bottom{display:flex;gap:7px;align-items:center;justify-content:flex-end;flex-wrap:wrap;padding:8px 0}.cert-selection{justify-content:flex-start}.cert-pagination{font-size:12px;color:var(--cert-muted)}
.cert-form{min-width:0;display:grid;gap:10px;align-content:start;border:1px solid var(--cert-line);border-radius:10px;background:var(--cert-card);padding:12px;font-size:12px}.cert-form label{display:grid;gap:5px;font-weight:700}.cert-form label.cert-check{display:flex;align-items:flex-start;gap:7px;font-weight:500}.cert-form input:not([type=checkbox]),.cert-form select,.cert-form textarea{width:100%;box-sizing:border-box;min-height:34px;min-width:0;border:1px solid var(--cert-line);border-radius:7px;background:var(--input-bg,var(--cert-card));color:var(--cert-text);font:inherit;font-weight:500;padding:8px}.cert-form textarea{resize:vertical}.cert-form small{font-size:11px;font-weight:400;color:var(--cert-muted);line-height:1.4}.cert-compose{display:grid;grid-template-columns:minmax(240px,320px) minmax(0,1fr);gap:12px;align-items:start}.cert-paper-preview{display:grid;gap:12px;align-content:start;padding:8px;background:color-mix(in srgb,var(--cert-card) 92%,var(--cert-text) 8%);border-radius:9px;border:1px solid var(--cert-line);min-width:0}
.cert-notice{padding:8px 10px;border:1px solid var(--cert-line);border-radius:8px;background:var(--cert-card);font-size:12px;display:flex;align-items:center;justify-content:space-between;gap:7px;overflow-wrap:anywhere;margin-bottom:8px}.cert-dialog{padding:12px;box-sizing:border-box}.cert-dialog-head{display:flex;align-items:center;justify-content:space-between;padding:0 0 8px;gap:10px;font-size:14px}.cert-preview-pages{display:grid;gap:12px;padding:5px;background:color-mix(in srgb,var(--cert-card) 88%,var(--cert-text) 12%)}.cert-dialog .cert-bottom{position:sticky;bottom:0;background:var(--cert-card)}
@media(max-width:759px),(max-width:900px) and (any-pointer:coarse){.cert-compose{grid-template-columns:minmax(0,1fr)}.cert-workspace button.cert-config-toggle{display:inline-flex;align-items:center;gap:4px}.cert-compose[data-settings-open=false] .cert-compose-settings{display:none}.cert-trail-actions{flex:1 0 100%;justify-content:flex-end}.cert-trail-actions button{font-size:11px!important;padding:5px 7px!important}.cert-record{padding:11px}.cert-bottom button{min-height:36px}.cert-form input,.cert-form select,.cert-form textarea{font-size:16px}}

.cert-dialog .cert-more-menu {
  display: grid;
  gap: 8px;
}

.cert-dialog .cert-more-menu button {
  width: 100%;
  display: grid;
  grid-template-columns: 42px minmax(0,1fr);
  column-gap: 10px;
  align-items: center;
  min-height: 58px;
  border: 1px solid var(--border,rgba(0,0,0,.10));
  border-radius: 18px;
  padding: 9px;
  background: var(--surface,#fff);
  color: var(--text,#111827);
  text-align: left;
  cursor: pointer;
}

.cert-dialog .cert-more-menu button span {
  grid-row: span 2;
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 16px;
  background: color-mix(in srgb, var(--ba-primary) 10%, transparent);
  color: var(--ba-primary);
  font-weight: 1000;
}

.cert-dialog .cert-more-menu button b,
.cert-dialog .cert-more-menu button small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cert-dialog .cert-more-menu button b {
  font-size: 13px;
  font-weight: 1000;
}

.cert-dialog .cert-more-menu button small {
  margin-top: 2px;
  color: var(--muted,#64748b);
  font-size: 11px;
  font-weight: 750;
}

.cert-dialog .cert-more-menu button:not(:has(small)) b { grid-row: span 2; }

.cert-dialog .cert-more-menu button.active {
  border-color: color-mix(in srgb, var(--ba-primary) 34%, var(--border,rgba(0,0,0,.10)));
  background: color-mix(in srgb, var(--ba-primary) 8%, var(--surface,#fff));
}

`;
