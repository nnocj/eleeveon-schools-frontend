"use client";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {liveQuery} from "dexie";
import RichDocumentEditor from "./RichDocumentEditor";
import {DEFAULT_EXAM_LAYOUT} from "../../../lib/documents/exam-layout";
import {examBrandingFromRows,type ExamLogo} from "../../../lib/documents/exam-branding";
import {readExamLogo} from "../../../lib/documents/exam-branding-local";
import QuestionPaperEditor from "./QuestionPaperEditor";
import LessonPlanEditor from "./LessonPlanEditor";
import MaterialDetailsEditor from "./MaterialDetailsEditor";
import {emptyMaterialInfo,MATERIAL_TYPES,materialSearchText,materialFileSize,sameMaterialFile,type MaterialType} from "../../../lib/documents/material-model";
import {emptyLessonPlan,lessonHasWork,lessonMetadata,lessonPlanPlainText,organizeLesson,reuseLessonPlan} from "../../../lib/documents/lesson-plan";
import {emptyQuestion,emptyQuestionSet,appendQuestion,questionCount,questionSetMarks,questionSetPlainText,validateQuestionSet,type QuestionAudience} from "../../../lib/documents/question-set";
import {richFromPlain,richPlainText} from "../../../lib/documents/rich-document";
import { useActiveBranch } from "../../../context/active-branch-context";
import { downloadWordDocument, downloadTextDocument, openDocumentPrint, type DocumentExportContent } from "../../../lib/documents/documentExport";
import BranchViewportPortal from "../shell/BranchViewportPortal";
import {useRegisterBranchWorkspaceToolbar} from "../shell/BranchWorkspaceToolbar";
import {useDocumentScope} from "../../../lib/documents/useDocumentScope";
import {canAccessGroup,canCreateDocument,documentAuthorLabel,matchesHandoverFilter,handoverRegisterText,documentFields,emptyFields,groupKey,live,scopeKey,TEST_TYPES,type DocumentAuthorFilter,type DocumentStatusFilter,type DocumentFields,type DocumentGroup,type DocumentKind,type DocumentScope,type Relation,type Relations,type SchoolDocument} from "../../../lib/documents/document-model";
import {drainDocuments,keepDocumentCopy,listDocuments,readRelations,refreshDocuments,refreshDocumentsOnVisit,relationPairs,saveLocalDocument,useSchoolVersion,readDocumentDraft,saveDocumentDraft,deleteDocumentDraft,listDocumentDrafts,documentDraftLogicalKey,stageMaterialFile,downloadMaterialFile,previewMaterialMedia,prepareMaterialCopy,type LocalDocumentDraft,type DocumentEntry} from "../../../lib/documents/documentStore";

const kinds:{kind:DocumentKind;label:string;singular:string;icon:string}[]=[
 {kind:"test",label:"Tests",singular:"test",icon:"📝"},
 {kind:"question_bank",label:"Question Bank",singular:"question collection",icon:"🗂️"},
 {kind:"lesson_note",label:"Lesson Notes",singular:"lesson note",icon:"📓"},
 {kind:"material",label:"Materials",singular:"material",icon:"📁"},
];
type DraftSession={key:string;expectedUpdatedAt?:number;base:string;wrote:boolean};
type Edit={group:DocumentGroup;fields:DocumentFields;existing?:SchoolDocument;draftKey?:string;draftSession?:DraftSession};
const editFingerprint=(e:Edit)=>JSON.stringify([e.group,e.fields]);
type Modal="edit"|"filter"|"more"|"export"|"print"|"drafts"|null;
function safeResourceUrl(value:string){try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";}catch{return "";}}
const msg=(error:unknown)=>error instanceof Error?error.message:"Unable to complete the action.";
const emptyRelations:Relations={classes:[],subjects:[],classSubjects:[],academicPeriods:[],schoolBranchSettings:[]};

export default function DocumentsWorkspace(){
 const {scope,actorId,actorName}=useDocumentScope();
 return scope?<Workspace key={scopeKey(scope)} scope={scope} actorId={actorId} actorName={actorName}/>:null;
}
function Workspace({scope,actorId,actorName}:{scope:DocumentScope;actorId:string;actorName:string}){
 const {activeSchool,activeBranch}=useActiveBranch();
 const [kind,setKind]=useState<DocumentKind>("test"),[classId,setClass]=useState(""),[subjectId,setSubject]=useState("");
 const [relations,setRelations]=useState<Relations>(emptyRelations),[entries,setEntries]=useState<DocumentEntry[]>([]);
 const [modal,setModal]=useState<Modal>(null),[edit,setEdit]=useState<Edit|null>(null),[localDrafts,setLocalDrafts]=useState<LocalDocumentDraft[]>([]);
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
 const [message,setMessage]=useState(""),[saving,setSaving]=useState(false),[refreshing,setRefreshing]=useState(false);
 const savingRef=useRef(false);
 const type=kinds.find(k=>k.kind===kind)!;
 const testsTab=kind==="test"||kind==="question_bank";
 const brandInfo=useMemo(()=>examBrandingFromRows(scope,activeSchool as unknown as Relation|undefined,activeBranch as unknown as Relation|undefined,relations.schoolBranchSettings??[]),[scope,activeSchool,activeBranch,relations.schoolBranchSettings]);
 const brandRevision=JSON.stringify(brandInfo.owners.map(o=>[o.table,o.id,o.mediaId,o.revision,o.legacy.startsWith("data:")?[o.legacy.length,o.legacy.slice(-32)]:o.legacy]));
 const [logoState,setLogoState]=useState<{key:string;logo?:ExamLogo}>({key:""});
 const branding={...brandInfo.branding,logo:logoState.key===brandRevision?logoState.logo:undefined};
 useEffect(()=>{if(!testsTab&&kind!=="lesson_note"&&kind!=="material"&&!edit?.fields.questionSet&&edit?.group.kind!=="lesson_note"&&edit?.group.kind!=="material")return;let alive=true;void readExamLogo(scope,brandInfo.owners,brandRevision,true).then(logo=>{if(alive)setLogoState({key:brandRevision,logo});});return()=>{alive=false;};},[scope,brandRevision,testsTab,kind,!!edit?.fields.questionSet,edit?.group.kind]);
 const selectKind=(next:DocumentKind)=>{setKind(next);setSearch("");setDocumentStatus("active");setAuthorFilter("all");setPeriod("");setWeek("");setMaterialType("");};
 const pairs=useMemo(()=>relationPairs(scope,relations),[scope,relations]);
 const classes=useMemo(()=>scope.role==="branch_admin"?relations.classes.filter(c=>live(c)||pairs.some(p=>p.classId===c.id)).map(c=>[String(c.id),String(c.name)] as [string,string]).sort((a,b)=>a[1].localeCompare(b[1],undefined,{numeric:true})):Array.from(new Map(pairs.map(p=>[p.classId,p.className])).entries()),[pairs,relations.classes,scope.role]);
 const subjects=pairs.filter(p=>p.classId===classId);
 const activePairs=pairs.filter(p=>!p.historical);
 const classIsHistorical=(id:string)=>!relations.classes.some(c=>c.id===id&&live(c));
 const handover=authorFilter==="others"&&documentStatus==="all";
 const authorName=(r:SchoolDocument)=>documentAuthorLabel(r.createdByName,r.createdByUserId,actorId);
 const editorName=(r:SchoolDocument)=>documentAuthorLabel(r.updatedByName,r.updatedByUserId,actorId);
 const dateLabel=(time:number)=>new Date(time).toLocaleDateString();
 const toggleHandover=()=>{setAuthorFilter(handover?"all":"others");setDocumentStatus(handover?"active":"all");setPeriod("");setWeek("");setMaterialType("");setSearch("");};
 const group=useMemo<DocumentGroup|null>(()=>classId&&subjectId&&pairs.some(p=>p.classId===classId&&p.subjectId===subjectId)?{classId,subjectId,kind}:null,[classId,subjectId,kind,pairs]);
 const groupId=group?groupKey(group):"";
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
  const base=editFingerprint(next),session:DraftSession={key,base,wrote:false,expectedUpdatedAt};
  const first={...next,draftKey:key,draftSession:session};setDraftNotice("");setDraftReady("");setRecovery(undefined);setEdit(first);setModal("edit");setMessage("");
 }
 useEffect(()=>{
  if(modal!=="edit"||!edit?.draftKey)return;
  const initial=edit,key=edit.draftKey;let active=true;
  draftWrites.current.catch(()=>{}).then(()=>readDocumentDraft(scope,key)).then(draft=>{
   if(!active)return;
   if(draft){
    const current=editRef.current,session=initial.draftSession;
    if(!session||current?.draftSession!==session)return;
    if(session.key!==key){setRecovery(draft);setDraftReady(key);return;}
    const matchesBase=editFingerprint({group:draft.group,fields:draft.fields})===session.base;
    if(draft.sourceVersion===(initial.existing?.version??0)&&(matchesBase||editFingerprint(current)===session.base)){
     session.expectedUpdatedAt=draft.updatedAt;session.wrote=true;
     if(!matchesBase){setEdit(e=>e?.draftSession===session?{...e,group:draft.group,fields:draft.fields}:e);setDraftNotice("Draft recovered on this device.");}
    }else setRecovery(draft);
   }
   setDraftReady(key);
  }).catch(()=>{if(active){setDraftNotice("Local draft recovery unavailable.");setDraftReady(key);}});
  return ()=>{active=false;};
 },[scope,modal,edit?.draftKey]);
 function queueDraft(value:Edit){
  const session=value.draftSession;if(!session||(!session.wrote&&editFingerprint(value)===session.base))return;
  draftWrites.current=draftWrites.current.catch(()=>{}).then(async()=>{
   const saved=await saveDocumentDraft(scope,session.key,value.group,value.fields,value.existing?.version??0,session.expectedUpdatedAt);
   session.key=saved.key;session.expectedUpdatedAt=saved.updatedAt;session.wrote=true;
   if(editRef.current?.draftSession===session)setDraftNotice("Draft saved on this device.");
  }).catch(()=>{if(editRef.current?.draftSession===session)setDraftNotice("Could not save the local draft. Use Save or Download.");});
 }
 function clearDraftTimer(){if(draftTimer.current!==null){clearTimeout(draftTimer.current);draftTimer.current=null;}}
 useEffect(()=>{
  if(modal!=="edit"||!edit?.draftKey)return;
  draftTimer.current=setTimeout(()=>{draftTimer.current=null;queueDraft(edit);},650);
  return clearDraftTimer;
 },[edit,modal,draftReady,recovery]);
 useEffect(()=>{const flush=()=>{if(document.visibilityState==="hidden"&&editRef.current?.draftSession&&!savingRef.current){clearDraftTimer();queueDraft(editRef.current);}};document.addEventListener("visibilitychange",flush);return()=>document.removeEventListener("visibilitychange",flush);},[scope]);
 function resumeDraft(draft:LocalDocumentDraft,forceCopy=false){
  if(!canAccessGroup(scope,draft.group,relations)){setMessage("This class subject is no longer available.");return;}
  const key=documentDraftLogicalKey(draft),id=key.startsWith("edit:")?key.slice(5):"";
  const existing=!forceCopy?entries.find(e=>e.record.id===id&&e.record.version===draft.sourceVersion&&!e.record.isDeleted&&!e.issue)?.record:undefined;
  const target=existing?draft.group:canCreateDocument(scope,draft.group,relations)?draft.group:(activePairs[0]?{classId:activePairs[0].classId,subjectId:activePairs[0].subjectId,kind:draft.group.kind}:null);
  if(!target){setMessage("Choose an available class subject for a draft copy.");return;}
  const fields={...draft.fields,...(!existing&&draft.sourceVersion>0?{title:(draft.fields.title+" (draft copy)").slice(0,160),archived:false}:{})};
  if(!existing&&fields.academicPeriodId&&!periods.some(p=>p.id===fields.academicPeriodId))fields.academicPeriodId=defaultPeriod;
  const sameSlot=!forceCopy&&(!draft.sourceVersion||!!existing);
  beginEdit({group:target,fields,existing},sameSlot?key:"recovered:"+crypto.randomUUID(),sameSlot?draft.updatedAt:undefined);
  setDraftNotice(existing?"Draft recovered on this device.":"Local draft opened as a new document.");
 }
 function restoreDraftCopy(){
  if(recovery)resumeDraft(recovery,true);
 }
 async function discardRecovery(){
  if(!recovery)return;
  try{await deleteDocumentDraft(scope,documentDraftLogicalKey(recovery),recovery.updatedAt);setRecovery(undefined);setDraftNotice("");}catch{setDraftNotice("Could not remove the local draft.");}
 }
 async function discardDraft(draft:LocalDocumentDraft){
  if(!window.confirm("Discard this local unsaved draft?"))return;
  try{if(!await deleteDocumentDraft(scope,documentDraftLogicalKey(draft),draft.updatedAt))setMessage("This draft changed. Its latest copy is preserved.");}catch(error){setMessage(msg(error));}
 }
 // Local group check also protects against assignment changes and transient state.
 const visible=group?entries.filter(e=>e.group===groupId&&(!e.record.isDeleted||!!e.issue)&&e.issue!=="Access to this subject changed."&&matchesHandoverFilter(e.record,actorId,authorFilter,documentStatus)&&(!period||e.record.academicPeriodId===period)&&(kind!=="lesson_note"||!week||String(e.record.lessonPlan?.week??"")===week)&&(kind!=="material"||!materialType||(e.record.materialInfo?.type??"Other")===materialType)&&[e.record.title,e.record.category,e.record.body,e.record.createdByName??"",e.record.updatedByName??"",...(e.record.kind==="material"?[materialSearchText(e.record.materialInfo,e.record.url)]:[])].join(" ").toLowerCase().includes(search.toLowerCase())).sort((a,b)=>b.record.updatedAt-a.record.updatedAt):[];
 function newDocument(){
  const pair=activePairs.find(p=>p.classId===classId&&p.subjectId===subjectId)??(!subjectId?activePairs.find(p=>p.classId===classId):undefined)??(!classId?activePairs[0]:undefined);
  if(!pair){setMessage("Assign a class subject in Setup first.");return;}
  const g={classId:pair.classId,subjectId:pair.subjectId,kind};
  const fields=emptyFields(kind,kind==="question_bank"?"":defaultPeriod);
  if(testsTab){fields.questionSet={...emptyQuestionSet(crypto.randomUUID()),...(kind==="test"?{layout:{...DEFAULT_EXAM_LAYOUT}}:{})};fields.body=questionSetPlainText(fields.questionSet);}
  if(kind==="material")fields.materialInfo=emptyMaterialInfo();
  if(kind==="lesson_note"){fields.lessonPlan=emptyLessonPlan(()=>crypto.randomUUID());fields.body=lessonPlanPlainText(fields.lessonPlan);}
  beginEdit({group:g,fields},"new:"+groupKey(g));
 }
 function open(record:SchoolDocument){beginEdit({group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:{...documentFields(record),...(record.kind==="material"&&!record.materialInfo?{materialInfo:emptyMaterialInfo()}:{})},existing:record},"edit:"+record.id);}
 function openExport(record:SchoolDocument){if(record.isDeleted)return;previewGeneration.current++;setMediaPreview(null);setEdit({group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:documentFields(record),existing:record});setModal("export");setMessage("");}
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
   setEdit({...edit,fields:{...edit.fields,richContent:undefined,lessonPlan,body:lessonPlanPlainText(lessonPlan)}});setMessage("");
  }catch(error){setMessage(msg(error));}
 }
 function useFreeformLesson(){
  if(!edit||edit.existing||edit.group.kind!=="lesson_note"||!edit.fields.lessonPlan||lessonHasWork(edit.fields.lessonPlan))return;
  setEdit({...edit,fields:{...edit.fields,lessonPlan:undefined,richContent:undefined,body:""}});setMessage("");
 }
 function useStructuredTest(){
  if(!edit||edit.group.kind!=="test"||edit.fields.questionSet)return;
  try{
   const old=edit.fields.richContent??richFromPlain(edit.fields.body);
   // Convert an older freeform test into a theory question without discarding
   // its existing text formatting, math, images or tables.
   let set={...emptyQuestionSet(crypto.randomUUID()),layout:{...DEFAULT_EXAM_LAYOUT}} as ReturnType<typeof emptyQuestionSet>;
   if(edit.fields.body.trim()||edit.fields.richContent)set=appendQuestion(set,set.sections[0].id,{...emptyQuestion(crypto.randomUUID(),"theory"),prompt:old});
   const questionSet=validateQuestionSet(set),fields={...edit.fields,richContent:undefined,questionSet,body:questionSetPlainText(questionSet)};
   setEdit({...edit,fields});setMessage("");
  }catch(error){setMessage(msg(error));}
 }
 function useFreeformTest(){
  if(!edit||edit.existing||edit.group.kind!=="test"||!edit.fields.questionSet||questionCount(edit.fields.questionSet)!==0)return;
  const instructions=[edit.fields.questionSet.instructions,...edit.fields.questionSet.sections.flatMap(s=>[s.title,s.instructions])].filter(Boolean).join("\n");
  setEdit({...edit,fields:{...edit.fields,questionSet:undefined,body:instructions,richContent:undefined}});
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
  if(fileBusy||!canPreviewMedia(record)||record.isDeleted)return;
  openExport(record);const generation=previewGeneration.current;setFileBusy(true);
  try{
   const url=await previewMaterialMedia(scope,record);
   if(previewGeneration.current!==generation){URL.revokeObjectURL(url);return;}
   setMediaPreview({url,mimeType:record.materialInfo!.attachment!.mimeType,documentId:record.id});
  }catch(error){if(previewGeneration.current===generation)setMessage(msg(error));}finally{setFileBusy(false);}
 }
 function exportCurrent(format:"word"|"pdf"|"text"|"preview",target:Edit|null=edit,audience:QuestionAudience="student"){
  if(!target)return;
  setMessage("");
  try{
   if(!canAccessGroup(scope,target.group,relations))throw Error("This class subject is no longer available.");
   const pair=pairs.find(p=>p.classId===target.group.classId&&p.subjectId===target.group.subjectId);
   if(!pair)throw Error("Choose a class subject.");
   const title=target.fields.title.trim();if(!title)throw Error("Enter a title first.");
   const school=brandInfo.school;
   const branch=brandInfo.branch;
   const source:DocumentExportContent={title:audience==="key"?title+(target.fields.questionSet?.layout?" — Marking scheme":" — Answer key"):title,body:target.fields.body,school,branch,className:pair.className,subjectName:pair.subjectName,period:target.fields.academicPeriodId?periodName(target.fields.academicPeriodId):"",documentType:target.group.kind==="test"?target.fields.category:target.group.kind==="question_bank"?"Question collection":target.group.kind==="lesson_note"?"Lesson Note":"Learning Material",url:target.group.kind==="material"?target.fields.url:undefined,richContent:target.fields.richContent,questionSet:target.fields.questionSet,lessonPlan:target.fields.lessonPlan,materialInfo:target.fields.materialInfo,questionAudience:audience,examBranding:branding};
   if(format==="word")downloadWordDocument(source);
   else if(format==="text")downloadTextDocument(source);
   else openDocumentPrint(source,format!=="preview");
  }catch(error){setMessage(msg(error));}
 }
 const exportActions=()=> <div className="docs-actions docs-export-actions" aria-label="Document downloads">
  {edit?.group.kind==="test"&&edit.fields.questionSet&&<button type="button" onClick={()=>exportCurrent("preview")}>Preview paper</button>}
  {edit?.group.kind==="lesson_note"&&<button type="button" onClick={()=>exportCurrent("preview")}>Preview lesson</button>}
  {edit?.group.kind==="material"&&<button type="button" onClick={()=>exportCurrent("preview")}>Preview resource notes</button>}
  <button type="button" onClick={()=>exportCurrent("word")}>Word (.docx)</button>
  <button type="button" onClick={()=>exportCurrent("pdf")}>Print / PDF</button>
  <button type="button" onClick={()=>exportCurrent("text")}>Text (.txt)</button>
  {edit?.fields.questionSet&&<div className="docs-answer-exports"><strong>Teacher copy</strong><button type="button" onClick={()=>exportCurrent("word",edit,"key")}>Marking scheme (.docx)</button><button type="button" onClick={()=>exportCurrent("pdf",edit,"key")}>Print marking scheme</button></div>}
 </div>;
 function close(){previewGeneration.current++;setMediaPreview(null);clearDraftTimer();if(modal==="edit"&&edit&&!skipDraft.current&&!savingRef.current)queueDraft(edit);skipDraft.current=false;setModal(null);setEdit(null);setMessage("");setRecovery(undefined);}
 const refresh=async()=>{if(!group||refreshing)return;setRefreshing(true);setMessage("");try{await drainDocuments(scope);await refreshDocuments(scope,group);}catch{setMessage("Could not connect. Your local documents remain available.");}finally{setRefreshing(false);}};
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
 useRegisterBranchWorkspaceToolbar("documentsWorkspace",{add:newDocument,filter:()=>setModal("filter"),search:setSearch,more:()=>setModal("more"),print:sharedPrint});
 async function save(asCopy=false){if(!edit||savingRef.current||fileBusy)return;savingRef.current=true;setSaving(true);setMessage("");try{
  clearDraftTimer();queueDraft(edit);
  if(asCopy&&edit.existing?.materialInfo?.attachment&&sameMaterialFile(edit.fields.materialInfo?.attachment,edit.existing.materialInfo.attachment))await prepareMaterialCopy(scope,edit.existing);
  const fields=asCopy?{...edit.fields,title:(edit.fields.title+" (copy)").slice(0,160),archived:false}:edit.fields;
  await saveLocalDocument(scope,actorId,edit.group,fields,asCopy?undefined:edit.existing,"save",actorName);
  await draftWrites.current.catch(()=>{});
  const session=edit.draftSession;
  if(session?.expectedUpdatedAt!==undefined)await deleteDocumentDraft(scope,session.key,session.expectedUpdatedAt).catch(()=>{});
  if(editRef.current?.draftSession!==session){void drainDocuments(scope).catch(()=>{});return;}
  skipDraft.current=true;
  setClass(edit.group.classId);setSubject(edit.group.subjectId);setKind(edit.group.kind);setDocumentStatus(fields.archived?"archived":"active");setAuthorFilter("all");setPeriod("");setWeek("");setMaterialType("");setSearch("");close();
  void drainDocuments(scope).catch(()=>{});
 }catch(error){setMessage(msg(error));}finally{savingRef.current=false;setSaving(false);}}
 async function change(record:SchoolDocument,operation:"save"|"delete",fields=documentFields(record)){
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
 return <div className="docs-workspace ba-page">
  <style>{css}</style>
  <nav className="docs-tabs" aria-label="Document type">{kinds.filter(k=>k.kind!=="question_bank").map(k=><button type="button" key={k.kind} className={k.kind==="test"?testsTab?"docs-active":"":kind===k.kind?"docs-active":""} onClick={()=>selectKind(k.kind)}>{k.label}</button>)}</nav>
  {testsTab&&<div className="docs-test-tabs" role="group" aria-label="Tests workspace"><button type="button" className={kind==="test"?"docs-active":""} onClick={()=>selectKind("test")}>Papers</button><button type="button" className={kind==="question_bank"?"docs-active":""} onClick={()=>selectKind("question_bank")}>Question Bank</button></div>}
  <div className="docs-trail">{classId&&<button type="button" onClick={()=>{setClass("");setSubject("");}}>← Classes</button>}{classId&&<strong>{classes.find(c=>c[0]===classId)?.[1]}</strong>}{subjectId&&<><button type="button" onClick={()=>setSubject("")}>← Subjects</button><strong>{subjects.find(s=>s.subjectId===subjectId)?.subjectName}</strong></>}{!classId&&<strong>Classes</strong>}{group&&canCreateDocument(scope,group,relations)&&<button type="button" className="docs-new" onClick={newDocument}>+ New {type.singular}</button>}</div>
  {!modal&&message&&<div className="docs-message" role="status">{message}<button type="button" onClick={()=>setMessage("")} aria-label="Dismiss message">×</button></div>}
  {!classId?<div className="docs-grid">{classes.map(([id,name])=><button type="button" key={id} className="docs-card" onClick={()=>{setClass(id);setSubject("");}}><span className="docs-icon">🏫</span><span><strong>{name}{classIsHistorical(id)?" · Previous class":""}</strong><small>{pairs.filter(p=>p.classId===id).length} subjects</small></span><span className="docs-arrow">›</span></button>)}{!classes.length&&<p className="docs-muted">No class subjects available.</p>}</div>
   :!subjectId?<div className="docs-grid">{subjects.map(s=><button type="button" key={s.subjectId} className="docs-card" onClick={()=>setSubject(s.subjectId)}><span className="docs-icon">{type.icon}</span><span><strong>{s.subjectName}</strong>{s.historical&&<small>Previous subject</small>}</span><span className="docs-arrow">›</span></button>)}{!subjects.length&&<p className="docs-muted">No subjects available.</p>}</div>
   :group?<><div className="docs-trail docs-filters"><span>{documentStatus==="archived"?"Archived":documentStatus==="all"?"All "+type.label.toLowerCase():type.label}{authorFilter==="mine"?" · My documents":authorFilter==="others"?" · Other staff":""}{period?" · "+periodName(period):""}{kind==="lesson_note"&&week?" · Week "+week:""}{kind==="material"&&materialType?" · "+materialType:""}{search?" · "+search:""}</span><div className="docs-actions">{localDrafts.length>0&&<button type="button" onClick={()=>setModal("drafts")}>Drafts ({localDrafts.length})</button>}<button type="button" className={handover?"docs-active":""} aria-pressed={handover} onClick={toggleHandover}>Handover</button><button type="button" onClick={()=>setModal("filter")}>Filter</button></div></div>
   <div className="docs-grid">{visible.map(e=><article className="docs-card docs-record" key={e.key}>
     <button type="button" className="docs-record-open" onClick={()=>{if(!e.record.isDeleted)open(e.record);}}><span className="docs-icon">{kind==="material"?(e.record.materialInfo?.type==="Video"?"🎬":e.record.materialInfo?.type==="Audio"?"🎧":e.record.materialInfo?.type==="Image"?"🖼️":"📄"):type.icon}</span><span><strong>{e.record.title}</strong><small>{[e.record.category,periodName(e.record.academicPeriodId),e.record.questionSet?questionCount(e.record.questionSet)+" questions · "+questionSetMarks(e.record.questionSet)+" marks":"",...(e.record.lessonPlan?lessonMetadata(e.record.lessonPlan):[]),...(kind==="material"?[e.record.materialInfo?.type??"Other",e.record.materialInfo?.topic??"",...(e.record.materialInfo?.tags??[])]:[])].filter(Boolean).join(" · ")}</small></span><span className="docs-arrow">›</span></button>
     <small className="docs-author">Created by {authorName(e.record)} · {dateLabel(e.record.createdAt)}{e.record.archived?" · Archived":""}</small>
     {e.record.materialInfo?.attachment&&<small className="docs-material-caption">📎 {e.record.materialInfo.attachment.name} · {materialFileSize(e.record.materialInfo.attachment.sizeBytes)}</small>}
     {e.pending.length>0&&<small className="docs-muted">{e.issue??"Saved on this device"}</small>}
     {e.issue?<div className="docs-actions"><button type="button" disabled={!!working} onClick={()=>void resolve(e,true)}>Keep a copy</button><button type="button" disabled={!!working} onClick={()=>void resolve(e,false)}>Use school version</button>{!e.record.isDeleted&&<button type="button" onClick={()=>openExport(e.record)}>Download local copy</button>}</div>:<div className="docs-actions"><button type="button" onClick={()=>open(e.record)}>Edit</button><button type="button" disabled={fileBusy} onClick={()=>void duplicate(e.record)}>{e.record.kind==="lesson_note"||e.record.kind==="material"?"Reuse":"Duplicate"}</button>{e.record.materialInfo?.attachment&&<button type="button" disabled={fileBusy} onClick={()=>void downloadOriginal(e.record)}>Download original</button>}{canPreviewMedia(e.record)&&<button type="button" disabled={fileBusy} onClick={()=>void viewMedia(e.record)}>Preview media</button>}{e.record.kind==="material"&&safeResourceUrl(e.record.url)&&<a className="docs-link-button" href={safeResourceUrl(e.record.url)} target="_blank" rel="noopener noreferrer">Open link ↗</a>}<button type="button" onClick={()=>openExport(e.record)}>{e.record.kind==="material"?"Export notes":"Download"}</button><button type="button" onClick={()=>void change(e.record,"save",{...documentFields(e.record),archived:!e.record.archived})}>{e.record.archived?"Restore":"Archive"}</button><button type="button" className="docs-danger" onClick={()=>void change(e.record,"delete")}>Delete</button></div>}
   </article>)}{!visible.length&&<p className="docs-muted">{handover?"No documents from other staff in this class subject.":documentStatus==="archived"?"No archived documents.":`No ${type.label.toLowerCase()} match this view.`}</p>}</div></>:<p className="docs-muted">Choose a class subject.</p>}
  {modal&&<BranchViewportPortal themeSourceClass=".docs-workspace" onEscape={close}><div className="ba-modal-backdrop" onClick={close}><section className={"ba-modal docs-modal"+(modal==="edit"&&(edit?.fields.questionSet||edit?.fields.lessonPlan)?" docs-structured-modal":"")} role="dialog" aria-modal="true" aria-label={modal==="edit"?(edit?.existing?"Edit":"New")+" "+type.singular:modal==="filter"?"Filters":modal==="export"?"Download document":modal==="print"?"Print documents":modal==="drafts"?"Local drafts":"More"} onClick={e=>e.stopPropagation()}>
   <header className="ba-modal-head docs-modal-head"><h2>{modal==="edit"?(edit?.existing?"Edit":"New")+" "+type.singular:modal==="filter"?"Filters":modal==="export"?"Download document":modal==="print"?"Print documents":modal==="drafts"?"Local drafts":"More"}</h2><button className="ba-modal-close" aria-label="Close" type="button" onClick={close}>×</button></header>
   {message&&<p className="docs-message" role="status">{message}</p>}
   {modal==="edit"&&edit&&<form onSubmit={e=>{e.preventDefault();void save();}}>
    <fieldset className="docs-edit-fields" disabled={saving}>
    <div className="docs-form-grid"><label>Class<select value={edit.group.classId} disabled={!!edit.existing} onChange={e=>{const id=e.target.value;setEdit({...edit,group:{...edit.group,classId:id,subjectId:activePairs.find(p=>p.classId===id)?.subjectId??""}});}}>{classes.filter(([id])=>edit.existing?id===edit.group.classId:activePairs.some(p=>p.classId===id)).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label>Subject<select value={edit.group.subjectId} disabled={!!edit.existing} onChange={e=>setEdit({...edit,group:{...edit.group,subjectId:e.target.value}})}>{pairs.filter(p=>p.classId===edit.group.classId&&(edit.existing?p.subjectId===edit.group.subjectId:!p.historical)).map(p=><option key={p.subjectId} value={p.subjectId}>{p.subjectName}</option>)}</select></label>
    <label>Academic period<select value={edit.fields.academicPeriodId} onChange={e=>setEdit({...edit,fields:{...edit.fields,academicPeriodId:e.target.value}})}><option value="">Any period</option>{edit.fields.academicPeriodId&&!periods.some(p=>p.id===edit.fields.academicPeriodId)&&<option value={edit.fields.academicPeriodId}>Previous period (retained)</option>}{periods.map(p=><option key={String(p.id)} value={String(p.id)}>{periodName(String(p.id))}</option>)}</select></label>
    {edit.group.kind==="test"&&<label>Test type<select value={edit.fields.category} onChange={e=>setEdit({...edit,fields:{...edit.fields,category:e.target.value}})}>{TEST_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>}</div>
    {edit.existing&&<div className="docs-authorship"><span>Created by <strong>{authorName(edit.existing)}</strong> · {dateLabel(edit.existing.createdAt)}</span><span>Last edited by <strong>{editorName(edit.existing)}</strong> · {dateLabel(edit.existing.updatedAt)}</span></div>}
    {draftNotice&&<small className="docs-muted" role="status">{draftNotice}</small>}
    {recovery&&<div className="docs-actions docs-draft-recovery"><span>Another local draft is available.</span><button type="button" onClick={restoreDraftCopy}>Open as copy</button><button type="button" onClick={()=>void discardRecovery()}>Discard local draft</button></div>}
    {edit.group.kind==="test"&&!edit.fields.questionSet&&<div className="docs-actions docs-mode"><button type="button" onClick={useStructuredTest}>Organize as questions</button></div>}
    {edit.group.kind==="test"&&edit.fields.questionSet&&!edit.existing&&questionCount(edit.fields.questionSet)===0&&<div className="docs-actions docs-mode"><button type="button" onClick={useFreeformTest}>Use freeform editor</button></div>}
    {edit.group.kind==="lesson_note"&&!edit.fields.lessonPlan&&<div className="docs-actions docs-mode"><button type="button" onClick={useStructuredLesson}>Organize as lesson plan</button></div>}
    {edit.group.kind==="lesson_note"&&edit.fields.lessonPlan&&!edit.existing&&!lessonHasWork(edit.fields.lessonPlan)&&<div className="docs-actions docs-mode"><button type="button" onClick={useFreeformLesson}>Use freeform editor</button></div>}
    {edit.draftKey?.startsWith("copy:")&&<p className="docs-muted">Choose the destination class, subject and academic period. The original document is unchanged.</p>}
    {edit.group.kind==="material"&&<MaterialDetailsEditor key={edit.draftKey} value={edit.fields.materialInfo??emptyMaterialInfo()} url={edit.fields.url} busy={fileBusy||saving}
      onChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,materialInfo:value}}:current)}
      onUrlChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,url:value}}:current)}
      onAttach={file=>void attachFile(file)}
      onDownload={edit.existing?.materialInfo?.attachment&&sameMaterialFile(edit.fields.materialInfo?.attachment,edit.existing.materialInfo.attachment)?()=>void downloadOriginal(edit.existing!):undefined}/>}
    {edit.fields.lessonPlan?<LessonPlanEditor key={edit.draftKey} title={edit.fields.title} value={edit.fields.lessonPlan}
      onTitleChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,title:value}}:current)}
      onChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,richContent:undefined,body:lessonPlanPlainText(value),lessonPlan:value}}:current)}/>:edit.fields.questionSet?<QuestionPaperEditor key={edit.draftKey} school={brandInfo.school} branch={brandInfo.branch} branding={branding} scope={scope} group={edit.group} relations={relations} currentDocumentId={edit.existing?.id} title={edit.fields.title} value={edit.fields.questionSet}
      onTitleChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,title:value}}:current)}
      onChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,richContent:undefined,body:questionSetPlainText(value),questionSet:value}}:current)}/>:<RichDocumentEditor key={edit.draftKey} title={edit.fields.title} body={edit.fields.body} content={edit.fields.richContent}
      bodyLabel={edit.group.kind==="test"?"Questions":edit.group.kind==="lesson_note"?"Lesson notes":"Description"}
      onTitleChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,title:value}}:current)}
      onContentChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,body:richPlainText(value),richContent:value}}:current)}/>}
    {exportActions()}
    {edit.group.kind==="material"&&safeResourceUrl(edit.fields.url)&&<a href={safeResourceUrl(edit.fields.url)} target="_blank" rel="noopener noreferrer">Open resource</a>}
    </fieldset><footer className="docs-actions docs-save-footer"><button type="button" onClick={close}>{saving?"Close":"Cancel"}</button>{edit.existing&&canCreateDocument(scope,edit.group,relations)&&message&&/changed|elsewhere|copy|resolve/i.test(message)&&<button type="button" disabled={saving||fileBusy} onClick={()=>void save(true)}>Save as copy</button>}<button type="submit" className="docs-primary" disabled={saving||fileBusy}>{saving?"Saving…":"Save"}</button></footer>
   </form>}
   {modal==="export"&&edit&&<div><h3 className="docs-export-title">{edit.fields.title}</h3>{mediaPreview&&mediaPreview.documentId===edit.existing?.id&&<div className="docs-media-preview">{mediaPreview.mimeType.startsWith("image/")?<img src={mediaPreview.url} alt={edit.fields.title}/>:mediaPreview.mimeType.startsWith("video/")?<video src={mediaPreview.url} controls playsInline preload="metadata"/>:<audio src={mediaPreview.url} controls preload="metadata"/>}</div>}{edit.existing&&canPreviewMedia(edit.existing)&&!mediaPreview&&<button type="button" disabled={fileBusy} onClick={()=>void viewMedia(edit.existing!)}>{fileBusy?"Preparing media…":"Preview media"}</button>}{edit.existing?.materialInfo?.attachment&&<button type="button" disabled={fileBusy} onClick={()=>void downloadOriginal(edit.existing!)}>Download original file</button>}{exportActions()}<footer className="docs-actions"><button type="button" onClick={close}>Close</button></footer></div>}
   {modal==="drafts"&&<div className="docs-print-list">{localDrafts.map(d=><article key={d.key} className="docs-draft-card"><strong>{d.fields.title.trim()||"Untitled draft"}</strong><small className="docs-muted">{new Date(d.updatedAt).toLocaleString()}</small><div className="docs-actions"><button type="button" onClick={()=>resumeDraft(d)}>Resume</button><button type="button" onClick={()=>void discardDraft(d)}>Discard draft</button></div></article>)}{!localDrafts.length&&<p className="docs-muted">No local drafts.</p>}</div>}
   {modal==="print"&&<div className="docs-print-list">{visible.filter(e=>!e.record.isDeleted).map(e=><button type="button" key={e.key} onClick={()=>printRecord(e.record)}>{e.record.title} · Print / PDF</button>)}</div>}
   {modal==="filter"&&<div><label>Search<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Academic period<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="">All periods</option>{periods.map(p=><option key={String(p.id)} value={String(p.id)}>{periodName(String(p.id))}</option>)}</select></label>{kind==="material"&&<label>Resource type<select value={materialType} onChange={e=>setMaterialType(e.target.value as MaterialType|"")}><option value="">All types</option>{MATERIAL_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>}{kind==="lesson_note"&&<label>Week<select value={week} onChange={e=>setWeek(e.target.value)}><option value="">All weeks</option>{Array.from({length:53},(_,i)=><option key={i+1} value={i+1}>Week {i+1}</option>)}</select></label>}<label>Created by<select value={authorFilter} onChange={e=>setAuthorFilter(e.target.value as DocumentAuthorFilter)}><option value="all">All staff</option><option value="mine">Me</option><option value="others">Other staff</option></select></label><label>Document status<select value={documentStatus} onChange={e=>setDocumentStatus(e.target.value as DocumentStatusFilter)}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All documents</option></select></label><footer className="docs-actions"><button type="button" onClick={()=>{setSearch("");setPeriod("");setWeek("");setMaterialType("");setDocumentStatus("active");setAuthorFilter("all");}}>Clear</button><button type="button" className="docs-primary" onClick={close}>Done</button></footer></div>}
   {modal==="more"&&<div className="docs-actions">{group&&<button type="button" disabled={!visible.some(e=>!e.record.isDeleted&&!e.issue)} onClick={exportHandoverRegister}>Download handover register (.docx)</button>}<button type="button" onClick={()=>{close();void refresh();}} disabled={!group||refreshing}>Refresh documents</button><button type="button" onClick={close}>Close</button></div>}
  </section></div></BranchViewportPortal>}
 </div>;
}
const css=`
.docs-workspace{width:100%;min-width:0;padding:6px;box-sizing:border-box;color:var(--text,#172033)}
.docs-workspace button,.docs-modal button{font:inherit;font-size:12px;font-weight:700;cursor:pointer;color:var(--text,#172033);background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:9px;padding:8px 12px}
.docs-workspace button:disabled,.docs-modal button:disabled{opacity:.55;cursor:default}
.docs-tabs{display:flex;gap:5px;overflow:auto;position:sticky;top:0;background:var(--eds-shell-bg,var(--surface,#fff));z-index:20;padding:4px 0 6px}
.docs-tabs button{white-space:nowrap;min-height:33px}
.docs-tabs button.docs-active,.docs-test-tabs button.docs-active,.docs-filters button.docs-active{color:var(--text,#172033);border-color:var(--primary-color,#8a38cb);background:color-mix(in srgb,var(--primary-color,#8a38cb) 12%,var(--surface,#fff))}
.docs-test-tabs{display:flex;gap:5px;align-items:center;padding:5px 0;border-bottom:1px solid var(--border,#d4dae3)}
.docs-mode{margin-bottom:8px;justify-content:flex-start}
.docs-answer-exports{display:flex;flex-wrap:wrap;gap:5px;align-items:center;width:100%;padding-top:7px;margin-top:5px;border-top:1px solid var(--border,#d4dae3);font-size:12px}
.docs-trail{display:flex;flex-wrap:wrap;gap:9px;align-items:center;padding:8px 0;font-size:13px}
.docs-new{margin-left:auto}
.docs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(330px,100%),1fr));gap:10px}
.docs-workspace .docs-card{min-width:0;min-height:112px;display:flex;align-items:center;text-align:left;gap:12px;border:1px solid var(--border,#ccd1d8);border-radius:14px;padding:16px;background:var(--card-bg,var(--surface-2,var(--surface,#fff)));color:var(--text,#172033)}
.docs-card strong,.docs-record-open strong{font-size:14px;overflow-wrap:anywhere;display:block}
.docs-card small{display:block;font-weight:400;color:var(--muted,#64748b);margin-top:4px;font-size:12px}
.docs-icon{font-size:22px;flex:0 0 40px;text-align:center}
.docs-arrow{margin-left:auto;font-size:19px;color:var(--muted,#64748b)}
.docs-workspace .docs-record{display:flex;flex-direction:column;align-items:stretch;min-height:105px;padding:11px}
.docs-workspace .docs-record-open{display:flex;align-items:center;gap:10px;text-align:left;border:0;background:transparent;padding:5px 2px;min-width:0}
.docs-actions{display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;align-items:center}
.docs-actions button{min-height:32px}
.docs-link-button{display:inline-flex;box-sizing:border-box;align-items:center;min-height:32px;padding:8px 12px;text-decoration:none;color:var(--text,#172033);font-size:12px;font-weight:700;background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:9px}.docs-material-caption,.docs-author{overflow-wrap:anywhere}.docs-authorship{display:grid;gap:5px;font-size:12px;color:var(--muted,#64748b);border:1px solid var(--border,#d4dae3);padding:9px;border-radius:9px;margin-bottom:8px;overflow-wrap:anywhere}.docs-media-preview{margin:12px 0}.docs-media-preview img,.docs-media-preview video{display:block;max-width:100%;max-height:50vh;object-fit:contain;margin:auto;border-radius:8px}.docs-media-preview audio{width:100%}
.docs-workspace .docs-danger{color:#d73540}
.docs-muted{color:var(--muted,#64748b);font-size:12px}
.docs-filters{justify-content:space-between;color:var(--muted,#64748b)}
.docs-message{background:color-mix(in srgb,var(--primary-color,#8a38cb) 9%,var(--surface,#fff));border:1px solid var(--border,#ddd);border-radius:8px;padding:8px;display:flex;justify-content:space-between;align-items:center;font-size:13px}
.docs-modal{padding:18px}
.ba-modal.docs-structured-modal{width:min(1160px,calc(100vw - 24px));max-width:calc(100vw - 24px);box-sizing:border-box}
.docs-modal-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
.docs-modal h2{font-size:17px;margin:0}
.docs-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.docs-modal label{display:flex;flex-direction:column;gap:5px;margin:0 0 12px;font-weight:650;font-size:13px}
.docs-modal input,.docs-modal select,.docs-modal textarea{font:inherit;font-size:14px;border:1px solid var(--border,#d4dae3);border-radius:8px;padding:10px;min-width:0;width:100%;box-sizing:border-box}
.docs-modal textarea{resize:vertical;line-height:1.5}
.docs-modal .docs-check{display:flex;flex-direction:row;align-items:center}.docs-check input{width:auto}
.docs-modal .docs-primary{background:var(--primary-color,#8a38cb);color:#fff;border-color:transparent}
.docs-modal footer{margin-top:12px}.docs-edit-fields{border:0;margin:0;padding:0;min-width:0}.docs-draft-card{display:grid;gap:5px;padding:12px;border:1px solid var(--border,#d4dae3);border-radius:9px;overflow-wrap:anywhere}.docs-save-footer{background:var(--surface,#fff);padding:8px 0;border-top:1px solid var(--border,#d4dae3)}
@media(max-width:640px){.docs-modal:not([data-wak-docked="true"]) .docs-save-footer{position:sticky;bottom:0;z-index:5;padding-bottom:max(8px,env(safe-area-inset-bottom,0px))}.docs-save-footer button{min-height:40px}}
.docs-draft-recovery{justify-content:flex-start;font-size:12px;margin:5px 0}
.docs-export-actions{justify-content:flex-start;border-top:1px solid var(--border,#d4dae3);padding-top:9px;margin:12px 0 0}
.docs-print-list{display:grid;gap:7px}.docs-print-list button{text-align:left;overflow-wrap:anywhere}
.docs-export-title{font-size:14px;margin:0 0 10px;overflow-wrap:anywhere}
@media(max-width:640px){.docs-grid{grid-template-columns:1fr}.docs-form-grid{grid-template-columns:1fr}.docs-workspace .docs-card{min-height:100px}.docs-modal{padding:12px}}
`;
