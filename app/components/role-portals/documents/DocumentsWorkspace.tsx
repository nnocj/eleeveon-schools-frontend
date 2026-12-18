"use client";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {liveQuery} from "dexie";
import RichDocumentEditor from "./RichDocumentEditor";
import {DEFAULT_EXAM_LAYOUT} from "../../../lib/documents/exam-layout";
import {examBrandingFromRows,type ExamLogo} from "../../../lib/documents/exam-branding";
import {readExamLogo} from "../../../lib/documents/exam-branding-local";
import QuestionPaperEditor from "./QuestionPaperEditor";
import {emptyQuestion,emptyQuestionSet,appendQuestion,questionCount,questionSetMarks,questionSetPlainText,validateQuestionSet,type QuestionAudience} from "../../../lib/documents/question-set";
import {richFromPlain,richPlainText} from "../../../lib/documents/rich-document";
import { useActiveBranch } from "../../../context/active-branch-context";
import { downloadWordDocument, downloadTextDocument, openDocumentPrint, type DocumentExportContent } from "../../../lib/documents/documentExport";
import BranchViewportPortal from "../shell/BranchViewportPortal";
import {useRegisterBranchWorkspaceToolbar} from "../shell/BranchWorkspaceToolbar";
import {useDocumentScope} from "../../../lib/documents/useDocumentScope";
import {canAccessGroup,documentFields,emptyFields,groupKey,live,scopeKey,TEST_TYPES,type DocumentFields,type DocumentGroup,type DocumentKind,type DocumentScope,type Relation,type Relations,type SchoolDocument} from "../../../lib/documents/document-model";
import {drainDocuments,keepDocumentCopy,listDocuments,readRelations,refreshDocuments,relationPairs,saveLocalDocument,useSchoolVersion,readDocumentDraft,saveDocumentDraft,deleteDocumentDraft,type LocalDocumentDraft,type DocumentEntry} from "../../../lib/documents/documentStore";

const kinds:{kind:DocumentKind;label:string;singular:string;icon:string}[]=[
 {kind:"test",label:"Tests",singular:"test",icon:"📝"},
 {kind:"question_bank",label:"Question Bank",singular:"question collection",icon:"🗂️"},
 {kind:"lesson_note",label:"Lesson Notes",singular:"lesson note",icon:"📓"},
 {kind:"material",label:"Materials",singular:"material",icon:"📁"},
];
type Edit={group:DocumentGroup;fields:DocumentFields;existing?:SchoolDocument;draftKey?:string};
const editFingerprint=(e:Edit)=>JSON.stringify([e.group,e.fields]);
type Modal="edit"|"filter"|"more"|"export"|"print"|null;
const msg=(error:unknown)=>error instanceof Error?error.message:"Unable to complete the action.";
const emptyRelations:Relations={classes:[],subjects:[],classSubjects:[],academicPeriods:[],schoolBranchSettings:[]};

export default function DocumentsWorkspace(){
 const {scope,actorId}=useDocumentScope();
 return scope?<Workspace key={scopeKey(scope)} scope={scope} actorId={actorId}/>:null;
}
function Workspace({scope,actorId}:{scope:DocumentScope;actorId:string}){
 const {activeSchool,activeBranch}=useActiveBranch();
 const [kind,setKind]=useState<DocumentKind>("test"),[classId,setClass]=useState(""),[subjectId,setSubject]=useState("");
 const [relations,setRelations]=useState<Relations>(emptyRelations),[entries,setEntries]=useState<DocumentEntry[]>([]);
 const [modal,setModal]=useState<Modal>(null),[edit,setEdit]=useState<Edit|null>(null);
 const [draftNotice,setDraftNotice]=useState(""),[draftReady,setDraftReady]=useState(""),[recovery,setRecovery]=useState<LocalDocumentDraft|undefined>();
 const editRef=useRef<Edit|null>(edit);editRef.current=edit;
 const draftBase=useRef(""),draftWrites=useRef<Promise<void>>(Promise.resolve()),draftTimer=useRef<ReturnType<typeof setTimeout>|null>(null),skipDraft=useRef(false);

 const [search,setSearch]=useState(""),[period,setPeriod]=useState(""),[archived,setArchived]=useState(false);
 const [message,setMessage]=useState(""),[saving,setSaving]=useState(false),[refreshing,setRefreshing]=useState(false);
 const type=kinds.find(k=>k.kind===kind)!;
 const testsTab=kind==="test"||kind==="question_bank";
 const brandInfo=useMemo(()=>examBrandingFromRows(scope,activeSchool as unknown as Relation|undefined,activeBranch as unknown as Relation|undefined,relations.schoolBranchSettings??[]),[scope,activeSchool,activeBranch,relations.schoolBranchSettings]);
 const brandRevision=JSON.stringify(brandInfo.owners.map(o=>[o.table,o.id,o.mediaId,o.revision,o.legacy.startsWith("data:")?[o.legacy.length,o.legacy.slice(-32)]:o.legacy]));
 const [logoState,setLogoState]=useState<{key:string;logo?:ExamLogo}>({key:""});
 const branding={...brandInfo.branding,logo:logoState.key===brandRevision?logoState.logo:undefined};
 useEffect(()=>{if(!testsTab&&!edit?.fields.questionSet)return;let alive=true;void readExamLogo(scope,brandInfo.owners,brandRevision,true).then(logo=>{if(alive)setLogoState({key:brandRevision,logo});});return()=>{alive=false;};},[scope,brandRevision,testsTab,!!edit?.fields.questionSet]);
 const selectKind=(next:DocumentKind)=>{setKind(next);setSearch("");setArchived(false);setPeriod("");};
 const pairs=useMemo(()=>relationPairs(scope,relations),[scope,relations]);
 const classes=useMemo(()=>scope.role==="branch_admin"?relations.classes.filter(live).map(c=>[String(c.id),String(c.name)] as [string,string]).sort((a,b)=>a[1].localeCompare(b[1],undefined,{numeric:true})):Array.from(new Map(pairs.map(p=>[p.classId,p.className])).entries()),[pairs,relations.classes,scope.role]);
 const subjects=pairs.filter(p=>p.classId===classId);
 const group=useMemo<DocumentGroup|null>(()=>classId&&subjectId&&pairs.some(p=>p.classId===classId&&p.subjectId===subjectId)?{classId,subjectId,kind}:null,[classId,subjectId,kind,pairs]);
 const groupId=group?groupKey(group):"";
 const periods=relations.academicPeriods.filter(p=>p.isDeleted!==true);
 const currentPeriod=String((relations.schoolBranchSettings??[]).filter(live).sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0))[0]?.currentAcademicPeriodId??"");
 const defaultPeriod=periods.some(p=>p.id===currentPeriod)?currentPeriod:"";
 const periodName=(id:string)=>{const p=periods.find(p=>p.id===id);if(!p)return id?"Previous period":"Any period";const year=relations.academicStructures?.find(s=>s.id===p.academicStructureId);return [year?.name,p.name].filter(Boolean).join(" · ");};
 useEffect(()=>{
  const sub=liveQuery(()=>readRelations(scope)).subscribe({next:setRelations,error:()=>setMessage("Could not read the local class list.")});
  return ()=>sub.unsubscribe();
 },[scope]);
 useEffect(()=>{
  setEntries([]);setMessage("");
  if(!group)return;
  let alive=true;
  const sub=liveQuery(()=>listDocuments(scope,group)).subscribe({next:rows=>{if(alive)setEntries(rows);},error:()=>{if(alive)setMessage("Could not read local documents.");}});
  const refresh=()=>{if(!navigator.onLine)return;void drainDocuments(scope).then(()=>refreshDocuments(scope,group)).catch(()=>{ /* Local documents remain available. */ });};
  refresh();window.addEventListener("online",refresh);
  return ()=>{alive=false;sub.unsubscribe();window.removeEventListener("online",refresh);};
 },[scope,groupId]);
 function beginEdit(next:Edit,key:string){
  const first={...next,draftKey:key};draftBase.current=editFingerprint(first);setDraftNotice("");setDraftReady("");setRecovery(undefined);setEdit(first);setModal("edit");setMessage("");
 }
 useEffect(()=>{
  if(modal!=="edit"||!edit?.draftKey)return;
  const initial=edit,key=edit.draftKey;let active=true;
  draftWrites.current.catch(()=>{}).then(()=>readDocumentDraft(scope,key)).then(draft=>{
   if(!active)return;
   if(draft&&editFingerprint({group:draft.group,fields:draft.fields})!==draftBase.current){
    const current=editRef.current;
    if(draft.sourceVersion===(initial.existing?.version??0)&&current?.draftKey===key&&editFingerprint(current)===draftBase.current){
     setEdit(e=>e?.draftKey===key?{...e,group:draft.group,fields:draft.fields}:e);setDraftNotice("Draft recovered on this device.");
    }else setRecovery(draft);
   }
   setDraftReady(key);
  }).catch(()=>{if(active){setDraftNotice("Local draft recovery unavailable.");setDraftReady(key);}});
  return ()=>{active=false;};
 },[scope,modal,edit?.draftKey]);
 function queueDraft(value:Edit){
  if(!value.draftKey||draftReady!==value.draftKey||recovery||editFingerprint(value)===draftBase.current)return;
  const key=value.draftKey;
  draftWrites.current=draftWrites.current.catch(()=>{}).then(async()=>{
   await saveDocumentDraft(scope,key,value.group,value.fields,value.existing?.version??0);
   if(editRef.current?.draftKey===key)setDraftNotice("Draft saved on this device.");
  }).catch(()=>{if(editRef.current?.draftKey===key)setDraftNotice("Could not save the local draft. Use Save or Download.");});
 }
 function clearDraftTimer(){if(draftTimer.current!==null){clearTimeout(draftTimer.current);draftTimer.current=null;}}
 useEffect(()=>{
  if(modal!=="edit"||!edit?.draftKey||draftReady!==edit.draftKey||recovery)return;
  draftTimer.current=setTimeout(()=>{draftTimer.current=null;queueDraft(edit);},650);
  return clearDraftTimer;
 },[edit,modal,draftReady,recovery]);
 function restoreDraftCopy(){
  if(!recovery||!edit)return;
  const restored={...recovery.fields,title:(recovery.fields.title+" (draft copy)").slice(0,160)};
  beginEdit({group:recovery.group,fields:restored},"new:"+groupKey(recovery.group));
  // A copy is unsaved until Save. Preserve the original draft as well.
  draftBase.current="";setDraftNotice("Recovered draft as a new document.");
 }
 async function discardRecovery(){
  if(!edit?.draftKey)return;
  try{await deleteDocumentDraft(scope,edit.draftKey);setRecovery(undefined);setDraftNotice("");}catch{setDraftNotice("Could not remove the local draft.");}
 }
 // Local group check also protects against assignment changes and transient state.
 const visible=group?entries.filter(e=>e.group===groupId&&(!e.record.isDeleted||!!e.issue)&&e.issue!=="Access to this subject changed."&&(archived?e.record.archived:!e.record.archived)&&(!period||e.record.academicPeriodId===period)&&[e.record.title,e.record.category,e.record.body].join(" ").toLowerCase().includes(search.toLowerCase())).sort((a,b)=>b.record.updatedAt-a.record.updatedAt):[];
 function newDocument(){
  const pair=pairs.find(p=>p.classId===classId&&p.subjectId===subjectId)??pairs.find(p=>p.classId===classId)??(!classId?pairs[0]:undefined);
  if(!pair){setMessage("Assign a class subject in Setup first.");return;}
  const g={classId:pair.classId,subjectId:pair.subjectId,kind};
  const fields=emptyFields(kind,kind==="question_bank"?"":defaultPeriod);
  if(testsTab){fields.questionSet={...emptyQuestionSet(crypto.randomUUID()),...(kind==="test"?{layout:{...DEFAULT_EXAM_LAYOUT}}:{})};fields.body=questionSetPlainText(fields.questionSet);}
  beginEdit({group:g,fields},"new:"+groupKey(g));
 }
 function open(record:SchoolDocument){beginEdit({group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:documentFields(record),existing:record},"edit:"+record.id);}
 function openExport(record:SchoolDocument){if(record.isDeleted)return;setEdit({group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:documentFields(record),existing:record});setModal("export");setMessage("");}
 function duplicate(record:SchoolDocument){beginEdit({group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:{...documentFields(record),title:(record.title+" (copy)").slice(0,160),archived:false,academicPeriodId:record.kind==="question_bank"?record.academicPeriodId:defaultPeriod||record.academicPeriodId}},"copy:"+record.id);}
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
   const source:DocumentExportContent={title:audience==="key"?title+(target.fields.questionSet?.layout?" — Marking scheme":" — Answer key"):title,body:target.fields.body,school,branch,className:pair.className,subjectName:pair.subjectName,period:target.fields.academicPeriodId?periodName(target.fields.academicPeriodId):"",documentType:target.group.kind==="test"?target.fields.category:target.group.kind==="question_bank"?"Question collection":target.group.kind==="lesson_note"?"Lesson Note":"Learning Material",url:target.group.kind==="material"?target.fields.url:undefined,richContent:target.fields.richContent,questionSet:target.fields.questionSet,questionAudience:audience,examBranding:branding};
   if(format==="word")downloadWordDocument(source);
   else if(format==="text")downloadTextDocument(source);
   else openDocumentPrint(source,format!=="preview");
  }catch(error){setMessage(msg(error));}
 }
 const exportActions=()=> <div className="docs-actions docs-export-actions" aria-label="Document downloads">
  {edit?.group.kind==="test"&&edit.fields.questionSet&&<button type="button" onClick={()=>exportCurrent("preview")}>Preview paper</button>}
  <button type="button" onClick={()=>exportCurrent("word")}>Word (.docx)</button>
  <button type="button" onClick={()=>exportCurrent("pdf")}>Print / PDF</button>
  <button type="button" onClick={()=>exportCurrent("text")}>Text (.txt)</button>
  {edit?.fields.questionSet&&<div className="docs-answer-exports"><strong>Teacher copy</strong><button type="button" onClick={()=>exportCurrent("word",edit,"key")}>Marking scheme (.docx)</button><button type="button" onClick={()=>exportCurrent("pdf",edit,"key")}>Print marking scheme</button></div>}
 </div>;
 function close(){clearDraftTimer();if(modal==="edit"&&edit&&!skipDraft.current)queueDraft(edit);skipDraft.current=false;setModal(null);setEdit(null);setMessage("");setRecovery(undefined);}
 const refresh=async()=>{if(!group||refreshing)return;setRefreshing(true);setMessage("");try{await drainDocuments(scope);await refreshDocuments(scope,group);}catch{setMessage("Could not connect. Your local documents remain available.");}finally{setRefreshing(false);}};
 const printRecord=(record:SchoolDocument)=>exportCurrent("pdf",{group:{classId:record.classId,subjectId:record.subjectId,kind:record.kind},fields:documentFields(record),existing:record});
 function sharedPrint(){
  const printable=visible.filter(e=>!e.record.isDeleted);
  if(!printable.length){setMessage("Choose a class subject with a document to print.");return;}
  if(printable.length===1){printRecord(printable[0].record);return;}
  setMessage("");setModal("print");
 }
 useRegisterBranchWorkspaceToolbar("documentsWorkspace",{add:newDocument,filter:()=>setModal("filter"),search:setSearch,more:()=>setModal("more"),print:sharedPrint});
 async function save(){if(!edit||saving)return;setSaving(true);setMessage("");try{
  clearDraftTimer();
  await saveLocalDocument(scope,actorId,edit.group,edit.fields,edit.existing);
  await draftWrites.current.catch(()=>{});
  if(edit.draftKey&&!recovery)await deleteDocumentDraft(scope,edit.draftKey).catch(()=>{});
  if(editRef.current?.draftKey!==edit.draftKey){void drainDocuments(scope).catch(()=>{});return;}
  skipDraft.current=true;
  setClass(edit.group.classId);setSubject(edit.group.subjectId);setKind(edit.group.kind);setArchived(edit.fields.archived);setPeriod("");setSearch("");close();
  void drainDocuments(scope).catch(()=>{});
 }catch(error){setMessage(msg(error));}finally{setSaving(false);}}
 async function change(record:SchoolDocument,operation:"save"|"delete",fields=documentFields(record)){
  if(operation==="delete"&&!window.confirm("Delete this document?"))return;
  setMessage("");try{await saveLocalDocument(scope,actorId,record,fields,record,operation);void drainDocuments(scope).catch(()=>{});}catch(error){setMessage(msg(error));}
 }
 const [working,setWorking]=useState("");
 async function resolve(entry:DocumentEntry,copy:boolean){
  if(working)return;setWorking(entry.key);setMessage("");
  try{if(copy){await keepDocumentCopy(scope,actorId,entry);setMessage("Local copy created. The original is unchanged.");void drainDocuments(scope).catch(()=>{});}
  else{if(!navigator.onLine){setMessage("Connect to use the school version.");return;}if(!window.confirm("Replace your unsent changes with the school's version?"))return;await useSchoolVersion(scope,entry);}}
  catch(error){setMessage(msg(error));}finally{setWorking("");}
 }
 return <div className="docs-workspace ba-page">
  <style>{css}</style>
  <nav className="docs-tabs" aria-label="Document type">{kinds.filter(k=>k.kind!=="question_bank").map(k=><button type="button" key={k.kind} className={k.kind==="test"?testsTab?"docs-active":"":kind===k.kind?"docs-active":""} onClick={()=>selectKind(k.kind)}>{k.label}</button>)}</nav>
  {testsTab&&<div className="docs-test-tabs" role="group" aria-label="Tests workspace"><button type="button" className={kind==="test"?"docs-active":""} onClick={()=>selectKind("test")}>Papers</button><button type="button" className={kind==="question_bank"?"docs-active":""} onClick={()=>selectKind("question_bank")}>Question Bank</button></div>}
  <div className="docs-trail">{classId&&<button type="button" onClick={()=>{setClass("");setSubject("");}}>← Classes</button>}{classId&&<strong>{classes.find(c=>c[0]===classId)?.[1]}</strong>}{subjectId&&<><button type="button" onClick={()=>setSubject("")}>← Subjects</button><strong>{subjects.find(s=>s.subjectId===subjectId)?.subjectName}</strong></>}{!classId&&<strong>Classes</strong>}{group&&<button type="button" className="docs-new" onClick={newDocument}>+ New {type.singular}</button>}</div>
  {!modal&&message&&<div className="docs-message" role="status">{message}<button type="button" onClick={()=>setMessage("")} aria-label="Dismiss message">×</button></div>}
  {!classId?<div className="docs-grid">{classes.map(([id,name])=><button type="button" key={id} className="docs-card" onClick={()=>{setClass(id);setSubject("");}}><span className="docs-icon">🏫</span><span><strong>{name}</strong><small>{pairs.filter(p=>p.classId===id).length} subjects</small></span><span className="docs-arrow">›</span></button>)}{!classes.length&&<p className="docs-muted">No class subjects available.</p>}</div>
   :!subjectId?<div className="docs-grid">{subjects.map(s=><button type="button" key={s.subjectId} className="docs-card" onClick={()=>setSubject(s.subjectId)}><span className="docs-icon">{type.icon}</span><strong>{s.subjectName}</strong><span className="docs-arrow">›</span></button>)}{!subjects.length&&<p className="docs-muted">No subjects available.</p>}</div>
   :group?<><div className="docs-trail docs-filters"><span>{archived?"Archived":type.label}{period?" · "+periodName(period):""}{search?" · "+search:""}</span><button type="button" onClick={()=>setModal("filter")}>Filter</button></div>
   <div className="docs-grid">{visible.map(e=><article className="docs-card docs-record" key={e.key}>
     <button type="button" className="docs-record-open" onClick={()=>{if(!e.record.isDeleted)open(e.record);}}><span className="docs-icon">{type.icon}</span><span><strong>{e.record.title}</strong><small>{[e.record.category,periodName(e.record.academicPeriodId),e.record.questionSet?questionCount(e.record.questionSet)+" questions · "+questionSetMarks(e.record.questionSet)+" marks":""].filter(Boolean).join(" · ")}</small></span><span className="docs-arrow">›</span></button>
     {e.pending.length>0&&<small className="docs-muted">{e.issue??"Saved on this device"}</small>}
     {e.issue?<div className="docs-actions"><button type="button" disabled={!!working} onClick={()=>void resolve(e,true)}>Keep a copy</button><button type="button" disabled={!!working} onClick={()=>void resolve(e,false)}>Use school version</button>{!e.record.isDeleted&&<button type="button" onClick={()=>openExport(e.record)}>Download local copy</button>}</div>:<div className="docs-actions"><button type="button" onClick={()=>open(e.record)}>Edit</button><button type="button" onClick={()=>duplicate(e.record)}>Duplicate</button><button type="button" onClick={()=>openExport(e.record)}>Download</button><button type="button" onClick={()=>void change(e.record,"save",{...documentFields(e.record),archived:!e.record.archived})}>{e.record.archived?"Restore":"Archive"}</button><button type="button" className="docs-danger" onClick={()=>void change(e.record,"delete")}>Delete</button></div>}
   </article>)}{!visible.length&&<p className="docs-muted">{archived?"No archived documents.":`No ${type.label.toLowerCase()} yet.`}</p>}</div></>:<p className="docs-muted">Choose a class subject.</p>}
  {modal&&<BranchViewportPortal themeSourceClass=".docs-workspace" onEscape={close}><div className="ba-modal-backdrop" onClick={close}><section className={"ba-modal docs-modal"+(modal==="edit"&&edit?.fields.questionSet?" docs-structured-modal":"")} role="dialog" aria-modal="true" aria-label={modal==="edit"?(edit?.existing?"Edit":"New")+" "+type.singular:modal==="filter"?"Filters":modal==="export"?"Download document":modal==="print"?"Print documents":"More"} onClick={e=>e.stopPropagation()}>
   <header className="ba-modal-head docs-modal-head"><h2>{modal==="edit"?(edit?.existing?"Edit":"New")+" "+type.singular:modal==="filter"?"Filters":modal==="export"?"Download document":modal==="print"?"Print documents":"More"}</h2><button className="ba-modal-close" aria-label="Close" type="button" onClick={close}>×</button></header>
   {message&&<p className="docs-message" role="status">{message}</p>}
   {modal==="edit"&&edit&&<form onSubmit={e=>{e.preventDefault();void save();}}>
    <div className="docs-form-grid"><label>Class<select value={edit.group.classId} disabled={!!edit.existing} onChange={e=>{const id=e.target.value;setEdit({...edit,group:{...edit.group,classId:id,subjectId:pairs.find(p=>p.classId===id)?.subjectId??""}});}}>{classes.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label>Subject<select value={edit.group.subjectId} disabled={!!edit.existing} onChange={e=>setEdit({...edit,group:{...edit.group,subjectId:e.target.value}})}>{pairs.filter(p=>p.classId===edit.group.classId).map(p=><option key={p.subjectId} value={p.subjectId}>{p.subjectName}</option>)}</select></label>
    <label>Academic period<select value={edit.fields.academicPeriodId} onChange={e=>setEdit({...edit,fields:{...edit.fields,academicPeriodId:e.target.value}})}><option value="">Any period</option>{periods.map(p=><option key={String(p.id)} value={String(p.id)}>{periodName(String(p.id))}</option>)}</select></label>
    {edit.group.kind==="test"&&<label>Test type<select value={edit.fields.category} onChange={e=>setEdit({...edit,fields:{...edit.fields,category:e.target.value}})}>{TEST_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>}</div>
    {draftNotice&&<small className="docs-muted" role="status">{draftNotice}</small>}
    {recovery&&<div className="docs-actions docs-draft-recovery"><span>Another local draft is available.</span><button type="button" onClick={restoreDraftCopy}>Open as copy</button><button type="button" onClick={()=>void discardRecovery()}>Discard local draft</button></div>}
    {edit.group.kind==="test"&&!edit.fields.questionSet&&<div className="docs-actions docs-mode"><button type="button" onClick={useStructuredTest}>Organize as questions</button></div>}
    {edit.group.kind==="test"&&edit.fields.questionSet&&!edit.existing&&questionCount(edit.fields.questionSet)===0&&<div className="docs-actions docs-mode"><button type="button" onClick={useFreeformTest}>Use freeform editor</button></div>}
    {edit.fields.questionSet?<QuestionPaperEditor key={edit.draftKey} school={brandInfo.school} branch={brandInfo.branch} branding={branding} scope={scope} group={edit.group} relations={relations} currentDocumentId={edit.existing?.id} title={edit.fields.title} value={edit.fields.questionSet}
      onTitleChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,title:value}}:current)}
      onChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,richContent:undefined,body:questionSetPlainText(value),questionSet:value}}:current)}/>:<RichDocumentEditor key={edit.draftKey} title={edit.fields.title} body={edit.fields.body} content={edit.fields.richContent}
      bodyLabel={edit.group.kind==="test"?"Questions":edit.group.kind==="lesson_note"?"Lesson notes":"Description"}
      onTitleChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,title:value}}:current)}
      onContentChange={value=>setEdit(current=>current?{...current,fields:{...current.fields,body:richPlainText(value),richContent:value}}:current)}/>}
    {kind==="material"&&<label>Resource link (optional)<input type="url" maxLength={2048} value={edit.fields.url} onChange={e=>setEdit({...edit,fields:{...edit.fields,url:e.target.value}})}/></label>}
    {exportActions()}
    {kind==="material"&&edit.fields.url&&/^https?:\/\//i.test(edit.fields.url)&&<a href={edit.fields.url} target="_blank" rel="noopener noreferrer">Open resource</a>}
    <footer className="docs-actions"><button type="button" onClick={close}>Cancel</button><button type="submit" className="docs-primary" disabled={saving}>{saving?"Saving…":"Save"}</button></footer>
   </form>}
   {modal==="export"&&edit&&<div><h3 className="docs-export-title">{edit.fields.title}</h3>{exportActions()}<footer className="docs-actions"><button type="button" onClick={close}>Close</button></footer></div>}
   {modal==="print"&&<div className="docs-print-list">{visible.filter(e=>!e.record.isDeleted).map(e=><button type="button" key={e.key} onClick={()=>printRecord(e.record)}>{e.record.title} · Print / PDF</button>)}</div>}
   {modal==="filter"&&<div><label>Search<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Academic period<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="">All periods</option>{periods.map(p=><option key={String(p.id)} value={String(p.id)}>{periodName(String(p.id))}</option>)}</select></label><label className="docs-check"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/> Archived documents</label><footer className="docs-actions"><button type="button" onClick={()=>{setSearch("");setPeriod("");setArchived(false);}}>Clear</button><button type="button" className="docs-primary" onClick={close}>Done</button></footer></div>}
   {modal==="more"&&<div className="docs-actions"><button type="button" onClick={()=>{close();void refresh();}} disabled={!group||refreshing}>Refresh documents</button><button type="button" onClick={close}>Close</button></div>}
  </section></div></BranchViewportPortal>}
 </div>;
}
const css=`
.docs-workspace{width:100%;min-width:0;padding:6px;box-sizing:border-box;color:var(--text,#172033)}
.docs-workspace button,.docs-modal button{font:inherit;font-size:12px;font-weight:700;cursor:pointer;color:var(--text,#172033);background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:9px;padding:8px 12px}
.docs-workspace button:disabled,.docs-modal button:disabled{opacity:.55;cursor:default}
.docs-tabs{display:flex;gap:5px;overflow:auto;position:sticky;top:0;background:var(--eds-shell-bg,var(--surface,#fff));z-index:20;padding:4px 0 6px}
.docs-tabs button{white-space:nowrap;min-height:33px}
.docs-tabs button.docs-active,.docs-test-tabs button.docs-active{color:var(--text,#172033);border-color:var(--primary-color,#8a38cb);background:color-mix(in srgb,var(--primary-color,#8a38cb) 12%,var(--surface,#fff))}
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
.docs-modal footer{margin-top:12px}
.docs-draft-recovery{justify-content:flex-start;font-size:12px;margin:5px 0}
.docs-export-actions{justify-content:flex-start;border-top:1px solid var(--border,#d4dae3);padding-top:9px;margin:12px 0 0}
.docs-print-list{display:grid;gap:7px}.docs-print-list button{text-align:left;overflow-wrap:anywhere}
.docs-export-title{font-size:14px;margin:0 0 10px;overflow-wrap:anywhere}
@media(max-width:640px){.docs-grid{grid-template-columns:1fr}.docs-form-grid{grid-template-columns:1fr}.docs-workspace .docs-card{min-height:100px}.docs-modal{padding:12px}}
`;
