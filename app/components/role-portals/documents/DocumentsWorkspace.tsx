"use client";
import {WorkspacePickerGrid,WorkspacePickerCard,WorkspacePickerTrail,WorkspacePickerEmpty} from "../assessments/WorkspacePickerCards";
import PageLayoutEditor from "./PageLayoutEditor";
import {AuthoringRibbonProvider,AuthoringRibbon,RibbonSlot} from "./AuthoringRibbon";
import ExamPublicationDialog from "./ExamPublicationDialog";
import {DEFAULT_EXAM_PUBLICATION,validateExamPublication,type ExamDesign,type ExamPublication} from "../../../lib/documents/exam-publication-design";
import {DocumentTemplateDesigner} from "../../templates/TemplateDesigner";
import {prepareDocumentDesign} from "../../../lib/documents/document-design-snapshot";
import DocumentPrintPreview from "./DocumentPrintPreview";
import {LiveDocumentArtwork,useLiveArtwork} from "./LiveDocumentArtwork";
import {publicationFields,renderExamArtwork,resolveExamDesign} from "../../../lib/documents/exam-publication-render";
import {DEFAULT_PAGE_LAYOUT,legacyPageLayout,validatePageLayout,type ColumnCount} from "../../../lib/documents/page-layout";
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from "react";
import {liveQuery} from "dexie";
import {draftMatchesSource,draftNeedsWrite,documentEditSignature,rebaseSavedDocument} from "../../../lib/documents/document-integration";
import RichDocumentEditor from "./RichDocumentEditor";
import {DEFAULT_EXAM_LAYOUT} from "../../../lib/documents/exam-layout";
import {examBrandingFromRows,type ExamLogo} from "../../../lib/documents/exam-branding";
import {readExamLogo} from "../../../lib/documents/exam-branding-local";
import QuestionPaperEditor from "./QuestionPaperEditor";
import AuthoringDialog,{useRememberAuthoringCaret} from "./AuthoringDialog";
import PaperVersionsPanel from "./PaperVersionsPanel";
import {type PaperVersion} from "../../../lib/documents/question-bank-tools";
import LessonPlanEditor from "./LessonPlanEditor";
import MaterialDetailsEditor from "./MaterialDetailsEditor";
import {emptyMaterialInfo,MATERIAL_TYPES,materialSearchText,materialFileSize,sameMaterialFile,type MaterialType} from "../../../lib/documents/material-model";
import {lessonHasWork,lessonMetadata,lessonPlanPlainText,organizeLesson,reuseLessonPlan} from "../../../lib/documents/lesson-plan";
import {emptyQuestion,emptyQuestionSet,appendQuestion,questionCount,questionSetMarks,questionSetPlainText,validateQuestionSet,type QuestionAudience} from "../../../lib/documents/question-set";
import {richFromPlain,richPlainText} from "../../../lib/documents/rich-document";
import { useActiveBranch } from "../../../context/active-branch-context";
import {db} from "../../../lib/db/db";
import {DocumentRegionContext} from "./DocumentRegionContext";
import {DEFAULT_COUNTRY,WEST_AFRICA,readRegionalCountry,regionCountry,regionCurrencySymbol,type RegionCountry} from "../../../lib/region/west-africa";
import { downloadWordDocument, downloadTextDocument, openDocumentPrint, type DocumentExportContent } from "../../../lib/documents/documentExport";
import BranchViewportPortal from "../shell/BranchViewportPortal";
import {useRegisterBranchWorkspaceToolbar} from "../shell/BranchWorkspaceToolbar";
import {useDocumentScope} from "../../../lib/documents/useDocumentScope";
import {activeDocumentCatalogue,activeDocumentSelection} from "../../../lib/documents/document-catalog";
import {canAccessGroup,canCreateDocument,documentAuthorLabel,matchesHandoverFilter,handoverRegisterText,documentFields,emptyFields,groupKey,live,scopeKey,TEST_TYPES,type DocumentAuthorFilter,type DocumentStatusFilter,type DocumentFields,type DocumentGroup,type DocumentKind,type DocumentScope,type Relation,type Relations,type SchoolDocument} from "../../../lib/documents/document-model";
import {documentGroupDenied,documentAccessRevision,subscribeDocumentAccessChanges,drainDocuments,keepDocumentCopy,listDocuments,readRelations,refreshDocuments,refreshDocumentsOnVisit,saveLocalDocument,saveLocalDocumentRecord,useSchoolVersion,readDocumentDraft,saveDocumentDraft,deleteDocumentDraft,listDocumentDrafts,documentDraftLogicalKey,stageMaterialFile,downloadMaterialFile,previewMaterialMedia,prepareMaterialCopy,type LocalDocumentDraft,type DocumentEntry} from "../../../lib/documents/documentStore";

const kinds:{kind:DocumentKind;label:string;singular:string;icon:string}[]=[
 {kind:"test",label:"Test Papers",singular:"test paper",icon:"📝"},
 {kind:"question_bank",label:"Question Bank",singular:"question collection",icon:"🗂️"},
 {kind:"lesson_note",label:"Lesson Notes",singular:"lesson note",icon:"📓"},
 {kind:"material",label:"Materials",singular:"material",icon:"📁"},
];
type DraftSession={key:string;expectedUpdatedAt?:number;base:string;wrote:boolean;lastSaved?:string;forceWrite?:boolean};
type Edit={group:DocumentGroup;fields:DocumentFields;existing?:SchoolDocument;draftKey?:string;draftSession?:DraftSession};
const editFingerprint=(e:Edit)=>documentEditSignature(e);
// Edit and export are in-flow pages; only utility views use a dialog.
type Modal="edit"|"filter"|"more"|"export"|"print"|"drafts"|"record"|null;
function safeResourceUrl(value:string){try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";}catch{return "";}}
const msg=(error:unknown)=>error instanceof Error?error.message:"Unable to complete the action.";
const emptyRelations:Relations={classes:[],subjects:[],classSubjects:[],academicPeriods:[],schoolBranchSettings:[]};

export default function DocumentsWorkspace(){
 const {scope,actorId,actorName}=useDocumentScope();
 return scope?<Workspace key={scopeKey(scope)} scope={scope} actorId={actorId} actorName={actorName}/>:null;
}
function Workspace({scope,actorId,actorName}:{scope:DocumentScope;actorId:string;actorName:string}){
 useRememberAuthoringCaret();
 const {activeSchool,activeBranch}=useActiveBranch();
 // A school's saved country takes precedence over the device's website demo
 // preference. Only the active, matching tenant is consulted.
 const [deviceCountry,setDeviceCountry]=useState<RegionCountry>(DEFAULT_COUNTRY);
 useEffect(()=>{setDeviceCountry(readRegionalCountry());},[]);
 const scopedBranch=activeBranch?.id===scope.branchId&&activeBranch.accountId===scope.accountId&&activeBranch.schoolId===scope.schoolId?activeBranch:null;
 const scopedSchool=activeSchool?.id===scope.schoolId&&activeSchool.accountId===scope.accountId?activeSchool:null;
 const documentCountry=regionCountry(scopedBranch?.countryCode)??regionCountry(scopedBranch?.country)??regionCountry(scopedSchool?.countryCode)??regionCountry(scopedSchool?.country)??deviceCountry;
 const [documentCurrency,setDocumentCurrency]=useState<string|null>(null);
 useEffect(()=>{
  // Read cached settings only, never pull, write or convert financial data.
  // Prefer a configured default; otherwise use the regional currency symbol.
  let active=true;
  const subscription=liveQuery(()=>db.schoolCurrencySettings.where("branchId").equals(scope.branchId)
    .filter(row=>row.accountId===scope.accountId&&row.schoolId===scope.schoolId&&row.branchId===scope.branchId&&!row.isDeleted&&row.active!==false).toArray())
    .subscribe({next(rows){if(!active)return;const preferred=rows.find(row=>row.defaultForIncomeExpense)??rows.find(row=>row.defaultForFees)??(rows.length===1?rows[0]:null);setDocumentCurrency(preferred?.currencyCode||null);},error(){if(active)setDocumentCurrency(null);}});
  return()=>{active=false;subscription.unsubscribe();};
 },[scope.accountId,scope.schoolId,scope.branchId]);
 const documentCurrencySymbol=documentCurrency?regionCurrencySymbol(documentCurrency,WEST_AFRICA[documentCountry].symbol):WEST_AFRICA[documentCountry].symbol;
 useSyncExternalStore(subscribeDocumentAccessChanges,documentAccessRevision,()=>0);
 const [kind,setKind]=useState<DocumentKind>("test"),[selectedClassId,setClass]=useState(""),[selectedSubjectId,setSubject]=useState("");
 const [relations,setRelations]=useState<Relations>(emptyRelations),[entries,setEntries]=useState<DocumentEntry[]>([]);
 const [viewOverride,setViewOverride]=useState<"table"|"cards"|null>(null),[compact,setCompact]=useState(true);
 const [recordMenu,setRecordMenu]=useState("");
 useLayoutEffect(()=>{
  const mq=window.matchMedia("(max-width: 899px), (max-width: 1100px) and (any-pointer: coarse) and (max-height: 600px)");
  const update=()=>setCompact(mq.matches);update();mq.addEventListener("change",update);return()=>mq.removeEventListener("change",update);
 },[]);
 const view=viewOverride??(compact?"cards":"table");
 const [modal,setModal]=useState<Modal>(null),[edit,setEdit]=useState<Edit|null>(null),[localDrafts,setLocalDrafts]=useState<LocalDocumentDraft[]>([]);
 const [layoutFocus,setLayoutFocus]=useState("all");
 const [printPreview,setPrintPreview]=useState<DocumentExportContent|null>(null);
 const [publicationTarget,setPublicationTarget]=useState<"publication"|"footerPublication">("publication"),[designEdit,setDesignEdit]=useState<{target:"publication"|"footerPublication";initial:ExamDesign;selected?:string}|null>(null);
 const [propertiesOpen,setPropertiesOpen]=useState(false),[exportsOpen,setExportsOpen]=useState(false),[layoutOpen,setLayoutOpen]=useState(false),[publicationOpen,setPublicationOpen]=useState(false);
 const workspaceRef=useRef<HTMLDivElement>(null),mounted=useRef(true);
 const returnScroll=useRef<{group:string;top:number}|null>(null);
 const pageOpen=modal==="edit"||modal==="export";
 const [draftNotice,setDraftNotice]=useState(""),[draftReady,setDraftReady]=useState(""),[recovery,setRecovery]=useState<LocalDocumentDraft|undefined>();
 const editRef=useRef<Edit|null>(edit);editRef.current=edit;
 const draftWrites=useRef<Promise<void>>(Promise.resolve()),draftTimer=useRef<ReturnType<typeof setTimeout>|null>(null),skipDraft=useRef(false);

 const [search,setSearch]=useState(""),[period,setPeriod]=useState(""),[documentStatus,setDocumentStatus]=useState<DocumentStatusFilter>("active"),[authorFilter,setAuthorFilter]=useState<DocumentAuthorFilter>("all"),[week,setWeek]=useState(""),[materialType,setMaterialType]=useState<MaterialType|"">("");
 const [fileBusy,setFileBusy]=useState(false);
 const [mediaPreview,setMediaPreview]=useState<{url:string;mimeType:string;documentId:string}|null>(null);
 const previewGeneration=useRef(0);
 useEffect(()=>()=>{if(mediaPreview)URL.revokeObjectURL(mediaPreview.url);},[mediaPreview]);
 useEffect(()=>()=>{previewGeneration.current++;},[]);
 const canPreviewMedia=(r:SchoolDocument)=>/^(image|video|audio)\//.test(r.materialInfo?.attachment?.mimeType??"");
 const [pasteReviewOpen,setPasteReviewOpen]=useState(false),[starterRequested,setStarterRequested]=useState(false);
 const [message,setMessage]=useState(""),[saving,setSaving]=useState(false),[refreshing,setRefreshing]=useState(false);
 const savingRef=useRef(false),closingRef=useRef(false);
 const [closing,setClosing]=useState(false),[draftCloseFailed,setDraftCloseFailed]=useState(false);
 const type=kinds.find(k=>k.kind===kind)!;
 const isQuestionDocument=kind==="test"||kind==="question_bank";
 const brandInfo=useMemo(()=>examBrandingFromRows(scope,activeSchool as unknown as Relation|undefined,activeBranch as unknown as Relation|undefined,relations.schoolBranchSettings??[]),[scope,activeSchool,activeBranch,relations.schoolBranchSettings]);
 const brandRevision=JSON.stringify([scopeKey(scope),...([...brandInfo.owners,...brandInfo.watermarkOwners].map(o=>[o.fieldKey??"logo",o.table,o.id,o.mediaId,o.revision,o.legacy.startsWith("data:")?[o.legacy.length,o.legacy.slice(-32)]:o.legacy]))]);
 const [logoState,setLogoState]=useState<{key:string;logo?:ExamLogo;watermark?:ExamLogo}>({key:""});
 const branding={...brandInfo.branding,logo:logoState.key===brandRevision?logoState.logo:undefined,watermark:logoState.key===brandRevision?logoState.watermark:undefined};
 useEffect(()=>{if(!isQuestionDocument&&kind!=="lesson_note"&&kind!=="material"&&!edit?.fields.questionSet&&edit?.group.kind!=="lesson_note"&&edit?.group.kind!=="material")return;let alive=true;void Promise.all([readExamLogo(scope,brandInfo.owners,brandRevision+":logo",true),brandInfo.watermarkOwners.length?readExamLogo(scope,brandInfo.watermarkOwners,brandRevision+":watermark",true):Promise.resolve(undefined)]).then(([logo,watermark])=>{if(alive)setLogoState({key:brandRevision,logo,watermark});});return()=>{alive=false;};},[scope,brandRevision,isQuestionDocument,kind,!!edit?.fields.questionSet,edit?.group.kind]);
 const selectKind=(next:DocumentKind)=>{setKind(next);setSearch("");setDocumentStatus("active");setAuthorFilter("all");setPeriod("");setWeek("");setMaterialType("");setMessage("");const pane=document.querySelector<HTMLElement>(".role-shell.workspace-locked-scroll .app-content");if(pane)pane.scrollTop=0;};
 const catalogue=useMemo(()=>activeDocumentCatalogue(scope,relations),[scope,relations]);
 const {classes,pairs}=catalogue;
 const activePairs=pairs;
 // Derive safe IDs before rendering to avoid even one frame of retired
 // classes or a stale document list when local assignments change.
 const {classId,subjectId}=activeDocumentSelection(catalogue,selectedClassId,selectedSubjectId);
 const subjects=pairs.filter(p=>p.classId===classId);
 useEffect(()=>{if(selectedClassId!==classId)setClass(classId);if(selectedSubjectId!==subjectId)setSubject(subjectId);},[selectedClassId,selectedSubjectId,classId,subjectId]);
 const handover=authorFilter==="others"&&documentStatus==="all";
 const authorName=(r:SchoolDocument)=>documentAuthorLabel(r.createdByName,r.createdByUserId,actorId);
 const editorName=(r:SchoolDocument)=>documentAuthorLabel(r.updatedByName,r.updatedByUserId,actorId);
 const dateLabel=(time:number)=>new Date(time).toLocaleDateString();
 const toggleHandover=()=>{setAuthorFilter(handover?"all":"others");setDocumentStatus(handover?"active":"all");setPeriod("");setWeek("");setMaterialType("");setSearch("");};
 const group=useMemo<DocumentGroup|null>(()=>classId&&subjectId&&pairs.some(p=>p.classId===classId&&p.subjectId===subjectId)?{classId,subjectId,kind}:null,[classId,subjectId,kind,pairs]);
 const groupId=group?groupKey(group):"";
 // Keep one shell scroll surface; record-list scroll is restored when returning
 // to the same class subject. A copy saved elsewhere starts at the top.
 function openLayoutField(field:string){setLayoutFocus(field);setPropertiesOpen(false);setExportsOpen(false);setLayoutOpen(true);}
 function toggleEditorPanel(panel:"details"|"downloads"|"layout"){
  const open=panel==="details"?propertiesOpen:panel==="layout"?layoutOpen:exportsOpen;
  if(panel==="details"){setPropertiesOpen(!open);if(!open){setExportsOpen(false);setLayoutOpen(false);}}
  else if(panel==="layout"){setLayoutOpen(!open);if(!open){setPropertiesOpen(false);setExportsOpen(false);}}
  else{setExportsOpen(!open);if(!open){setPropertiesOpen(false);setLayoutOpen(false);}}

 }
 function rememberCatalogue(){
  if(returnScroll.current)return;
  const pane=workspaceRef.current?.closest<HTMLElement>(".app-content");
  if(pane)returnScroll.current={group:groupId,top:pane.scrollTop};
 }
 useLayoutEffect(()=>{
  const pane=workspaceRef.current?.closest<HTMLElement>(".app-content");if(!pane)return;
  if(pageOpen){pane.scrollTop=0;return;}
  const previous=returnScroll.current;if(!previous)return;
  returnScroll.current=null;pane.scrollTop=previous.group===groupId?previous.top:0;
 },[pageOpen,groupId]);
 // Authoring takes the entire application content window, without detaching
 // from the active branch/session or remounting the school shell.
 useLayoutEffect(()=>{
  if(!pageOpen)return;
  const shell=workspaceRef.current?.closest<HTMLElement>(".role-shell");
  if(!shell)return;
  shell.dataset.documentAuthoring="true";
  return()=>{delete shell.dataset.documentAuthoring;};
 },[pageOpen]);
 const visibleDrafts=group&&!documentGroupDenied(scope,group)?localDrafts.filter(d=>groupKey(d.group)===groupId):[];
 const periods=relations.academicPeriods.filter(p=>p.isDeleted!==true);
 const currentPeriod=String((relations.schoolBranchSettings??[]).filter(live).sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0))[0]?.currentAcademicPeriodId??"");
 const defaultPeriod=periods.some(p=>p.id===currentPeriod)?currentPeriod:"";
 const periodName=(id:string)=>{const p=relations.academicPeriods.find(p=>p.id===id);if(!p)return id?"Previous period":"Any period";const year=relations.academicStructures?.find(s=>s.id===p.academicStructureId);return [year?.name,p.name].filter(Boolean).join(" · ");};
 useEffect(()=>{
  const sub=liveQuery(()=>readRelations(scope)).subscribe({next:setRelations,error:()=>setMessage("Could not read the local class list.")});
  return ()=>sub.unsubscribe();
 },[scope]);
 useEffect(()=>{
  setEntries([]);setLocalDrafts([]);setMessage("");
  if(!group)return;
  let alive=true;
  const sub=liveQuery(()=>listDocuments(scope,group)).subscribe({next:rows=>{if(alive)setEntries(rows);},error:()=>{if(alive)setMessage("Could not read local documents.");}});
  const drafts=liveQuery(()=>listDocumentDrafts(scope,group)).subscribe({next:rows=>{if(alive)setLocalDrafts(rows);},error:()=>{}});
  const visit=()=>{if(alive)void refreshDocumentsOnVisit(scope,group).catch(()=>{});};
  const reconnect=()=>{if(alive)void refreshDocumentsOnVisit(scope,group,true).catch(()=>{});};
  visit();window.addEventListener("online",reconnect);window.addEventListener("focus",visit);document.addEventListener("visibilitychange",visit);
  return ()=>{alive=false;sub.unsubscribe();drafts.unsubscribe();window.removeEventListener("online",reconnect);window.removeEventListener("focus",visit);document.removeEventListener("visibilitychange",visit);};
 },[scope,groupId]);
 function beginEdit(next:Edit,key:string,expectedUpdatedAt?:number){
  const base=editFingerprint(next),session:DraftSession={key,base,wrote:expectedUpdatedAt!==undefined,expectedUpdatedAt,lastSaved:expectedUpdatedAt!==undefined?base:undefined,forceWrite:expectedUpdatedAt===undefined&&(key.startsWith("copy:")||key.startsWith("recovered:"))};
  const first={...next,draftKey:key,draftSession:session};
  rememberCatalogue();setPropertiesOpen(key.startsWith("copy:")||key.startsWith("recovered:")||(!group&&next.group.kind==="material"));setExportsOpen(false);setLayoutOpen(false);setPublicationOpen(false);editRef.current=first;
  setPasteReviewOpen(false);setDraftCloseFailed(false);setDraftNotice("");setDraftReady("");setRecovery(undefined);setEdit(first);setModal("edit");setMessage("");
 }
 useEffect(()=>{
  if(modal!=="edit"||!edit?.draftKey)return;
  const initial=edit,key=edit.draftKey;let active=true;
  // Explicit Resume already chose its source snapshot; CAS protects it without a second automatic restore.
  if(initial.draftSession?.expectedUpdatedAt!==undefined){setDraftReady(key);return;}
  draftWrites.current.catch(()=>{}).then(()=>readDocumentDraft(scope,key)).then(draft=>{
   if(!active)return;
   if(draft){
    const current=editRef.current,session=initial.draftSession;
    if(!session||current?.draftSession!==session)return;
    if(session.key!==key){setRecovery(draft);setDraftReady(key);return;}
    const matchesBase=editFingerprint({group:draft.group,fields:draft.fields})===session.base;
    if(!savingRef.current&&!closingRef.current&&draftMatchesSource(draft,initial.existing)&&(matchesBase||editFingerprint(current)===session.base)){
     session.expectedUpdatedAt=draft.updatedAt;session.wrote=true;session.lastSaved=editFingerprint({group:draft.group,fields:draft.fields});session.forceWrite=false;
     if(!matchesBase){setEdit(e=>e?.draftSession===session?{...e,group:draft.group,fields:draft.fields}:e);setDraftNotice("Draft recovered on this device.");}
    }else setRecovery(draft);
   }
   setDraftReady(key);
  }).catch(()=>{if(active){setDraftNotice("Local draft recovery unavailable.");setDraftReady(key);}});
  return ()=>{active=false;};
 },[scope,modal,edit?.draftKey]);
 function queueDraft(value:Edit,verify=false):Promise<boolean>{
  const session=value.draftSession;if(!session)return Promise.resolve(true);
  const fingerprint=editFingerprint(value);
  // Decide inside the serialized queue: an earlier write may still be in flight.
  const result=draftWrites.current.catch(()=>{}).then(async()=>{
   if(!draftNeedsWrite(fingerprint,session.base,session.lastSaved,session.forceWrite||(verify&&session.lastSaved!==undefined)))return true;
   const saved=await saveDocumentDraft(scope,session.key,value.group,value.fields,value.existing?.version??0,session.expectedUpdatedAt,value.existing?.updatedAt);
   const forked=saved.key!==session.key;
   session.key=saved.key;session.expectedUpdatedAt=saved.updatedAt;session.wrote=true;session.lastSaved=fingerprint;session.forceWrite=false;
   const activeEdit=editRef.current;
   if(mounted.current&&activeEdit?.draftSession===session)setDraftNotice(forked?"A separate local draft was saved. The other draft is preserved.":editFingerprint(activeEdit)===fingerprint?"Draft saved on this device.":"Draft has newer changes.");
   return true;
  }).catch(()=>{if(mounted.current&&editRef.current?.draftSession===session)setDraftNotice("Could not save the local draft. Use Save or Download.");return false;});
  draftWrites.current=result.then(()=>{});
  return result;
 }
 function clearDraftTimer(){if(draftTimer.current!==null){clearTimeout(draftTimer.current);draftTimer.current=null;}}
 useEffect(()=>{
  if(modal!=="edit"||!edit?.draftKey||savingRef.current||closingRef.current)return;
  draftTimer.current=setTimeout(()=>{draftTimer.current=null;queueDraft(edit);},650);
  return clearDraftTimer;
 },[edit,modal,draftReady,recovery,saving,closing]);
 useEffect(()=>{
  if(modal!=="edit")return;
  const flush=()=>{const current=editRef.current;if(current?.draftSession&&!savingRef.current&&!closingRef.current){clearDraftTimer();void queueDraft(current);}};
  const visibility=()=>{if(document.visibilityState==="hidden")flush();};
  const warn=(event:BeforeUnloadEvent)=>{const current=editRef.current,session=current?.draftSession;if(current&&session&&draftNeedsWrite(editFingerprint(current),session.base,session.lastSaved,session.forceWrite)){event.preventDefault();event.returnValue="";}};
  document.addEventListener("visibilitychange",visibility);window.addEventListener("pagehide",flush);window.addEventListener("beforeunload",warn);
  return()=>{document.removeEventListener("visibilitychange",visibility);window.removeEventListener("pagehide",flush);window.removeEventListener("beforeunload",warn);};
 },[scope,modal]);
 // Also preserve the draft when a user switches portal workspaces without
 // using the document Back button. Writes are scoped to the captured membership.
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;clearDraftTimer();const current=editRef.current;if(current?.draftSession&&!savingRef.current&&!skipDraft.current)queueDraft(current,true);};},[scope]);
 function resumeDraft(draft:LocalDocumentDraft,forceCopy=false){
  if(documentGroupDenied(scope,draft.group)||!canCreateDocument(scope,draft.group,relations)){setMessage("This class subject is no longer available.");return;}
  const key=documentDraftLogicalKey(draft),id=key.startsWith("edit:")?key.slice(5):"";
  const existing=!forceCopy?entries.find(e=>e.record.id===id&&draftMatchesSource(draft,e.record)&&!e.issue)?.record:undefined;
  const target=draft.group;
  const fields={...draft.fields,...(!existing&&draft.sourceVersion>0?{title:(draft.fields.title+" (draft copy)").slice(0,160),archived:false}:{})};
  if(!existing&&fields.academicPeriodId&&!periods.some(p=>p.id===fields.academicPeriodId))fields.academicPeriodId=defaultPeriod;
  const sameSlot=!forceCopy&&(!draft.sourceVersion||!!existing);
  beginEdit({group:target,fields,existing},sameSlot?key:"recovered:"+crypto.randomUUID(),sameSlot?draft.updatedAt:undefined);
  const current=editRef.current;
  if(current?.draftSession){
   if(sameSlot)current.draftSession.lastSaved=editFingerprint({group:draft.group,fields:draft.fields});
   else current.draftSession.forceWrite=true;
   void queueDraft(current);
  }
  setDraftNotice(existing?"Draft recovered on this device.":"Local draft opened as a new document.");
 }
 async function restoreDraftCopy(){
  if(!recovery||closingRef.current||savingRef.current)return;
  const current=editRef.current;clearDraftTimer();
  // Never switch away from newer editing work if that work could not be saved.
  if(current&&!await queueDraft(current,true)){setMessage("Could not preserve your current draft. Save or download it first.");return;}
  if(editRef.current!==current)return;
  resumeDraft(recovery,true);
 }
 async function discardRecovery(){
  if(!recovery)return;
  try{if(!await deleteDocumentDraft(scope,documentDraftLogicalKey(recovery),recovery.updatedAt)){setDraftNotice("This draft changed. Its latest copy is preserved in Drafts.");return;}setRecovery(undefined);setDraftNotice("");}catch{setDraftNotice("Could not remove the local draft.");}
 }
 async function discardDraft(draft:LocalDocumentDraft){
  if(!window.confirm("Discard this local unsaved draft?"))return;
  try{if(!await deleteDocumentDraft(scope,documentDraftLogicalKey(draft),draft.updatedAt))setMessage("This draft changed. Its latest copy is preserved.");}catch(error){setMessage(msg(error));}
 }
 // Local group check also protects against assignment changes and transient state.
 const visible=group&&!documentGroupDenied(scope,group)?entries.filter(e=>e.group===groupId&&(!e.record.isDeleted||!!e.issue)&&e.issue!=="Access to this subject changed."&&matchesHandoverFilter(e.record,actorId,authorFilter,documentStatus)&&(!period||e.record.academicPeriodId===period)&&(kind!=="lesson_note"||!week||String(e.record.lessonPlan?.week??"")===week)&&(kind!=="material"||!materialType||(e.record.materialInfo?.type??"Other")===materialType)&&[e.record.title,e.record.category,e.record.body,e.record.createdByName??"",e.record.updatedByName??"",...(e.record.kind==="material"?[materialSearchText(e.record.materialInfo,e.record.url)]:[])].join(" ").toLowerCase().includes(search.toLowerCase())).sort((a,b)=>b.record.updatedAt-a.record.updatedAt):[];
 function newDocument(){
  const pair=activePairs.find(p=>p.classId===classId&&p.subjectId===subjectId)??(!subjectId?activePairs.find(p=>p.classId===classId):undefined)??(!classId?activePairs[0]:undefined);
  if(!pair){setMessage("Assign a class subject in Setup first.");return;}
  if(group&&documentGroupDenied(scope,group)){setMessage("Access to this subject changed. Refresh after access is restored.");return;}
  const g={classId:pair.classId,subjectId:pair.subjectId,kind};
  const fields=emptyFields(kind,kind==="question_bank"?"":defaultPeriod);
  if(kind==="material")fields.materialInfo=emptyMaterialInfo();
  else{
   fields.title="Untitled "+kinds.find(k=>k.kind===kind)!.singular;
   fields.richContent=richFromPlain("");
   fields.pageLayout={...DEFAULT_PAGE_LAYOUT};
  }
  // A deliberate Add always starts a new sheet; previous drafts remain in Drafts.
  beginEdit({group:g,fields},"new:"+groupKey(g)+":"+crypto.randomUUID());
 }
 function open(record:SchoolDocument){if(!canCreateDocument(scope,record,relations))return;beginEdit({group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:{...documentFields(record),...(record.kind==="material"&&!record.materialInfo?{materialInfo:emptyMaterialInfo()}:{})},existing:record},"edit:"+record.id);}
 function openExport(record:SchoolDocument){setPublicationOpen(false);if(record.isDeleted||!canCreateDocument(scope,record,relations))return;rememberCatalogue();previewGeneration.current++;setMediaPreview(null);setEdit({group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:documentFields(record),existing:record});setModal("export");setMessage("");}
 async function duplicate(record:SchoolDocument){
  if(fileBusy)return;
  const destination=activePairs.find(p=>p.classId===record.classId&&p.subjectId===record.subjectId)??activePairs.find(p=>p.classId===record.classId)??activePairs.find(p=>p.subjectId===record.subjectId)??activePairs[0];
  if(!destination){setMessage("An available class subject is needed for a copy.");return;}
  if(record.materialInfo?.attachment){setFileBusy(true);try{await prepareMaterialCopy(scope,record);}catch(error){setMessage(msg(error));return;}finally{setFileBusy(false);}}
  const fields={...documentFields(record),title:record.kind==="lesson_note"||record.kind==="material"?record.title:(record.title+" (copy)").slice(0,160),archived:false,academicPeriodId:record.kind==="question_bank"?(periods.some(p=>p.id===record.academicPeriodId)?record.academicPeriodId:""):defaultPeriod||(periods.some(p=>p.id===record.academicPeriodId)?record.academicPeriodId:"")};
  if(record.kind==="material"&&!fields.materialInfo)fields.materialInfo=emptyMaterialInfo();
  if(record.lessonPlan){fields.lessonPlan=reuseLessonPlan(record.lessonPlan);fields.body=lessonPlanPlainText(fields.lessonPlan);}
  beginEdit({group:{classId:destination.classId,subjectId:destination.subjectId,kind:record.kind},fields},"copy:"+record.id);
 }
 function useStructuredLesson(){
  if(!edit||edit.group.kind!=="lesson_note"||edit.fields.lessonPlan)return;
  try{
   const lessonPlan=organizeLesson(edit.fields.richContent??richFromPlain(edit.fields.body),()=>crypto.randomUUID());
   setEdit({...edit,fields:{...edit.fields,richContent:undefined,lessonPlan,body:lessonPlanPlainText(lessonPlan),pageLayout:{...(edit.fields.pageLayout??legacyPageLayout()),firstPageHeading:true}}});setMessage("");
  }catch(error){setMessage(msg(error));}
 }
 function useFreeformLesson(){
  if(!edit||edit.existing||edit.group.kind!=="lesson_note"||!edit.fields.lessonPlan||lessonHasWork(edit.fields.lessonPlan))return;
  setEdit({...edit,fields:{...edit.fields,lessonPlan:undefined,richContent:richFromPlain(""),body:"",pageLayout:{...(edit.fields.pageLayout??DEFAULT_PAGE_LAYOUT),firstPageHeading:false}}});setMessage("");
 }
 function useStructuredTest(){
  if(!edit||!["test","question_bank"].includes(edit.group.kind)||edit.fields.questionSet)return;
  try{
   const old=edit.fields.richContent??richFromPlain(edit.fields.body);
   // Convert an older freeform test into a theory question without discarding
   // its existing text formatting, math, images or tables.
   let set={...emptyQuestionSet(crypto.randomUUID()),...(edit.group.kind==="test"?{layout:{...DEFAULT_EXAM_LAYOUT}}:{})} as ReturnType<typeof emptyQuestionSet>;
   if(richPlainText(old).trim()||old.blocks.some(b=>b.type!=="text"))set=appendQuestion(set,set.sections[0].id,{...emptyQuestion(crypto.randomUUID(),"theory"),prompt:old});
   const questionSet=validateQuestionSet(set),fields={...edit.fields,richContent:undefined,questionSet,body:questionSetPlainText(questionSet),pageLayout:{...(edit.fields.pageLayout??legacyPageLayout(questionSet.layout)),firstPageHeading:true}};
   setEdit({...edit,fields});setMessage("");
  }catch(error){setMessage(msg(error));}
 }
 function useFreeformTest(){
  if(!edit||edit.existing||!["test","question_bank"].includes(edit.group.kind)||!edit.fields.questionSet||questionCount(edit.fields.questionSet)!==0)return;
  const instructions=[edit.fields.questionSet.instructions,...edit.fields.questionSet.sections.flatMap(s=>[s.title,s.instructions])].filter(Boolean).join("\n");
  setEdit({...edit,fields:{...edit.fields,questionSet:undefined,body:instructions,richContent:richFromPlain(instructions),pageLayout:{...(edit.fields.pageLayout??DEFAULT_PAGE_LAYOUT),firstPageHeading:false}}});
 }
 async function attachFile(file:File){
  const current=editRef.current;if(!current||current.group.kind!=="material"||fileBusy||saving)return;
  const key=current.draftKey,g=groupKey(current.group);setFileBusy(true);setMessage("");
  try{
   const attachment=await stageMaterialFile(scope,current.group,file);
   setEdit(next=>{
    if(!next||next.draftKey!==key||groupKey(next.group)!==g)return next;
    const info=next.fields.materialInfo??emptyMaterialInfo();
    const mime=attachment.mimeType;
    const type=info.type!=="Other"?info.type:mime.startsWith("video/")?"Video":mime.startsWith("audio/")?"Audio":mime.startsWith("image/")?"Image":mime.includes("presentation")?"Presentation":"Other";
    return {...next,fields:{...next.fields,title:next.fields.title||attachment.name.replace(/\.[^.]+$/,"").slice(0,160),materialInfo:{...info,type,attachment}}};
   });
  }catch(error){if(editRef.current?.draftKey===key)setMessage(msg(error));}finally{setFileBusy(false);}
 }
 async function downloadOriginal(record:SchoolDocument){
  if(fileBusy)return;setFileBusy(true);setMessage("");
  try{await downloadMaterialFile(scope,record);}catch(error){setMessage(msg(error));}finally{setFileBusy(false);}
 }
 async function viewMedia(record:SchoolDocument){
  if(fileBusy||!canPreviewMedia(record)||record.isDeleted||!canCreateDocument(scope,record,relations))return;
  openExport(record);const generation=previewGeneration.current;setFileBusy(true);
  try{
   const url=await previewMaterialMedia(scope,record);
   if(previewGeneration.current!==generation){URL.revokeObjectURL(url);return;}
   setMediaPreview({url,mimeType:record.materialInfo!.attachment!.mimeType,documentId:record.id});
  }catch(error){if(previewGeneration.current===generation)setMessage(msg(error));}finally{setFileBusy(false);}
 }
 function exportSource(target:Edit,audience:QuestionAudience="student",allowUntitled=false):DocumentExportContent{
   if(documentGroupDenied(scope,target.group)||!canAccessGroup(scope,target.group,relations)||entries.some(e=>e.record.id===target.existing?.id&&e.issue==="Access to this subject changed."))throw Error("This class subject is no longer available.");
   const pair=pairs.find(p=>p.classId===target.group.classId&&p.subjectId===target.group.subjectId);
   if(!pair)throw Error("Choose a class subject.");
   const title=target.fields.title.trim()||(allowUntitled?"Untitled document":"");if(!title)throw Error("Enter a title first.");
   const school=brandInfo.school;
   const branch=brandInfo.branch;
   const source:DocumentExportContent={documentId:target.existing?.id,title:audience==="key"?title+(target.fields.questionSet?.layout?" — Marking scheme":" — Answer key"):title,body:target.fields.body,school,branch,className:pair.className,subjectName:pair.subjectName,period:target.fields.academicPeriodId?periodName(target.fields.academicPeriodId):"",documentType:target.group.kind==="test"?target.fields.category:target.group.kind==="question_bank"?"Question collection":target.group.kind==="lesson_note"?"Lesson Note":"Learning Material",url:target.group.kind==="material"?target.fields.url:undefined,richContent:target.fields.richContent,questionSet:target.fields.questionSet,lessonPlan:target.fields.lessonPlan,materialInfo:target.fields.materialInfo,pageLayout:target.fields.pageLayout,questionAudience:audience,examBranding:branding};
   return source;
 }
 function exportCurrent(format:"word"|"pdf"|"text"|"preview",target:Edit|null=edit,audience:QuestionAudience="student",override?:ExamPublication){
  if(!target)return;
  setMessage("");
  let popup:Window|null=null;
  try{
   const source=exportSource(target,audience);
   const config=audience==="student"?(override??target.fields.pageLayout?.publication):undefined,footerConfig=audience==="student"?target.fields.pageLayout?.footerPublication:undefined;
   const run=()=>{if(format==="word")downloadWordDocument(source);else if(format==="text")downloadTextDocument(source);else if(format==="preview")setPrintPreview(source);else openDocumentPrint(source,true,popup??undefined);};
   if((!config||config.format==="original")&&(!footerConfig||footerConfig.format==="original")){run();return;}
   if(format==="pdf"){
    popup=window.open("","_blank");if(!popup)throw Error("Allow the document preview to open, then try again.");
    popup.opener=null;popup.document.title="Preparing examination paper";popup.document.body.textContent="Preparing examination paper…";
   }
   void(async()=>{try{
    if(config&&config.format!=="original"){const design=await resolveExamDesign(scopeKey(scope),config);if(design)source.publicationArtwork=await renderExamArtwork(design,source,config);}
    if(footerConfig&&footerConfig.format!=="original"){const design=await resolveExamDesign(scopeKey(scope),footerConfig);if(design)source.footerArtwork=await renderExamArtwork(design,source,footerConfig);}
    if(!mounted.current||documentGroupDenied(scope,target.group)||!canAccessGroup(scope,target.group,relations))throw Error("This class subject is no longer available.");
    if(popup?.closed)return;run();
   }catch(error){popup?.close();if(mounted.current)setMessage(msg(error));}})();
  }catch(error){popup?.close();setMessage(msg(error));}
 }
 function openPublication(target:"publication"|"footerPublication"="publication"){if(!edit||edit.group.kind==="material"||pasteReviewOpen)return;try{exportSource(edit,"student",true);}catch(error){setMessage(msg(error));return;}setPublicationTarget(target);setPropertiesOpen(false);setLayoutOpen(false);setExportsOpen(false);setPublicationOpen(true);}
 async function applyPublication(target:"publication"|"footerPublication",config:ExamPublication){
  if(modal!=="edit"||!editRef.current)return;
  try{const current=editRef.current,old=current.fields.pageLayout??DEFAULT_PAGE_LAYOUT;
   const safe=validateExamPublication(config);if(safe.design)safe.design=await prepareDocumentDesign(safe.design,old[target==="publication"?"footerPublication":"publication"]?.design);
   if(editRef.current?.draftKey!==current.draftKey||!mounted.current)throw Error("The document changed while applying the design.");
   const layout=validatePageLayout({...old,[target]:safe,...(target==="footerPublication"&&config.format!=="original"?{bottom:Math.max(old.bottom,24)}:{})});
   setEdit(row=>row?{...row,fields:{...row.fields,pageLayout:layout}}:row);setPublicationOpen(false);setDesignEdit(null);
  }catch(e){setMessage(msg(e));throw e;}
 }
 function usePublication(config:ExamPublication){return applyPublication(publicationTarget,config);}
 let publicationSource:DocumentExportContent|undefined;
 if(edit&&(modal==="edit"||publicationOpen)){try{publicationSource=exportSource(edit,"student",true);}catch{/* Keep editing available when the catalogue is incomplete. */}}
 const currentLayout=edit?.fields.pageLayout??DEFAULT_PAGE_LAYOUT;
 const paperArt=useLiveArtwork(scopeKey(scope),publicationSource,currentLayout.publication);
 const footerArt=useLiveArtwork(scopeKey(scope),publicationSource,currentLayout.footerPublication);
 function editPublication(target:"publication"|"footerPublication",selected?:string){const art=target==="publication"?paperArt:footerArt;if(art.design)setDesignEdit({target,initial:art.design,selected});else openPublication(target);}
 const paperNode=<LiveDocumentArtwork state={paperArt} layout={currentLayout} onEdit={selected=>editPublication("publication",selected)}/>;
 const footerNode=currentLayout.footerPublication?.format&&currentLayout.footerPublication.format!=="original"?<LiveDocumentArtwork state={footerArt} layout={currentLayout} footer onEdit={selected=>editPublication("footerPublication",selected)}/>:undefined;
 function versionEdit(version:PaperVersion,title:string,revision:string):Edit{
  const current=editRef.current;
  if(!current||current.group.kind!=="test"||!current.fields.questionSet||editFingerprint(current)!==revision||pasteReviewOpen||savingRef.current||closingRef.current||!canCreateDocument(scope,current.group,relations))throw Error("The original paper or workspace changed. Generate versions again.");
  const questionSet=validateQuestionSet(version.set);
  return {...current,fields:{...current.fields,title,questionSet,body:questionSetPlainText(questionSet),archived:false}};
 }
 function exportVersion(format:"word"|"pdf"|"text"|"preview",version:PaperVersion,title:string,revision:string,audience:QuestionAudience){
  try{exportCurrent(format,versionEdit(version,title,revision),audience);}catch(error){setMessage(msg(error));}
 }
 async function editVersionCopy(version:PaperVersion,title:string,revision:string){
  try{
   versionEdit(version,title,revision);const original=editRef.current;
   clearDraftTimer();if(modal==="edit"&&original&&!await queueDraft(original,true))throw Error("Could not preserve the original draft. Save or download it first.");
   const next=versionEdit(version,title,revision);
   beginEdit({group:next.group,fields:next.fields},"copy:version:"+crypto.randomUUID());
   const draft=editRef.current;
   if(draft?.draftSession){draft.draftSession.forceWrite=true;void queueDraft(draft);}
   setDraftNotice("Separate version copy. Save to retain it as a school paper.");
  }catch(error){setMessage(msg(error));}
 }
 const exportActions=()=> <div className="docs-actions docs-export-actions" aria-label="Document downloads">
  {edit?.group.kind==="test"&&<><button type="button" onClick={()=>exportCurrent("preview")}>Preview paper</button><button type="button" onClick={()=>openPublication()}>Examination format</button></>}
  {edit?.group.kind==="lesson_note"&&<button type="button" onClick={()=>exportCurrent("preview")}>Preview lesson</button>}
  {edit?.group.kind==="material"&&<button type="button" onClick={()=>exportCurrent("preview")}>Preview resource notes</button>}
  <button type="button" onClick={()=>exportCurrent("word")}>Word (.docx)</button>
  <button type="button" onClick={()=>exportCurrent("pdf")}>Print / PDF</button>
  <button type="button" onClick={()=>exportCurrent("text")}>Text (.txt)</button>
  {edit?.fields.questionSet&&<div className="docs-answer-exports"><strong>Teacher copy · Confidential</strong><button type="button" onClick={()=>exportCurrent("preview",edit,"key")}>Preview marking scheme</button><button type="button" onClick={()=>exportCurrent("text",edit,"key")}>Marking scheme (.txt)</button><button type="button" onClick={()=>exportCurrent("word",edit,"key")}>Marking scheme (.docx)</button><button type="button" onClick={()=>exportCurrent("pdf",edit,"key")}>Print marking scheme</button></div>}
  {edit?.group.kind==="test"&&edit.fields.questionSet&&<PaperVersionsPanel key={edit.draftKey??edit.existing?.id} title={edit.fields.title} value={edit.fields.questionSet} sourceRevision={editFingerprint(edit)} disabled={pasteReviewOpen||saving||fileBusy} onExport={exportVersion} onEditableCopy={editVersionCopy}/>}
 </div>;
 function finishClose(){setPrintPreview(null);setDesignEdit(null);setPublicationOpen(false);setDraftCloseFailed(false);setPasteReviewOpen(false);previewGeneration.current++;setMediaPreview(null);clearDraftTimer();skipDraft.current=false;editRef.current=null;setModal(null);setEdit(null);setMessage("");setRecovery(undefined);}
 async function close(){
  if(savingRef.current||closingRef.current||fileBusy)return;
  if(pasteReviewOpen&&!window.confirm("Discard the unapplied question selection?"))return;
  const current=editRef.current;
  if(modal!=="edit"||!current){finishClose();return;}
  closingRef.current=true;setClosing(true);clearDraftTimer();
  try{
   if(!await queueDraft(current,true)){setDraftCloseFailed(true);setMessage("Your draft could not be saved on this device. Save or download your work before leaving.");return;}
   if(editRef.current!==current){setMessage("The document has newer changes. Back again to preserve them.");return;}
   finishClose();
  }finally{closingRef.current=false;setClosing(false);}
 }
 const refresh=async()=>{if(!group||refreshing)return;setRefreshing(true);setMessage("");try{await drainDocuments(scope);if(!await refreshDocuments(scope,group))setMessage("You are offline. Local documents remain available.");else setMessage("School documents refreshed.");}catch{setMessage("Could not connect. Your local documents remain available.");}finally{setRefreshing(false);}};
 const printRecord=(record:SchoolDocument)=>exportCurrent("pdf",{group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:documentFields(record),existing:record});
 function exportHandoverRegister(){
  if(!group||!canAccessGroup(scope,group,relations)){setMessage("Choose a class subject.");return;}
  const pair=pairs.find(p=>p.classId===group.classId&&p.subjectId===group.subjectId);
  const available=visible.filter(e=>!e.record.isDeleted&&!e.issue);
  if(!pair||!available.length){setMessage("No documents in the current view.");return;}
  const body=handoverRegisterText(available.map(e=>({record:e.record,pending:e.pending.length>0})),actorId,Date.now(),periodName,dateLabel);
  try{downloadWordDocument({title:"Teaching handover register",body,school:brandInfo.school,branch:brandInfo.branch,className:pair.className,subjectName:pair.subjectName,period:period?periodName(period):"All periods in this view",documentType:"Handover Register",examBranding:branding});close();}
  catch(error){setMessage(msg(error));}
 }
 function sharedPrint(){
  const printable=visible.filter(e=>!e.record.isDeleted);
  if(!printable.length){setMessage("Choose a class subject with a document to print.");return;}
  if(printable.length===1){printRecord(printable[0].record);return;}
  setMessage("");setModal("print");
 }
 // The persistent shell toolbar must never replace an open editor with a
 // catalogue dialog. Its actions follow the current page instead.
 useRegisterBranchWorkspaceToolbar("documentsWorkspace",{
  add:()=>{if(!pageOpen)newDocument();else if(modal==="edit")workspaceRef.current?.querySelector<HTMLButtonElement>(".question-add button:not(:disabled),.lesson-add button:not(:disabled),.rich-toolbar button:not(:disabled)")?.focus();},
  filter:()=>{if(modal==="edit")toggleEditorPanel("details");else if(!pageOpen)setModal("filter");},
  search:value=>{if(!pageOpen)setSearch(value);},
  more:()=>{if(modal==="edit")toggleEditorPanel("downloads");else if(!pageOpen)setModal("more");},
  print:()=>{if(pageOpen)exportCurrent("pdf");else sharedPrint();}
 });
 async function save(asCopy=false){if(pasteReviewOpen){setMessage("Insert or close the question selection before saving.");return;}if(!edit||savingRef.current||closingRef.current||fileBusy)return;savingRef.current=true;setSaving(true);setMessage("");try{
  clearDraftTimer();await queueDraft(edit);
  if(documentGroupDenied(scope,edit.group)||!canCreateDocument(scope,edit.group,relations)||entries.some(e=>e.record.id===edit.existing?.id&&e.issue==="Access to this subject changed."))throw Error("This class subject is no longer available. Your local work is preserved.");
  if(asCopy&&edit.existing?.materialInfo?.attachment&&sameMaterialFile(edit.fields.materialInfo?.attachment,edit.existing.materialInfo.attachment))await prepareMaterialCopy(scope,edit.existing);
  const fields=asCopy?{...edit.fields,title:(edit.fields.title+" (copy)").slice(0,160),archived:false}:edit.fields;
  const committed=await saveLocalDocumentRecord(scope,actorId,edit.group,fields,asCopy?undefined:edit.existing,"save",actorName);
  await draftWrites.current.catch(()=>{});
  const session=edit.draftSession,current=editRef.current;
  if(!mounted.current||!current||current.draftSession!==session){void drainDocuments(scope).catch(()=>{});return;}
  const rebased=rebaseSavedDocument(edit,current,committed);
  if(!rebased){setMessage("Saved to school documents. Your newer draft has a different destination and remains open.");void drainDocuments(scope).catch(()=>{});return;}
  const newSlot="edit:"+committed.id;
  const nextSession:DraftSession={key:newSlot,base:rebased.base,wrote:false,forceWrite:rebased.dirty,...(rebased.dirty&&session?.key===newSlot?{expectedUpdatedAt:session.expectedUpdatedAt}:{})};
  // Keep the React editor key and ribbon state stable, but change the durable
  // draft slot to the committed document's identity.
  const next:Edit={...current,group:rebased.group,fields:rebased.fields,existing:committed,draftSession:nextSession};
  editRef.current=next;setEdit(next);setRecovery(undefined);setDraftCloseFailed(false);
  // If an async field edit arrived while saving, preserve it on the new base
  // before consuming the old draft. CAS never removes another tab's work.
  const preserved=!rebased.dirty||await queueDraft(next,true);
  if(preserved&&session?.expectedUpdatedAt!==undefined)await deleteDocumentDraft(scope,session.key,session.expectedUpdatedAt).catch(()=>{});
  if(mounted.current&&editRef.current?.draftSession===nextSession){
   setDraftNotice(preserved?(rebased.dirty?"Saved locally · newer changes kept as a draft":"Saved on this device · sync in background"):"Saved on this device · newer draft needs attention");
  }
  setClass(committed.classId);setSubject(committed.subjectId);setKind(committed.kind);
  // A different destination needs a matching catalogue on Back; retain filters
  // and scroll when returning to the original class subject.
  if(groupId!==groupKey(committed)){setDocumentStatus(committed.archived?"archived":"active");setAuthorFilter("all");setPeriod("");setWeek("");setMaterialType("");setSearch("");}
  void drainDocuments(scope).catch(()=>{});
 }catch(error){setMessage(msg(error));}finally{savingRef.current=false;setSaving(false);}}
 async function change(record:SchoolDocument,operation:"save"|"delete",fields=documentFields(record)){
  if(!canCreateDocument(scope,record,relations))return;
  if(operation==="delete"&&!window.confirm("Delete this school document for everyone with access? Archive it instead if it may be useful to another teacher."))return;
  setMessage("");try{await saveLocalDocument(scope,actorId,record,fields,record,operation,actorName);void drainDocuments(scope).catch(()=>{});}catch(error){setMessage(msg(error));}
 }
 const [working,setWorking]=useState("");
 async function resolve(entry:DocumentEntry,copy:boolean){
  if(working)return;setWorking(entry.key);setMessage("");
  try{if(copy){if(!canCreateDocument(scope,entry.record,relations)){await duplicate(entry.record);return;}await keepDocumentCopy(scope,actorId,entry,actorName);let resolved=false;if(navigator.onLine){try{await useSchoolVersion(scope,entry);resolved=true;}catch{/* Both copies remain available. */}}setMessage(resolved?"Your work was saved as a copy.":"Local copy created. The other unsent changes are also preserved.");void drainDocuments(scope).catch(()=>{});}
  else{if(!navigator.onLine){setMessage("Connect to use the school version.");return;}if(!window.confirm("Replace your unsent changes with the school's version?"))return;await useSchoolVersion(scope,entry);}}
  catch(error){setMessage(msg(error));}finally{setWorking("");}
 }
 const menuEntry=modal==="record"?visible.find(e=>e.key===recordMenu):undefined;
 const openRecordMenu=(e:DocumentEntry)=>{setMessage("");setRecordMenu(e.key);setModal("record");};
 const recordSummary=(r:SchoolDocument)=>[r.category,r.questionSet?questionCount(r.questionSet)+" questions · "+questionSetMarks(r.questionSet)+" marks":"",...(r.lessonPlan?lessonMetadata(r.lessonPlan):[]),...(r.kind==="material"?[r.materialInfo?.type??"Other",r.materialInfo?.topic??""]:[])].filter(Boolean).join(" · ");
 const recordIcon=(r:SchoolDocument)=>kind==="material"?(r.materialInfo?.type==="Video"?"🎬":r.materialInfo?.type==="Audio"?"🎧":r.materialInfo?.type==="Image"?"🖼️":"📄"):type.icon;
 const recordStatus=(e:DocumentEntry)=><span className={"docs-record-status "+(e.issue?"needs-attention":e.pending.length?"pending":e.record.archived?"archived":"synced")} title={e.issue??(e.pending.length?"Saved locally; awaiting school sync":undefined)}><i aria-hidden="true"/>{e.issue?"Needs attention":e.pending.length?"Pending sync":e.record.archived?"Archived":"Saved"}</span>;
 const recordIdentity=(e:DocumentEntry)=><button type="button" className="docs-record-open" disabled={e.record.isDeleted} onClick={()=>open(e.record)}><span className="docs-record-icon" aria-hidden="true">{recordIcon(e.record)}</span><span className="docs-record-name"><strong>{e.record.title}</strong>{recordSummary(e.record)&&<small>{recordSummary(e.record)}</small>}{e.record.materialInfo?.attachment&&<small className="docs-attachment">📎 {e.record.materialInfo.attachment.name} · {materialFileSize(e.record.materialInfo.attachment.sizeBytes)}</small>}</span></button>;
 const recordActions=(e:DocumentEntry)=><div className="docs-record-actions">{!e.record.isDeleted&&<button type="button" className="docs-record-primary" onClick={()=>open(e.record)}>Open</button>}<button type="button" className="docs-record-more" aria-label={"More actions for "+e.record.title} onClick={()=>openRecordMenu(e)}>⋯</button></div>;
 const editAllowed=!edit||!documentGroupDenied(scope,edit.group)&&canAccessGroup(scope,edit.group,relations)&&!entries.some(e=>e.record.id===edit.existing?.id&&e.issue==="Access to this subject changed.");
 return <DocumentRegionContext.Provider value={{country:documentCountry,currencySymbol:documentCurrencySymbol}}><div ref={workspaceRef} className={"docs-workspace ba-page"+(pageOpen?" docs-page-open":"")}>
  <style>{css}</style>
  {!pageOpen&&<>
  <nav className="docs-tabs report-no-print" aria-label="Document views"><div className="docs-subtab-list" role="group" aria-label="Select document view">{kinds.map(k=><button type="button" key={k.kind} aria-pressed={kind===k.kind} className={kind===k.kind?"is-active":""} onClick={()=>selectKind(k.kind)}>{k.label}</button>)}</div></nav>
  <div className="docs-browser">
  {classId&&<WorkspacePickerTrail label="Document navigation"
    back={subjectId?{label:"Subjects",onClick:()=>setSubject("")}:{label:"Classes",onClick:()=>{setClass("");setSubject("");}}}
    context={subjectId?`${classes.find(c=>c[0]===classId)?.[1]||"Class"} · ${subjects.find(s=>s.subjectId===subjectId)?.subjectName||"Subject"}`:`${classes.find(c=>c[0]===classId)?.[1]||"Class"} · ${subjects.length} class subject(s)`}
    onContext={()=>setModal("filter")}>
    {subjectId&&(documentStatus!=="active"||authorFilter!=="all"||period||week||materialType||search)&&<button type="button" className="workspace-picker-pill" onClick={()=>setModal("filter")}>{[documentStatus!=="active"?documentStatus==="archived"?"Archived":"All statuses":"",authorFilter==="mine"?"My documents":authorFilter==="others"?"Other staff":"",period?periodName(period):"",kind==="lesson_note"&&week?"Week "+week:"",kind==="material"?materialType:"",search].filter(Boolean).join(" · ")}</button>}
  </WorkspacePickerTrail>}
  {!modal&&message&&<div className="docs-message" role="status">{message}<button type="button" onClick={()=>setMessage("")} aria-label="Dismiss message">×</button></div>}
  {!classId?<WorkspacePickerGrid label="Classes">{classes.map(([id,name])=><WorkspacePickerCard key={id} kind="class" title={name} detail={`${pairs.filter(p=>p.classId===id).length} class subject(s)`} onOpen={()=>{setClass(id);setSubject("");}}/>)}{!classes.length&&<WorkspacePickerEmpty>No active classes available.</WorkspacePickerEmpty>}</WorkspacePickerGrid>
   :!subjectId?<WorkspacePickerGrid label="Class subjects">{subjects.map(s=><WorkspacePickerCard key={s.subjectId} kind="subject" title={s.subjectName} onOpen={()=>setSubject(s.subjectId)}/>)}{!subjects.length&&<WorkspacePickerEmpty>No subjects available.</WorkspacePickerEmpty>}</WorkspacePickerGrid>
   :group?<>
   {visible.length>0&&(view==="table"?<section className="docs-record-table-wrap" aria-label={type.label}><div className="docs-record-table-scroll" tabIndex={0} role="region" aria-label={type.label+" table"}><table className="docs-record-table"><thead><tr><th>{type.label} ({visible.length})</th><th>Period</th><th>Created by</th><th>Created</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visible.map(e=><tr key={e.key}><td>{recordIdentity(e)}</td><td>{periodName(e.record.academicPeriodId)}</td><td>{authorName(e.record)}</td><td>{dateLabel(e.record.createdAt)}</td><td>{recordStatus(e)}</td><td>{recordActions(e)}</td></tr>)}</tbody></table></div></section>:<div className="docs-grid docs-record-grid">{visible.map(e=><article className="docs-record-card" key={e.key}><div className="docs-record-head">{recordIdentity(e)}{recordStatus(e)}</div><dl className="docs-record-metrics"><div><dt>Period</dt><dd>{periodName(e.record.academicPeriodId)}</dd></div><div><dt>Created by</dt><dd>{authorName(e.record)}</dd></div><div><dt>Created</dt><dd>{dateLabel(e.record.createdAt)}</dd></div></dl>{recordActions(e)}</article>)}</div>)}
   {!visible.length&&<WorkspacePickerEmpty>{documentGroupDenied(scope,group)?"Access to this subject changed. Refresh after access is restored.":handover?"No documents from other staff.":documentStatus==="archived"?"No archived documents.":`No ${type.label.toLowerCase()} found.`}</WorkspacePickerEmpty>}</>:<WorkspacePickerEmpty>Choose a class subject.</WorkspacePickerEmpty>}
  </div>
  </>}
  {pageOpen&&edit&&!editAllowed&&<section className="docs-editor-page"><p className="docs-message" role="status">This class subject is no longer available. Local drafts are retained, but access is required to open them.</p><button type="button" onClick={finishClose}>← Documents</button></section>}
  {modal==="edit"&&edit&&editAllowed&&<section className="docs-editor-page" aria-label="Document editor">
   <AuthoringRibbonProvider key={edit.draftKey} initial={edit.fields.questionSet||edit.fields.lessonPlan||edit.group.kind==="material"?"content":"home"} suspended={false} paperLayout={edit.fields.pageLayout??legacyPageLayout(edit.fields.questionSet?.layout??{paperSize:"A4",template:edit.group.kind==="test"?"classic_formal":"modern_clean",pageNumbers:true})} paperHeading={!paperArt.art?.fullPage?paperNode:undefined} paperCover={paperArt.art?.fullPage?paperNode:undefined} paperFooter={footerNode} hasPublication={!!paperArt.art} paperRunningHeader={currentLayout.header==="none"?undefined:[brandInfo.school,brandInfo.branch,currentLayout.header==="school_title"?edit.fields.title:""].filter(Boolean).join(" · ")} paperWatermark={edit.fields.pageLayout?.showWatermark===true?(branding.watermark??branding.logo)?.data:undefined}>
   <form className="docs-editor-form" onSubmit={e=>{e.preventDefault();void save();}} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="s"){e.preventDefault();if(!saving&&!fileBusy)void save();}}}>
    <header className="docs-editor-bar">
     <div className="author-titlebar">
      <button type="button" className="docs-back" disabled={saving||closing||fileBusy} onClick={close} aria-label="Back to documents">← Documents</button>
      <div className="docs-editor-heading"><strong>{edit.fields.title.trim()||"Untitled "+kinds.find(k=>k.kind===edit.group.kind)!.singular}</strong><small>{[classes.find(c=>c[0]===edit.group.classId)?.[1],pairs.find(p=>p.classId===edit.group.classId&&p.subjectId===edit.group.subjectId)?.subjectName,periodName(edit.fields.academicPeriodId)].filter(Boolean).join(" · ")}</small></div>
      <small className="docs-editor-status" role="status">{saving?"Saving…":closing?"Preserving draft…":draftNotice||"Local authoring"}</small>
      <button type="submit" className="docs-primary" disabled={saving||closing||fileBusy||pasteReviewOpen}>{saving?"Saving…":"Save"}</button>
     </div>
     <AuthoringRibbon kind={edit.group.kind} disabled={saving||closing||fileBusy} collapseOnMobile={!edit.fields.questionSet&&!edit.fields.lessonPlan&&edit.group.kind!=="material"}/>
     <RibbonSlot tab="file" label="Document">
      <button type="button" aria-expanded={propertiesOpen} aria-controls="docs-editor-properties" disabled={pasteReviewOpen} onClick={()=>toggleEditorPanel("details")}>Details</button>
      {edit.existing&&<button type="button" disabled={pasteReviewOpen||saving||closing||fileBusy} onClick={()=>void save(true)}>Save as copy</button>}
     </RibbonSlot>
     <RibbonSlot tab="file" label="Export">
      <button type="button" onClick={()=>exportCurrent("word")}>Word (.docx)</button><button type="button" onClick={()=>exportCurrent("pdf")}>Print / PDF</button><button type="button" onClick={()=>exportCurrent("text")}>Text (.txt)</button>
      <button type="button" aria-expanded={exportsOpen} aria-controls="docs-editor-downloads" onClick={()=>toggleEditorPanel("downloads")}>More downloads</button>
     </RibbonSlot>
     <RibbonSlot tab="home" label="Document"><button type="button" aria-expanded={propertiesOpen} aria-controls="docs-editor-properties" disabled={pasteReviewOpen} onClick={()=>toggleEditorPanel("details")}>Details</button></RibbonSlot>
     {!edit.fields.questionSet&&["test","question_bank"].includes(edit.group.kind)&&<RibbonSlot tab="content" label="Questions"><button type="button" onClick={useStructuredTest}>Organize as questions</button><button type="button" onClick={()=>{useStructuredTest();setStarterRequested(true);}}>Question templates</button></RibbonSlot>}
     {!edit.fields.lessonPlan&&edit.group.kind==="lesson_note"&&<RibbonSlot tab="content" label="Lesson"><button type="button" onClick={useStructuredLesson}>Organize as lesson plan</button></RibbonSlot>}
     <RibbonSlot tab="layout" label="Page setup"><button type="button" aria-expanded={layoutOpen} onClick={()=>openLayoutField("all")}>Page layout</button>{([["margins","Margins"],["size","Size"],["orientation","Orientation"],["columns","Columns"],["header","Running header"],["footer","Footer text"],["numbers","Page numbers"],["colour","Paper colour"],["watermark","Watermark"]] as const).map(([field,label])=><button type="button" key={field} onClick={()=>openLayoutField(field)}>{label}</button>)}{edit.group.kind!=="material"&&<><button type="button" onClick={()=>openPublication()}>Header / cover</button><button type="button" onClick={()=>openPublication("footerPublication")}>Footer</button></>}</RibbonSlot>
     {edit.group.kind!=="material"&&<RibbonSlot tab="insert" label="Paper design"><button type="button" onClick={()=>openPublication()}>{edit.group.kind==="test"?"Examination format":"Header / cover"}</button><button type="button" onClick={()=>openPublication("footerPublication")}>Footer</button>{paperArt.design&&<button type="button" onClick={()=>editPublication("publication")}>Edit format</button>}{footerArt.design&&<button type="button" onClick={()=>editPublication("footerPublication")}>Edit footer</button>}</RibbonSlot>}
     {edit.group.kind==="test"&&<RibbonSlot tab="file" label="Examination"><button type="button" disabled={pasteReviewOpen} onClick={()=>openPublication()}>Examination format</button></RibbonSlot>}
     <RibbonSlot tab="view" label="Preview">{edit.group.kind==="test"&&<button type="button" disabled={pasteReviewOpen} onClick={()=>openPublication()}>Examination format</button>}<button type="button" onClick={()=>exportCurrent("preview")}>Print layout</button><button type="button" onClick={()=>exportCurrent("pdf")}>Print / PDF</button></RibbonSlot>
     {edit.fields.questionSet&&<RibbonSlot tab="review" label="Teacher copy"><button type="button" onClick={()=>exportCurrent("preview",edit,"key")}>Preview marking scheme</button><button type="button" onClick={()=>exportCurrent("word",edit,"key")}>Marking scheme (.docx)</button><button type="button" aria-expanded={exportsOpen} onClick={()=>toggleEditorPanel("downloads")}>Versions &amp; downloads</button></RibbonSlot>}
     {message&&<div className="docs-message docs-editor-feedback" role="status">{message}{edit.existing&&canCreateDocument(scope,edit.group,relations)&&/changed|elsewhere|copy|resolve/i.test(message)&&<button type="button" disabled={saving||fileBusy} onClick={()=>void save(true)}>Save as copy</button>}{draftCloseFailed&&<button type="button" disabled={saving||closing} onClick={()=>{if(window.confirm("Leave without saving the latest changes? Previously saved drafts and school records will be retained."))finishClose();}}>Leave without saving</button>}<button type="button" aria-label="Dismiss message" onClick={()=>setMessage("")}>×</button></div>}
    </header>
    <fieldset className="docs-edit-fields" disabled={saving||closing}>
     {propertiesOpen&&!pasteReviewOpen&&<AuthoringDialog id="docs-editor-properties" title="Document details" onClose={()=>setPropertiesOpen(false)}><section className="docs-editor-properties">
    <div className="docs-form-grid"><label>Title<input required maxLength={160} value={edit.fields.title} onChange={e=>setEdit({...edit,fields:{...edit.fields,title:e.target.value}})}/></label><label>Class<select value={edit.group.classId} disabled={!!edit.existing} onChange={e=>{const id=e.target.value;setEdit({...edit,group:{...edit.group,classId:id,subjectId:activePairs.find(p=>p.classId===id)?.subjectId??""}});}}>{classes.filter(([id])=>edit.existing?id===edit.group.classId:activePairs.some(p=>p.classId===id)).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label>Subject<select value={edit.group.subjectId} disabled={!!edit.existing} onChange={e=>setEdit({...edit,group:{...edit.group,subjectId:e.target.value}})}>{pairs.filter(p=>p.classId===edit.group.classId&&(!edit.existing||p.subjectId===edit.group.subjectId)).map(p=><option key={p.subjectId} value={p.subjectId}>{p.subjectName}</option>)}</select></label>
    <label>Academic period<select value={edit.fields.academicPeriodId} onChange={e=>setEdit({...edit,fields:{...edit.fields,academicPeriodId:e.target.value}})}><option value="">Any period</option>{edit.fields.academicPeriodId&&!periods.some(p=>p.id===edit.fields.academicPeriodId)&&<option value={edit.fields.academicPeriodId}>Previous period (retained)</option>}{periods.map(p=><option key={String(p.id)} value={String(p.id)}>{periodName(String(p.id))}</option>)}</select></label>
    {edit.group.kind==="test"&&<label>Test type<select value={edit.fields.category} onChange={e=>setEdit({...edit,fields:{...edit.fields,category:e.target.value}})}>{TEST_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>}</div>
    {edit.existing&&<div className="docs-authorship"><span>Created by <strong>{authorName(edit.existing)}</strong> · {dateLabel(edit.existing.createdAt)}</span><span>Last edited by <strong>{editorName(edit.existing)}</strong> · {dateLabel(edit.existing.updatedAt)}</span></div>}
    {["test","question_bank"].includes(edit.group.kind)&&!edit.fields.questionSet&&<div className="docs-actions docs-mode"><button type="button" onClick={()=>{useStructuredTest();setPropertiesOpen(false);}}>Organize as questions</button></div>}
    {["test","question_bank"].includes(edit.group.kind)&&edit.fields.questionSet&&!edit.existing&&questionCount(edit.fields.questionSet)===0&&<div className="docs-actions docs-mode"><button type="button" onClick={useFreeformTest}>Use freeform editor</button></div>}
    {edit.group.kind==="lesson_note"&&!edit.fields.lessonPlan&&<div className="docs-actions docs-mode"><button type="button" onClick={useStructuredLesson}>Organize as lesson plan</button></div>}
    {edit.group.kind==="lesson_note"&&edit.fields.lessonPlan&&!edit.existing&&!lessonHasWork(edit.fields.lessonPlan)&&<div className="docs-actions docs-mode"><button type="button" onClick={useFreeformLesson}>Use freeform editor</button></div>}
    {edit.draftKey?.startsWith("copy:")&&<p className="docs-muted">Choose the destination class, subject and academic period. The original document is unchanged.</p>}
     </section></AuthoringDialog>}
     {layoutOpen&&<AuthoringDialog title="Page layout" onClose={()=>setLayoutOpen(false)}><PageLayoutEditor focusSection={layoutFocus} key={edit.draftKey} value={edit.fields.pageLayout??legacyPageLayout(edit.fields.questionSet?.layout??{paperSize:"A4",template:edit.group.kind==="test"?"classic_formal":"modern_clean",pageNumbers:true})} structured={!!(edit.fields.questionSet||edit.fields.lessonPlan||edit.group.kind==="material")} defaults={edit.fields.questionSet||edit.fields.lessonPlan||edit.group.kind==="material"?legacyPageLayout(edit.fields.questionSet?.layout):DEFAULT_PAGE_LAYOUT} sectionColumns={[edit.fields.richContent,...(edit.fields.questionSet?.sections.flatMap(s=>s.questions.map(q=>q.prompt))??[]),...(edit.fields.lessonPlan?.sections.map(s=>s.content)??[])].flatMap(d=>d?.blocks.flatMap(b=>b.type==="layout_break"&&b.kind==="section"?[b.columns]:[])??[])  .concat(edit.fields.questionSet?.sections.flatMap(s=>s.bodyLayout?[s.bodyLayout.columns]:[])??[]) as ColumnCount[]} onChange={pageLayout=>setEdit(current=>current?{...current,fields:{...current.fields,pageLayout}}:current)} onClose={()=>setLayoutOpen(false)}/></AuthoringDialog>}
     {exportsOpen&&<AuthoringDialog id="docs-editor-downloads" title="Document downloads" onClose={()=>setExportsOpen(false)}><section className="docs-editor-downloads">{exportActions()}</section></AuthoringDialog>}
    {recovery&&!pasteReviewOpen&&<div className="docs-actions docs-draft-recovery"><span>Another local draft is available.</span><button type="button" onClick={restoreDraftCopy}>Open as copy</button><button type="button" onClick={()=>void discardRecovery()}>Discard local draft</button></div>}
     <div className="docs-editor-canvas">
    {edit.group.kind==="material"&&<MaterialDetailsEditor key={edit.draftKey} value={edit.fields.materialInfo??emptyMaterialInfo()} url={edit.fields.url} busy={fileBusy||saving}
      onChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,materialInfo:value}}:current)}
      onUrlChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,url:value}}:current)}
      onAttach={file=>void attachFile(file)}
      onDownload={edit.existing?.materialInfo?.attachment&&sameMaterialFile(edit.fields.materialInfo?.attachment,edit.existing.materialInfo.attachment)?()=>void downloadOriginal(edit.existing!):undefined}/>}
    {edit.fields.lessonPlan?<LessonPlanEditor key={edit.draftKey} reuseContext={{scope,group:edit.group,relations,currentDocumentId:edit.existing?.id}} title={edit.fields.title} value={edit.fields.lessonPlan}
      onTitleChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,title:value}}:current)}
      onChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,richContent:undefined,body:lessonPlanPlainText(value),lessonPlan:value}}:current)}/>:edit.fields.questionSet?<QuestionPaperEditor key={edit.draftKey} school={brandInfo.school} branch={brandInfo.branch} branding={branding} scope={scope} group={edit.group} relations={relations} currentDocumentId={edit.existing?.id} periodId={edit.fields.academicPeriodId} periodLabel={periodName(edit.fields.academicPeriodId)} requestStarter={starterRequested} onStarterOpened={()=>setStarterRequested(false)} pageLayoutOverride={!!edit.fields.pageLayout} title={edit.fields.title} value={edit.fields.questionSet} onPasteReviewChange={setPasteReviewOpen}
      onTitleChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,title:value}}:current)}
      onChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,richContent:undefined,body:questionSetPlainText(value),questionSet:value}}:current)}/>:<RichDocumentEditor key={edit.draftKey} plainPaper={edit.group.kind!=="material"&&edit.fields.pageLayout?.firstPageHeading===false} reuseContext={{scope,group:edit.group,relations,currentDocumentId:edit.existing?.id}} title={edit.fields.title} body={edit.fields.body} content={edit.fields.richContent}
      bodyLabel={edit.group.kind==="test"||edit.group.kind==="question_bank"?"Questions":edit.group.kind==="lesson_note"?"Lesson notes":"Description"}
      onTitleChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,title:value}}:current)}
      onContentChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,body:richPlainText(value),richContent:value}}:current)}/>}
    {edit.group.kind==="material"&&safeResourceUrl(edit.fields.url)&&<a href={safeResourceUrl(edit.fields.url)} target="_blank" rel="noopener noreferrer">Open resource</a>}
     </div>
    </fieldset>
   </form>
   </AuthoringRibbonProvider>
  </section>}
  {modal==="export"&&edit&&editAllowed&&<section className="docs-editor-page docs-reader-page" aria-label="Document downloads">
   <header className="docs-reader-bar"><button type="button" className="docs-back" onClick={close}>← Documents</button><div className="docs-editor-heading"><strong>{edit.fields.title}</strong><small>{kinds.find(k=>k.kind===edit.group.kind)!.label}</small></div><button type="button" onClick={()=>exportCurrent("preview")}>Preview</button></header>
   {message&&<p className="docs-message" role="status">{message}</p>}
   <div className="docs-editor-canvas">{mediaPreview&&mediaPreview.documentId===edit.existing?.id&&<div className="docs-media-preview">{mediaPreview.mimeType.startsWith("image/")?<img src={mediaPreview.url} alt={edit.fields.title}/>:mediaPreview.mimeType.startsWith("video/")?<video src={mediaPreview.url} controls playsInline preload="metadata"/>:<audio src={mediaPreview.url} controls preload="metadata"/>}</div>}{edit.existing&&canPreviewMedia(edit.existing)&&!mediaPreview&&<button type="button" disabled={fileBusy} onClick={()=>void viewMedia(edit.existing!)}>{fileBusy?"Preparing media…":"Preview media"}</button>}{edit.existing?.materialInfo?.attachment&&<button type="button" disabled={fileBusy} onClick={()=>void downloadOriginal(edit.existing!)}>Download original file</button>}{exportActions()}</div>
  </section>}
  {printPreview&&editAllowed&&<DocumentPrintPreview source={printPreview} onClose={()=>setPrintPreview(null)}/>}
  {designEdit&&edit&&editAllowed&&publicationSource&&<DocumentTemplateDesigner scope={{schoolId:scope.schoolId,branchId:scope.branchId}} mode={{initial:designEdit.initial,selected:designEdit.selected,source:publicationSource,fields:publicationFields(publicationSource,currentLayout[designEdit.target]??DEFAULT_EXAM_PUBLICATION),onClose:()=>setDesignEdit(null),onApply:design=>{const previous=currentLayout[designEdit.target]??DEFAULT_EXAM_PUBLICATION;return applyPublication(designEdit.target,{...previous,format:"custom",templateId:design.id,templateRevision:"document",design});}}}/>}
  {publicationOpen&&pageOpen&&editAllowed&&edit&&publicationSource&&<AuthoringDialog title={publicationTarget==="footerPublication"?"Footer design":edit.group.kind==="test"?"Examination format":"Header / cover"} onClose={()=>setPublicationOpen(false)}><ExamPublicationDialog target={publicationTarget} documentKind={edit.group.kind} scope={{schoolId:scope.schoolId,branchId:scope.branchId}} cacheScope={scopeKey(scope)} source={publicationSource} initial={edit.fields.pageLayout?.[publicationTarget]??DEFAULT_EXAM_PUBLICATION} canApply={modal==="edit"} onApply={usePublication} onExport={(format,config)=>exportCurrent(format,edit,"student",config)}/></AuthoringDialog>}
  {modal&&!pageOpen&&<BranchViewportPortal themeSourceClass=".docs-workspace" onEscape={close}><div className="ba-modal-backdrop" onClick={close}><section className="ba-modal docs-modal" role="dialog" aria-modal="true" aria-label={modal==="filter"?"Filters":modal==="print"?"Print documents":modal==="drafts"?"Local drafts":modal==="record"?"Document actions":"More"} onClick={e=>e.stopPropagation()}>
   <header className="ba-modal-head docs-modal-head"><h2>{modal==="filter"?"Filters":modal==="print"?"Print documents":modal==="drafts"?"Local drafts":modal==="record"?"Document actions":"More"}</h2><button className="ba-modal-close" aria-label="Close" type="button" onClick={close}>×</button></header>
   {message&&<p className="docs-message" role="status">{message}</p>}
   {modal==="drafts"&&<div className="docs-print-list">{visibleDrafts.map(d=><article key={d.key} className="docs-draft-card"><strong>{d.fields.title.trim()||"Untitled draft"}</strong><small className="docs-muted">{new Date(d.updatedAt).toLocaleString()}</small><div className="docs-actions"><button type="button" onClick={()=>resumeDraft(d)}>Resume</button><button type="button" onClick={()=>void discardDraft(d)}>Discard draft</button></div></article>)}{!visibleDrafts.length&&<p className="docs-muted">No local drafts.</p>}</div>}
   {modal==="print"&&<div className="docs-print-list">{visible.filter(e=>!e.record.isDeleted).map(e=><button type="button" key={e.key} onClick={()=>printRecord(e.record)}>{e.record.title} · Print / PDF</button>)}</div>}
   {modal==="filter"&&<div><label>Search<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Academic period<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="">All periods</option>{periods.map(p=><option key={String(p.id)} value={String(p.id)}>{periodName(String(p.id))}</option>)}</select></label>{kind==="material"&&<label>Resource type<select value={materialType} onChange={e=>setMaterialType(e.target.value as MaterialType|"")}><option value="">All types</option>{MATERIAL_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>}{kind==="lesson_note"&&<label>Week<select value={week} onChange={e=>setWeek(e.target.value)}><option value="">All weeks</option>{Array.from({length:53},(_,i)=><option key={i+1} value={i+1}>Week {i+1}</option>)}</select></label>}<label>Created by<select value={authorFilter} onChange={e=>setAuthorFilter(e.target.value as DocumentAuthorFilter)}><option value="all">All staff</option><option value="mine">Me</option><option value="others">Other staff</option></select></label><label>Document status<select value={documentStatus} onChange={e=>setDocumentStatus(e.target.value as DocumentStatusFilter)}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All documents</option></select></label><footer className="docs-actions"><button type="button" onClick={()=>{setSearch("");setPeriod("");setWeek("");setMaterialType("");setDocumentStatus("active");setAuthorFilter("all");}}>Clear</button><button type="button" className="docs-primary" onClick={close}>Done</button></footer></div>}
   {modal==="record"&&<div className="docs-menu-list">{menuEntry?<>
    <strong className="docs-menu-title">{menuEntry.record.title}</strong>
    {menuEntry.issue?<><small role="status">{menuEntry.issue}</small><button type="button" disabled={!!working} onClick={()=>void resolve(menuEntry,true)}>Keep a copy</button><button type="button" disabled={!!working} onClick={()=>void resolve(menuEntry,false)}>Use school version</button>{!menuEntry.record.isDeleted&&<button type="button" onClick={()=>openExport(menuEntry.record)}>Download local copy</button>}</>:<>
     <button type="button" onClick={()=>open(menuEntry.record)}>Edit</button>
     <button type="button" disabled={fileBusy} onClick={()=>void duplicate(menuEntry.record)}>{menuEntry.record.kind==="lesson_note"||menuEntry.record.kind==="material"?"Reuse":"Duplicate"}</button>
     {menuEntry.record.materialInfo?.attachment&&<button type="button" disabled={fileBusy} onClick={()=>void downloadOriginal(menuEntry.record)}>Download original</button>}
     {canPreviewMedia(menuEntry.record)&&<button type="button" disabled={fileBusy} onClick={()=>void viewMedia(menuEntry.record)}>Preview media</button>}
     {menuEntry.record.kind==="material"&&safeResourceUrl(menuEntry.record.url)&&<a className="docs-link-button" href={safeResourceUrl(menuEntry.record.url)} target="_blank" rel="noopener noreferrer">Open link ↗</a>}
     <button type="button" onClick={()=>openExport(menuEntry.record)}>{menuEntry.record.kind==="material"?"Export notes":"Download"}</button>
     <button type="button" onClick={()=>{setModal(null);void change(menuEntry.record,"save",{...documentFields(menuEntry.record),archived:!menuEntry.record.archived});}}>{menuEntry.record.archived?"Restore":"Archive"}</button>
     <button type="button" className="docs-danger" onClick={()=>{setModal(null);void change(menuEntry.record,"delete");}}>Delete</button>
    </>}
   </>:<small>Document unavailable.</small>}</div>}
   {modal==="more"&&<div className="docs-menu-list">{group&&<><button type="button" onClick={()=>{setViewOverride(view==="table"?"cards":"table");setModal(null);}}>{view==="table"?"Card View":"Table View"}</button><button type="button" onClick={()=>setModal("drafts")}>Drafts{visibleDrafts.length?" ("+visibleDrafts.length+")":""}</button><button type="button" aria-pressed={handover} onClick={()=>{toggleHandover();setModal(null);}}>{handover?"Show active documents":"Handover"}</button></>}{group&&<button type="button" disabled={!visible.some(e=>!e.record.isDeleted&&!e.issue)} onClick={exportHandoverRegister}>Download handover register (.docx)</button>}<button type="button" onClick={()=>{close();void refresh();}} disabled={!group||refreshing}>Refresh documents</button><button type="button" onClick={close}>Close</button></div>}
  </section></div></BranchViewportPortal>}
 </div></DocumentRegionContext.Provider>;
}
const css=`
/* Authoring pages use the existing role shell scroll container; no fixed
   modal, viewport backdrop, nested form scroller or maximum page width. */
.docs-editor-page{box-sizing:border-box;min-width:0;width:100%;padding:0 0 calc(10px + var(--wak-dock-inset,0px));color:var(--text,#172033)}
.docs-editor-form{min-width:0;margin:0}
.docs-editor-bar{position:sticky;top:0;z-index:25;display:flex;flex-wrap:wrap;align-items:center;gap:9px;padding:7px 8px;margin:0 0 8px;min-width:0;background:var(--surface,#fff);border-bottom:1px solid var(--border,#d4dae3)}
.docs-editor-heading{flex:1;min-width:0;display:grid;gap:3px}
.docs-editor-heading strong,.docs-editor-heading small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.docs-editor-heading strong{font-size:14px}.docs-editor-heading small,.docs-editor-status{font-size:11px;color:var(--muted,#64748b)}
.docs-editor-status{max-width:190px;overflow-wrap:anywhere}
.docs-editor-tools{display:flex;gap:4px;align-items:center;flex:none}.docs-editor-bar button{white-space:nowrap}
.docs-editor-properties,.docs-editor-downloads{box-sizing:border-box;padding:10px 12px;margin:0 0 8px;background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:8px;min-width:0}
.docs-editor-properties .docs-form-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
.docs-editor-properties label{margin-bottom:6px}
.docs-editor-properties .docs-authorship{margin-bottom:0}
.docs-editor-downloads .docs-export-actions{margin:0;padding:0;border:0}
.docs-editor-canvas{box-sizing:border-box;min-width:0;min-height:48vh;background:var(--surface,#fff);padding:14px;border:1px solid var(--border,#d4dae3);border-radius:8px}
.docs-editor-page :is(input,select,textarea){color:var(--text,#172033);background:var(--surface,#fff)}
.docs-editor-page .rich-toolbar{position:static}
.docs-editor-page .docs-save-footer{margin-top:8px;padding-inline:8px}
.docs-editor-page .docs-message{margin:0 0 8px}.docs-editor-bar .docs-editor-feedback{flex:1 0 100%;box-sizing:border-box;order:5;margin:0;min-width:0;overflow-wrap:anywhere;gap:6px}.docs-editor-feedback button{flex:none}
.docs-editor-page .wak-editor :is(input,textarea){scroll-margin-block-start:88px}
@media(min-width:821px){.docs-editor-page .question-layout,.docs-editor-page .lesson-layout{grid-template-columns:minmax(170px,220px) minmax(0,1fr)}}
@media(max-width:900px){.docs-editor-bar{flex-wrap:wrap;gap:5px}.docs-editor-status{order:3;max-width:none;flex:1}.docs-editor-properties .docs-form-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){
 .docs-editor-bar{padding:5px 3px;margin-bottom:5px;gap:4px}
 .docs-editor-bar .docs-back{padding-inline:6px;max-width:114px}
 .docs-editor-heading{flex:1 1 0}.docs-editor-heading strong{font-size:12px}.docs-editor-heading small{font-size:10px}
 .docs-editor-tools{width:100%;justify-content:flex-end;order:2;flex-wrap:wrap}.docs-editor-tools button{flex:1 1 auto;min-width:0;padding:6px 4px;min-height:37px}
 .docs-editor-status:empty{display:none}.docs-editor-status{font-size:10px}
 .docs-editor-canvas{padding:8px 5px;border-radius:5px}.docs-editor-properties,.docs-editor-downloads{padding:7px}
 .docs-editor-properties .docs-form-grid{grid-template-columns:1fr 1fr;gap:5px}
 .docs-editor-page .docs-save-footer button{min-height:40px}
 .docs-editor-page .wak-editor :is(input,textarea){scroll-margin-block-start:102px}
}
@media print{.docs-editor-bar,.docs-editor-page .docs-save-footer{display:none!important}}

.docs-workspace{width:100%;max-width:none;min-width:0;margin:0;padding:0;box-sizing:border-box;color:var(--text,#172033)}
.docs-workspace button,.docs-modal button{font:inherit;font-size:12px;font-weight:700;cursor:pointer;color:var(--text,#172033);background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:9px;padding:8px 12px}
.docs-workspace button:disabled,.docs-modal button:disabled{opacity:.55;cursor:default}
/* Match Branch Admin + Teacher Reports/Finance contextual subtabs. Their
   workspace-local CSS isn't mounted here, so keep geometry and tokens scoped. */
.docs-browser{padding:5px;min-width:0}
.docs-tabs{display:flex;align-items:center;gap:6px;flex-wrap:nowrap;min-width:0;width:100%;margin:0;padding:4px 0 5px;position:sticky;top:0;z-index:22;background:var(--eds-shell-bg,var(--bg,var(--surface,#fff)));border-bottom:1px solid var(--border,rgba(15,23,42,.10));backdrop-filter:blur(12px)}
.docs-subtab-list{display:flex;flex:1 1 auto;min-width:0;gap:4px;overflow-x:auto;scrollbar-width:thin;overscroll-behavior-x:contain;white-space:nowrap}
.docs-workspace .docs-subtab-list button{box-sizing:border-box;flex:0 0 auto;min-height:31px;border-radius:7px;padding:4px 9px;border:1px solid var(--border,rgba(0,0,0,.14));background:var(--surface,#fff);color:var(--text,#111827);font:inherit;font-size:11px;font-weight:700;white-space:nowrap}
.docs-workspace .docs-subtab-list button.is-active{border-color:var(--primary-color,#2563eb);background:color-mix(in srgb,var(--primary-color,#2563eb) 10%,var(--surface,#fff))}
.docs-workspace .docs-subtab-list button:focus-visible{outline:2px solid var(--primary-color,#2563eb);outline-offset:2px}
.docs-filters button.docs-active{color:var(--text,#172033);border-color:var(--primary-color,#8a38cb);background:color-mix(in srgb,var(--primary-color,#8a38cb) 12%,var(--surface,#fff))}
@media(max-width:640px){.docs-tabs{flex-direction:column;align-items:stretch;gap:5px;padding-bottom:5px}.docs-subtab-list{width:100%;min-width:0;flex:0 0 auto;overflow-x:auto;padding-bottom:1px}}
@media print{.docs-tabs{display:none!important}}
.docs-mode{margin-bottom:8px;justify-content:flex-start}
.docs-answer-exports{display:flex;flex-wrap:wrap;gap:5px;align-items:center;width:100%;padding-top:7px;margin-top:5px;border-top:1px solid var(--border,#d4dae3);font-size:12px}
/* Documents catalogue: Students V5/V9 table and Fee Tracking mixed-surface
   record cards. Keep these scoped because the sibling modules are unmounted. */
.docs-browser{--docs-record-accent:var(--ba-primary,var(--primary-color,#2563eb))}
.docs-record-card,.docs-record-table-wrap{
 background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 93%,var(--text,#182235) 7%);
 border:1px solid color-mix(in srgb,var(--border,#d4dae3) 85%,var(--text,#182235) 15%);
 border-radius:13px;box-shadow:none;box-sizing:border-box;
}
.docs-record-table-wrap{width:100%;min-width:0;margin-top:2px;padding:4px;overflow:visible}
.docs-record-table-scroll{box-sizing:border-box;width:100%;max-width:100%;min-width:0;overflow:auto;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;border:1px solid var(--border,rgba(0,0,0,.08));border-radius:10px}
.docs-record-table{width:100%;min-width:770px;margin:0;border-collapse:collapse;font-size:13px;color:var(--text,#182235);text-align:left;background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 95%,var(--text,#182235) 5%)}
.docs-record-table th,.docs-record-table td{padding:9px 10px;border-bottom:1px solid var(--border,#d9e0e9);text-align:left;vertical-align:middle;overflow-wrap:anywhere}
.docs-record-table thead th{position:sticky;top:0;z-index:2;background:color-mix(in srgb,var(--docs-record-accent) 9%,var(--table-head,var(--card-bg,var(--surface,#fff))));color:var(--text,#182235);font-size:11px;font-weight:1000;text-transform:uppercase;letter-spacing:.07em}
.docs-record-table tbody tr:nth-child(even){background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 89%,var(--text,#182235) 11%)}
.docs-record-table td{background:transparent}
.docs-record-table tbody tr:last-child td{border-bottom:0}
.docs-record-table td:first-child{width:34%;min-width:205px}.docs-record-table td:last-child{white-space:nowrap;width:1%}
.docs-grid.docs-record-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-top:2px;align-items:stretch}
.docs-record-card{display:flex;flex-direction:column;gap:8px;min-width:0;padding:12px;color:var(--text,#182235)}
.docs-record-head{display:flex;align-items:center;gap:9px;flex-wrap:wrap;min-width:0}
.docs-record-head .docs-record-open{flex:1 1 145px}
.docs-workspace .docs-record-open{width:100%;display:flex;align-items:center;gap:9px;text-align:left;border:0;background:transparent;padding:0;min-width:0;box-shadow:none}
.docs-record-open:focus-visible,.docs-record-actions button:focus-visible,.docs-record-table-scroll:focus-visible{outline:2px solid var(--docs-record-accent);outline-offset:-2px}
.docs-record-icon{width:36px;height:36px;flex:0 0 36px;display:grid;place-items:center;border-radius:11px;border:1px solid color-mix(in srgb,var(--docs-record-accent) 28%,var(--border,#d4dae3));background:color-mix(in srgb,var(--docs-record-accent) 12%,var(--card-bg,var(--surface,#fff)));font-size:18px;box-sizing:border-box;overflow:hidden}
.docs-record-table .docs-record-icon{width:32px;height:32px;flex-basis:32px;border-radius:12px;font-size:16px}
.docs-record-name{display:flex;flex-direction:column;gap:3px;min-width:0}
.docs-record-open .docs-record-name strong{display:block;font-size:13px;font-weight:850;line-height:1.25;overflow-wrap:anywhere}
.docs-record-name small{font-size:11px;font-weight:400;color:var(--muted,#64748b);overflow-wrap:anywhere}
.docs-record-status{--docs-status-color:#94a3b8;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;font-size:10px;font-weight:800;color:var(--muted,#64748b)}
.docs-record-status.synced{--docs-status-color:#16a34a}.docs-record-status.pending{--docs-status-color:#d97706}.docs-record-status.needs-attention{--docs-status-color:#ef4444}
.docs-record-status i{display:block;width:8px;height:8px;border-radius:50%;background:var(--docs-status-color);flex:none}
.docs-record-table .docs-record-status{box-sizing:border-box;min-height:24px;padding:3px 8px;border-radius:999px;background:color-mix(in srgb,var(--docs-status-color) 14%,transparent);color:color-mix(in srgb,var(--docs-status-color) 43%,var(--text,#182235));font-weight:950}
.docs-record-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:0}
.docs-record-metrics div{min-width:0;display:grid;gap:3px;align-content:start}
.docs-record-metrics dt{font-size:10px;color:var(--muted,#64748b)}
.docs-record-metrics dd{margin:0;font-size:12px;font-weight:750;line-height:1.3;overflow-wrap:anywhere}
.docs-record-actions{display:flex;align-items:center;gap:6px;justify-content:flex-end}
.docs-record-card .docs-record-actions{margin-top:auto}
.docs-record-card .docs-record-actions>button.docs-record-primary{flex:1 1 auto}
.docs-workspace .docs-record-actions button{padding:0 10px;font-size:11px;font-weight:850;min-height:34px;border-radius:8px;white-space:nowrap;box-shadow:none}
.docs-workspace .docs-record-actions .docs-record-primary{background:var(--docs-record-accent);border-color:var(--docs-record-accent);color:var(--ba-primary-text,#fff)}
@supports(color:contrast-color(red)){.docs-workspace .docs-record-actions .docs-record-primary{color:contrast-color(var(--docs-record-accent))}}
.docs-workspace .docs-record-table .docs-record-actions button{border-radius:999px;font-weight:950}
.docs-workspace .docs-record-actions .docs-record-more{font-size:18px;line-height:1;min-width:35px;padding:4px 8px}
.docs-record-actions button:not(:disabled):hover{filter:brightness(.96)}
@media(prefers-reduced-motion:reduce){.docs-record-actions button{transition:none}}
.docs-menu-list{display:grid;gap:7px;min-width:0}.docs-menu-list button,.docs-menu-list a{text-align:left;width:100%;box-sizing:border-box}.docs-menu-title{overflow-wrap:anywhere;font-size:13px}
.docs-modal :is(input,select,textarea){background:var(--surface,#fff);color:var(--text,#172033)}
@media(max-width:1050px){.docs-grid.docs-record-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:899px),(max-width:1100px) and (any-pointer:coarse) and (max-height:600px){.docs-grid.docs-record-grid{grid-template-columns:minmax(0,1fr)!important}.docs-workspace .docs-record-actions button{min-height:40px}.docs-grid.docs-record-grid{gap:7px}.docs-record-card{padding:11px}}

.docs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(330px,100%),1fr));gap:10px}
.docs-workspace .docs-card{min-width:0;min-height:112px;display:flex;align-items:center;text-align:left;gap:12px;border:1px solid var(--border,#ccd1d8);border-radius:14px;padding:16px;background:var(--card-bg,var(--surface-2,var(--surface,#fff)));color:var(--text,#172033)}
.docs-card strong,.docs-record-open strong{font-size:14px;overflow-wrap:anywhere;display:block}
.docs-card small{display:block;font-weight:400;color:var(--muted,#64748b);margin-top:4px;font-size:12px}
.docs-icon{font-size:22px;flex:0 0 40px;text-align:center}
.docs-arrow{margin-left:auto;font-size:19px;color:var(--muted,#64748b)}
.docs-workspace .docs-record{display:flex;flex-direction:column;align-items:stretch;min-height:105px;padding:11px}

.docs-actions{display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;align-items:center}
.docs-actions button{min-height:32px}
.docs-link-button{display:inline-flex;box-sizing:border-box;align-items:center;min-height:32px;padding:8px 12px;text-decoration:none;color:var(--text,#172033);font-size:12px;font-weight:700;background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:9px}.docs-material-caption,.docs-author{overflow-wrap:anywhere}.docs-authorship{display:grid;gap:5px;font-size:12px;color:var(--muted,#64748b);border:1px solid var(--border,#d4dae3);padding:9px;border-radius:9px;margin-bottom:8px;overflow-wrap:anywhere}.docs-media-preview{margin:12px 0}.docs-media-preview img,.docs-media-preview video{display:block;max-width:100%;max-height:50vh;object-fit:contain;margin:auto;border-radius:8px}.docs-media-preview audio{width:100%}
.docs-workspace .docs-danger,.docs-modal .docs-danger{color:#d73540}
.docs-muted{color:var(--muted,#64748b);font-size:12px}
.docs-filters{justify-content:space-between;color:var(--muted,#64748b)}
.docs-message{background:color-mix(in srgb,var(--primary-color,#8a38cb) 9%,var(--surface,#fff));border:1px solid var(--border,#ddd);border-radius:8px;padding:8px;display:flex;justify-content:space-between;align-items:center;font-size:13px}
.docs-modal{padding:18px}
.docs-modal-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
.docs-modal h2{font-size:17px;margin:0}
.docs-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
:is(.docs-modal,.docs-editor-page) label{display:flex;flex-direction:column;gap:5px;margin:0 0 12px;font-weight:650;font-size:13px}
:is(.docs-modal,.docs-editor-page) :is(input,select,textarea){font:inherit;font-size:14px;border:1px solid var(--border,#d4dae3);border-radius:8px;padding:10px;min-width:0;width:100%;box-sizing:border-box}
:is(.docs-modal,.docs-editor-page) textarea{resize:vertical;line-height:1.5}
:is(.docs-modal,.docs-editor-page) .docs-check{display:flex;flex-direction:row;align-items:center}.docs-check input{width:auto}
:is(.docs-modal,.docs-editor-page) .docs-primary{background:var(--primary-color,#8a38cb);color:#fff;border-color:transparent}
.docs-modal footer{margin-top:12px}.docs-edit-fields{border:0;margin:0;padding:0;min-width:0}.docs-draft-card{display:grid;gap:5px;padding:12px;border:1px solid var(--border,#d4dae3);border-radius:9px;overflow-wrap:anywhere}.docs-save-footer{background:var(--surface,#fff);padding:8px 0;border-top:1px solid var(--border,#d4dae3)}

.docs-draft-recovery{justify-content:flex-start;font-size:12px;margin:5px 0}
.docs-export-actions{justify-content:flex-start;border-top:1px solid var(--border,#d4dae3);padding-top:9px;margin:12px 0 0}
.docs-print-list{display:grid;gap:7px}.docs-print-list button{text-align:left;overflow-wrap:anywhere}
.docs-export-title{font-size:14px;margin:0 0 10px;overflow-wrap:anywhere}
@media(max-width:640px){.docs-grid{grid-template-columns:1fr}.docs-form-grid{grid-template-columns:1fr}.docs-workspace .docs-card{min-height:100px}.docs-modal{padding:12px}}

/* Dedicated app window: existing role shell is retained for session, theme,
   access and WAK viewport integration, not displayed as school navigation. */
.role-shell[data-document-authoring="true"] .app-main > :not(.app-content){display:none!important}
.role-shell[data-document-authoring="true"] > .app-sidebar{display:none!important}
.role-shell[data-document-authoring="true"] .app-main{width:100%!important;margin:0!important}
.role-shell[data-document-authoring="true"] .app-content,
.role-shell[data-document-authoring="true"] .shell-content-background,
.role-shell[data-document-authoring="true"] .app-content-inner{padding:0!important;max-width:none!important}
.role-shell[data-document-authoring="true"] .shell-content-background{min-height:100%!important}
.docs-workspace.docs-page-open{min-height:100%;background:var(--bg,#edf0f5)}
.docs-page-open .docs-editor-page{min-height:100%;padding-bottom:calc(12px + var(--wak-dock-inset,0px))}
.docs-editor-bar{display:block!important;position:sticky;top:0;z-index:40;padding:0!important;margin:0!important;background:var(--surface,#fff);border-bottom:1px solid var(--border,#d4dae3)}
.author-titlebar,.docs-reader-bar{display:flex;align-items:center;gap:8px;padding:7px 10px;min-width:0;background:var(--surface,#fff)}
.author-titlebar>.docs-primary{flex:none;min-width:64px}
.author-titlebar .docs-editor-heading{flex:1 1 auto;min-width:0}
.author-titlebar .docs-editor-status{flex:0 1 220px}
.docs-reader-bar{position:sticky;top:0;z-index:40;border-bottom:1px solid var(--border,#d4dae3)}
.author-ribbon{min-width:0;border-top:1px solid var(--border,#d4dae3)}
.author-ribbon-nav{display:flex;align-items:center;gap:5px;min-width:0;padding:0 7px;background:var(--surface,#fff);border-bottom:1px solid var(--border,#d4dae3)}
.author-ribbon-tabs{display:flex;align-items:center;gap:2px;min-width:0;flex:1;overflow-x:auto;scrollbar-width:thin}
.docs-workspace .author-ribbon-tabs button{flex:none;padding:7px 15px 6px;min-height:33px;font-size:12px;border:0;border-radius:0;background:transparent;border-bottom:2px solid transparent}
.docs-workspace .author-ribbon-tabs button.is-active{border-bottom-color:var(--primary-color,#8428b5);color:var(--primary-color,#8428b5);background:color-mix(in srgb,var(--primary-color,#8428b5) 7%,var(--surface,#fff))}
.docs-workspace .author-ribbon-collapse{flex:none;padding:4px 10px;border:0;background:transparent}
.author-quick-tools{flex:none;min-width:0;max-width:45%;padding:0;margin:0;border:0}
.author-quick-tools>div{display:flex;align-items:center}
.docs-workspace .author-quick-tools button{font-size:12px;padding:5px 8px;border-radius:6px;white-space:nowrap;min-height:32px}
.docs-workspace .author-quick-tools button[aria-pressed="true"]{border-color:var(--primary-color,#8428b5);background:color-mix(in srgb,var(--primary-color,#8428b5) 13%,var(--surface,#fff))}
@media(max-width:480px){.docs-workspace .author-quick-tools button{font-size:11px;padding:4px 6px}}
.author-ribbon-fieldset{border:0;padding:0;margin:0;min-width:0}
.author-ribbon-panel{padding:4px 7px;min-width:0;background:var(--surface,#fff)}
.author-ribbon-groups{display:flex;align-items:stretch;gap:5px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;min-width:0}
.author-ribbon-group{display:flex;flex-direction:column;justify-content:space-between;gap:3px;flex:0 0 auto;max-width:100%;min-width:0;border-right:1px solid var(--border,#d4dae3);padding:3px 9px 2px 3px}
.author-ribbon-group:last-child{border-right:0}
.author-ribbon-controls{display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-width:0}
.author-ribbon-label{display:block;text-align:center;font-size:10px;color:var(--muted,#64748b);padding:2px;white-space:nowrap}
.author-review-status{display:block;padding:5px 10px;color:var(--muted,#64748b)}
.docs-workspace .author-ribbon-controls button,.docs-workspace .author-ribbon-controls select{font-size:12px;min-height:30px;padding:5px 8px;border-radius:5px;white-space:nowrap}
.docs-workspace .author-ribbon-controls label{display:flex;align-items:center;flex-direction:row;gap:5px;margin:0;font-size:11px;white-space:nowrap}
.docs-workspace .author-ribbon-controls input,.docs-workspace .author-ribbon-controls select{width:auto;max-width:220px;font-size:12px;padding:5px 7px;min-height:30px}
.docs-workspace .author-ribbon-controls input[type="number"]{max-width:76px}
.docs-workspace .author-ribbon-controls .rich-toolbar,.docs-workspace .author-ribbon-controls .rich-format,.docs-workspace .author-ribbon-controls .question-toolbar,.docs-workspace .author-ribbon-controls .lesson-tools,.docs-workspace .author-ribbon-controls .lesson-summary{position:static;margin:0;padding:0;border:0}
.docs-workspace .author-ribbon-controls .rich-active,.docs-workspace .author-ribbon-controls .question-selected,.docs-workspace .author-ribbon-controls .lesson-active,.docs-workspace .author-ribbon-controls .wak-selected{border-color:var(--primary-color,#8428b5)!important;background:color-mix(in srgb,var(--primary-color,#8428b5) 12%,var(--surface,#fff))!important}
.docs-page-open .docs-edit-fields{min-width:0;padding:12px 16px 0}
.docs-page-open .docs-editor-canvas{background:transparent;border:0;padding:0;min-height:calc(100dvh - 180px)}
.docs-page-open .question-detail,.docs-page-open .lesson-detail{padding:16px;background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:8px}
.docs-page-open .question-list,.docs-page-open .lesson-sections{background:var(--surface,#fff);padding:7px;border:1px solid var(--border,#d4dae3);border-radius:8px}
.docs-page-open .docs-editor-canvas>.rich-editor{max-width:1100px;margin:auto;padding:20px;background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:8px}
.docs-page-open .docs-editor-feedback{padding:7px 10px;margin:0;border-radius:0}
@media(max-width:640px){
 .author-titlebar{padding:5px 7px;gap:5px;flex-wrap:wrap}
 .author-titlebar .docs-editor-status{flex:1 0 100%;order:4;max-width:none}
 .author-titlebar .docs-editor-heading{flex:1 1 0}
 .author-titlebar>.docs-primary{min-width:52px}
 .docs-workspace .author-ribbon-tabs button{padding:6px 10px;min-height:35px}
 .author-ribbon-controls{flex-wrap:nowrap}
 .author-ribbon-group{max-width:none;flex:none}
 .author-ribbon-panel{padding:3px 5px}
 .docs-page-open .docs-edit-fields{padding:7px 5px 0}
 .docs-page-open .question-detail,.docs-page-open .lesson-detail,.docs-page-open .docs-editor-canvas>.rich-editor{padding:9px 6px}
 .docs-editor-page[data-wak-docked="true"] .author-ribbon-fieldset{display:none}
 .docs-editor-page[data-wak-docked="true"] .author-titlebar .docs-editor-status{display:none}
}
@media print{.author-ribbon,.docs-reader-bar{display:none!important}}

@media(max-width:759px), (max-width:1100px) and (any-pointer:coarse) and (max-height:600px), (max-width:900px) and (any-pointer:coarse){.docs-workspace .docs-grid{grid-template-columns:minmax(0,1fr)!important}}
`;
