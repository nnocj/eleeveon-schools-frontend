"use client";
import {resolveBankSelection,type BankQuestion} from "./question-bank-tools";
import {canReuseFrom,reusableParts,sameReusablePart,type ReusablePart} from "./document-reuse";
import {validatePageLayout} from "./page-layout";
import Dexie, { type Table } from "dexie";
import {acknowledgeDocument,draftWriteDecision,isDocumentQueueHead,issueForCurrentHead,matchesDocumentAcknowledgement,sameDocumentRevision,shouldRefreshDocumentVisit} from "./document-integration";
import { MATERIAL_FORMAT_VERSION, MATERIAL_MAX_BYTES, materialMime, safeMaterialName, sameMaterialFile, validateMaterialAttachment, validateMaterialInfo, validMaterialHeader, type MaterialAttachment } from "./material-model";
import { db } from "../db/db";
import { LESSON_FORMAT_VERSION, validateLessonPlan } from "./lesson-plan";
import { EXAM_FORMAT_VERSION } from "./exam-layout";
import { QUESTION_FORMAT_VERSION, validateQuestionSet, usesExamFormat,type Question } from "./question-set";
import { RICH_FORMAT_VERSION, validateRichDocument } from "./rich-document";
import { syncHttp } from "../sync/syncHttp";
import { assertAccountId } from "../sync/syncConfig";
import { readFinancePortalMembership } from "../sync/financePortalMembership";
import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from "../auth/sessionGeneration";
import { canAccessGroup, canCreateDocument, DOCUMENT_ATTRIBUTION_VERSION, documentFields, fieldsFor, groupKey, parseCommand, prepareDocument, sameGroup, sameTenant, scopeKey, validPeriod, type DocumentCommand, type DocumentFields, type DocumentGroup, type DocumentReadResponse, type DocumentScope, type DocumentWriteResponse, type Relation, type Relations, type SchoolDocument } from "./document-model";

export type DocumentEntry = {
 key:string; scope:string; group:string;
 confirmed?:SchoolDocument; record:SchoolDocument; pending:DocumentCommand[];
 issue?:string;
 /** Mutation IDs whose new original file must reach storage before acknowledgement. */
 fileUploads?:string[];
};
export type LocalDocumentDraft={key:string;scope:string;group:DocumentGroup;fields:DocumentFields;sourceVersion:number;sourceUpdatedAt?:number;updatedAt:number};
type MaterialFileCache={key:string;scope:string;attachment:MaterialAttachment;blob:Blob;updatedAt:number};
class DocumentsDb extends Dexie {
 entries!:Table<DocumentEntry,string>;
 drafts!:Table<LocalDocumentDraft,string>;
 files!:Table<MaterialFileCache,string>;
 constructor(){super("EleeveonDocumentsCloud_v1");this.version(1).stores({entries:"key,scope,[scope+group]"});this.version(2).stores({entries:"key,scope,[scope+group]",drafts:"key,scope"});this.version(3).stores({entries:"key,scope,[scope+group]",drafts:"key,scope",files:"key,scope"});}
}
export const documentsDb=new DocumentsDb();
const entryKey=(scope:DocumentScope,id:string)=>JSON.stringify([scopeKey(scope),id]);
// A confirmed server denial supersedes the device's possibly stale assignment
// list for the rest of this app session. A successful authorised read clears it.
const deniedGroups=new Set<string>(),accessListeners=new Set<()=>void>();
let accessRevision=0;
const accessKey=(scope:DocumentScope,group:DocumentGroup)=>JSON.stringify([scopeKey(scope),groupKey(group)]);
export function documentGroupDenied(scope:DocumentScope,group:DocumentGroup){return deniedGroups.has(accessKey(scope,group));}
export function documentAccessRevision(){return accessRevision;}
export function subscribeDocumentAccessChanges(listener:()=>void){accessListeners.add(listener);return ()=>{accessListeners.delete(listener);};}
function setDocumentGroupDenied(scope:DocumentScope,group:DocumentGroup,denied:boolean){
 const key=accessKey(scope,group);if(deniedGroups.has(key)===denied)return;
 if(denied)deniedGroups.add(key);else deniedGroups.delete(key);
 accessRevision++;for(const listener of accessListeners)listener();
}
function assertDocumentGroupAllowed(scope:DocumentScope,group:DocumentGroup){
 if(documentGroupDenied(scope,group))throw Error("Access to this subject changed. Refresh after access is restored.");
}
export async function readRelations(scope:DocumentScope):Promise<Relations>{
 const read=async(name:string)=> (await db.table(name).where("accountId").equals(scope.accountId).toArray() as Relation[]).filter(r=>sameTenant(r,scope));
 const [classes,subjects,classSubjects,academicPeriods,schoolBranchSettings,academicStructures]=await Promise.all(["classes","subjects","classSubjects","academicPeriods","schoolBranchSettings","academicStructures"].map(read));
 return {classes,subjects,classSubjects,academicPeriods,schoolBranchSettings,academicStructures};
}
function guardFor(scope:DocumentScope){
 const generation=getSessionGeneration();
 return ()=>{
  const accountId=assertAccountId(), m=readFinancePortalMembership(accountId);
  if(!isSessionGenerationCurrent(generation)||scopeKey({accountId,membershipId:m.membershipId,schoolId:m.schoolId??"",branchId:m.branchId??"",role:m.role as DocumentScope["role"],teacherId:m.role==="teacher"?m.teacherId??"":""})!==scopeKey(scope))throw Error("Workspace changed.");
 };
}
const materialCacheKey=(scope:DocumentScope,a:MaterialAttachment)=>JSON.stringify([scopeKey(scope),a.id,a.sha256]);
const hashFile=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
async function cachedFile(scope:DocumentScope,a:MaterialAttachment){
 const file=await documentsDb.files.get(materialCacheKey(scope,a));
 return file&&sameMaterialFile(file.attachment,a)&&file.blob instanceof Blob&&file.blob.size===a.sizeBytes?file.blob:undefined;
}
export async function stageMaterialFile(scope:DocumentScope,group:DocumentGroup,file:File):Promise<MaterialAttachment>{
 const guard=guardFor(scope);guard();
 assertDocumentGroupAllowed(scope,group);
 if(group.kind!=="material"||!canAccessGroup(scope,group,await readRelations(scope)))throw Error("Choose an assigned class subject.");
 guard();
 if(file.size<1||file.size>MATERIAL_MAX_BYTES)throw Error("Choose a non-empty file up to 8 MB, or use a link for a larger resource.");
 const name=safeMaterialName(file.name),mimeType=materialMime(name),bytes=await file.arrayBuffer();
 if(!validMaterialHeader(name,new Uint8Array(bytes)))throw Error("The file does not match its file type.");
 const a=validateMaterialAttachment({id:crypto.randomUUID(),name,mimeType,sizeBytes:file.size,sha256:await hashFile(bytes)});
 guard();await documentsDb.files.put({key:materialCacheKey(scope,a),scope:scopeKey(scope),attachment:a,blob:new Blob([bytes],{type:mimeType}),updatedAt:Date.now()});guard();
 return a;
}
type MaterialFileResponse={identity:DocumentScope;documentId:string;attachment:MaterialAttachment;url?:string};
function verifiedFileResponse(scope:DocumentScope,id:string,a:MaterialAttachment,response:MaterialFileResponse){
 if(scopeKey(response.identity)!==scopeKey(scope)||response.documentId!==id||!sameMaterialFile(validateMaterialAttachment(response.attachment),a))throw Error("Unexpected school file response.");
}
async function ensureMaterialFile(scope:DocumentScope,record:SchoolDocument):Promise<Blob>{
 const guard=guardFor(scope);guard();
 assertDocumentGroupAllowed(scope,record);
 if(record.kind!=="material"||record.isDeleted||!sameTenant(record,scope)||!canAccessGroup(scope,record,await readRelations(scope)))throw Error("This resource is no longer available.");
 guard();
 const a=validateMaterialAttachment(record.materialInfo?.attachment);
 const hit=await cachedFile(scope,a);guard();if(hit)return hit;
 if(!navigator.onLine)throw Error("Connect once to download this file for offline use.");
 const response=await syncHttp<MaterialFileResponse>("/sync/documents/file/download",{method:"POST",body:{accountId:scope.accountId,membershipId:scope.membershipId,documentId:record.id,attachmentId:a.id}});
 guard();verifiedFileResponse(scope,record.id,a,response);
 if(!response.url)throw Error("The school file is unavailable.");
 const signed=new URL(response.url);if(signed.protocol!=="https:"||signed.username||signed.password)throw Error("Invalid school file URL.");
 // The signed link is used once, never persisted as an attachment URL.
 const controller=new AbortController(),unregister=registerSessionAbortController(controller);
 let bytes:ArrayBuffer;
 try{
  const transfer=await fetch(signed.href,{credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:controller.signal});
  guard();if(!transfer.ok)throw Error("The file is not yet available on this device.");
  bytes=await transfer.arrayBuffer();
 }finally{unregister();}
 if(bytes.byteLength!==a.sizeBytes||await hashFile(bytes)!==a.sha256)throw Error("The downloaded file did not pass verification.");
 const blob=new Blob([bytes],{type:a.mimeType});
 guard();await documentsDb.files.put({key:materialCacheKey(scope,a),scope:scopeKey(scope),attachment:a,blob,updatedAt:Date.now()});guard();
 return blob;
}
export async function prepareMaterialCopy(scope:DocumentScope,record:SchoolDocument){
 if(!record.materialInfo?.attachment)return;
 if(record.isDeleted){
  const guard=guardFor(scope);guard();
  if(!sameTenant(record,scope)||!canAccessGroup(scope,record,await readRelations(scope)))throw Error("This resource is no longer available.");
  guard();if(!await cachedFile(scope,record.materialInfo.attachment))throw Error("The local original is no longer available.");guard();return;
 }
 await ensureMaterialFile(scope,record);
}
export async function previewMaterialMedia(scope:DocumentScope,record:SchoolDocument){
 const a=record.materialInfo?.attachment;
 if(!a||!(/^(image|video|audio)\//.test(a.mimeType)))throw Error("Use Download original for this file type.");
 const guard=guardFor(scope);const blob=await ensureMaterialFile(scope,record);guard();
 return URL.createObjectURL(blob);
}
export async function downloadMaterialFile(scope:DocumentScope,record:SchoolDocument){
 const guard=guardFor(scope);const blob=await ensureMaterialFile(scope,record);guard();
 const a=record.materialInfo!.attachment!;
 const url=URL.createObjectURL(blob),link=document.createElement("a");
 // Always download, never navigate to arbitrary inline file contents.
 link.href=url;link.download=a.name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const draftStorageKey=(scope:DocumentScope,key:string)=>JSON.stringify([scopeKey(scope),key]);
export async function readDocumentDraft(scope:DocumentScope,key:string){
 const guard=guardFor(scope);guard();const draft=await documentsDb.drafts.get(draftStorageKey(scope,key));guard();
 if(!draft)return undefined;
 const relations=await readRelations(scope);guard();
 return !documentGroupDenied(scope,draft.group)&&canAccessGroup(scope,draft.group,relations)?draft:undefined;
}
export function documentDraftLogicalKey(draft:LocalDocumentDraft):string{
 const decoded=JSON.parse(draft.key) as unknown;
 if(!Array.isArray(decoded)||decoded.length!==2||decoded[0]!==draft.scope||typeof decoded[1]!=="string")throw Error("Invalid local draft.");
 return decoded[1];
}
export async function listDocumentDrafts(scope:DocumentScope,group:DocumentGroup){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();
 if(documentGroupDenied(scope,group)||!canAccessGroup(scope,group,relations))return [];
 const rows=await documentsDb.drafts.where("scope").equals(scopeKey(scope)).toArray();guard();
 return rows.filter(r=>sameGroup(group,r.group)).sort((a,b)=>b.updatedAt-a.updatedAt);
}
export async function saveDocumentDraft(scope:DocumentScope,key:string,group:DocumentGroup,fields:DocumentFields,sourceVersion:number,expectedUpdatedAt?:number,sourceUpdatedAt?:number){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();assertDocumentGroupAllowed(scope,group);if(!canAccessGroup(scope,group,relations))throw Error("This class subject is no longer available.");
 if(fields.pageLayout)validatePageLayout(fields.pageLayout);
 if(fields.richContent)validateRichDocument(fields.richContent);
 if(fields.questionSet)validateQuestionSet(fields.questionSet);
 if(fields.lessonPlan)validateLessonPlan(fields.lessonPlan);
 if(fields.materialInfo)validateMaterialInfo(fields.materialInfo);
 return documentsDb.transaction("rw",documentsDb.drafts,async()=>{
  guard();
  const next={group,fields,sourceVersion,sourceUpdatedAt};
  const existing=await documentsDb.drafts.get(draftStorageKey(scope,key));guard();
  const decision=draftWriteDecision(existing,next,expectedUpdatedAt);
  if(decision==="same"&&existing)return {key,updatedAt:existing.updatedAt};
  const target=decision==="fork"?"recovered:"+crypto.randomUUID():key;
  const updatedAt=Math.max(Date.now(),(existing?.updatedAt??0)+1);
  await documentsDb.drafts.put({key:draftStorageKey(scope,target),scope:scopeKey(scope),...next,updatedAt});guard();
  return {key:target,updatedAt};
 });
}
export async function deleteDocumentDraft(scope:DocumentScope,key:string,expectedUpdatedAt?:number){
 const guard=guardFor(scope);guard();
 return documentsDb.transaction("rw",documentsDb.drafts,async()=>{
  guard();const current=await documentsDb.drafts.get(draftStorageKey(scope,key));guard();
  if(current&&current.updatedAt===expectedUpdatedAt){await documentsDb.drafts.delete(current.key);guard();return true;}
  return false;
 });
}
export async function listDocuments(scope:DocumentScope,group:DocumentGroup){
 return documentsDb.entries.where("[scope+group]").equals([scopeKey(scope),groupKey(group)]).toArray();
}
/** Read only currently authorised cached fragments; no automatic network fetch. */
export async function listReusableDocumentParts(scope:DocumentScope,destination:DocumentGroup,source:DocumentGroup,currentDocumentId?:string,includeArchived=false){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();
 assertDocumentGroupAllowed(scope,destination);assertDocumentGroupAllowed(scope,source);
 const ctx={scope,group:destination,relations,currentDocumentId};
 if(!canReuseFrom(ctx,source))return [];
 const entries=await listDocuments(scope,source);guard();
 return reusableParts(ctx,source,entries,includeArchived);
}
/** Recheck membership, assignments and the exact current source before insertion. */
export async function resolveReusableDocumentPart(scope:DocumentScope,destination:DocumentGroup,source:DocumentGroup,selected:ReusablePart,currentDocumentId?:string,includeArchived=false){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();
 assertDocumentGroupAllowed(scope,destination);assertDocumentGroupAllowed(scope,source);
 const ctx={scope,group:destination,relations,currentDocumentId};
 if(!canReuseFrom(ctx,source))throw Error("This class subject is no longer available.");
 const entry=await documentsDb.entries.get(entryKey(scope,selected.recordId));guard();
 const matches=reusableParts(ctx,source,entry?[entry]:[],includeArchived);
 const selectedCurrent=matches.find(p=>sameReusablePart(p,selected));
 if(!selectedCurrent)throw Error("The source document changed or is unavailable. Select it again.");
 return selectedCurrent;
}
export async function refreshReusableDocumentParts(scope:DocumentScope,destination:DocumentGroup,source:DocumentGroup){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();
 if(!canReuseFrom({scope,group:destination,relations},source))throw Error("This class subject is no longer available.");
 const result=await refreshDocuments(scope,source);guard();return result;
}
/** Full questions (including the teacher key) may only be copied into a
 * teacher/admin test or question collection. Read local data after checking
 * current assignments; never expose an entire record to the fragment panel. */
export async function listQuestionCopySources(scope:DocumentScope,destination:DocumentGroup,source:DocumentGroup,currentDocumentId?:string){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();
 assertDocumentGroupAllowed(scope,destination);assertDocumentGroupAllowed(scope,source);
 if(!["test","question_bank"].includes(destination.kind)||!["test","question_bank"].includes(source.kind)||!canReuseFrom({scope,group:destination,relations},source))return [];
 const entries=await listDocuments(scope,source);guard();
 return entries.filter(e=>e.scope===scopeKey(scope)&&e.group===groupKey(source)&&sameTenant(e.record,scope)&&sameGroup(e.record,source)&&e.record.id!==currentDocumentId&&!e.record.isDeleted&&!e.record.archived&&!e.issue&&!!e.record.questionSet);
}
/** Resolve the entire selection from a single local read. Recheck current
 * assignments after that read; no partial append if any selected row changed. */
export async function resolveQuestionCopyBatch(scope:DocumentScope,destination:DocumentGroup,source:DocumentGroup,selection:readonly BankQuestion[],currentDocumentId?:string){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();
 assertDocumentGroupAllowed(scope,destination);assertDocumentGroupAllowed(scope,source);
 if(!["test","question_bank"].includes(destination.kind)||!["test","question_bank"].includes(source.kind)||!canReuseFrom({scope,group:destination,relations},source))throw Error("This question source is unavailable.");
 if(!selection.length||selection.length>100)throw Error("Choose up to 100 source questions.");
 const keys=[...new Set(selection.map(q=>q.recordId))].map(id=>entryKey(scope,id));
 const entries=(await documentsDb.entries.bulkGet(keys)).filter((e):e is DocumentEntry=>!!e);guard();
 const latestRelations=await readRelations(scope);guard();
 return resolveBankSelection({scope,group:destination,relations:latestRelations,currentDocumentId},source,entries,selection);
}
export async function resolveQuestionCopySource(scope:DocumentScope,destination:DocumentGroup,source:DocumentGroup,selected:SchoolDocument,question:Question,currentDocumentId?:string){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();
 assertDocumentGroupAllowed(scope,destination);assertDocumentGroupAllowed(scope,source);
 if(!["test","question_bank"].includes(destination.kind)||!["test","question_bank"].includes(source.kind)||!canReuseFrom({scope,group:destination,relations},source)||selected.id===currentDocumentId)throw Error("This question source is unavailable.");
 const entry=await documentsDb.entries.get(entryKey(scope,selected.id));guard();
 const r=entry?.record;
 if(!entry||!r||entry.scope!==scopeKey(scope)||entry.group!==groupKey(source)||entry.issue||!sameTenant(r,scope)||!sameGroup(r,source)||r.archived||r.isDeleted||r.version!==selected.version||r.updatedAt!==selected.updatedAt||!r.questionSet)throw Error("The source changed. Choose the question again.");
 const q=validateQuestionSet(r.questionSet).sections.flatMap(s=>s.questions).find(q=>q.id===question.id);
 if(!q||JSON.stringify(q)!==JSON.stringify(question))throw Error("The source question changed. Choose it again.");
 return q;
}
export async function saveLocalDocumentRecord(scope:DocumentScope,actorId:string,group:DocumentGroup,fields:DocumentFields,existing?:SchoolDocument,operation:"save"|"delete"="save",actorName=""){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();assertDocumentGroupAllowed(scope,group);
 if(!canAccessGroup(scope,group,relations))throw Error("Choose an assigned class subject.");
 if(!existing&&operation==="save"&&!canCreateDocument(scope,group,relations))throw Error("Choose an available class subject for a new document.");
 if(operation==="save"&&(!existing||existing.academicPeriodId!==fields.academicPeriodId)&&!validPeriod(scope,fields.academicPeriodId,relations))throw Error("Choose a valid academic period.");
 const id=existing?.id??crypto.randomUUID(), key=entryKey(scope,id);
 const committed=await documentsDb.transaction("rw",[documentsDb.entries,documentsDb.files],async()=>{
  guard();
  const old=await documentsDb.entries.get(key);
  if(existing&&(!old||!sameDocumentRevision(old.record,existing)||old.record.isDeleted))throw Error("This document has changed.");
  if(old?.issue)throw Error("Keep a copy or resolve the unsent change first.");
  const command=parseCommand({id,mutationId:crypto.randomUUID(),expectedVersion:old?.record.version??0,group,operation,richFormatVersion:RICH_FORMAT_VERSION,fields:fieldsFor(group.kind,fields)});
  const record=prepareDocument(scope,actorId,command,old?.record,Date.now(),actorName);
  const a=record.materialInfo?.attachment;
  const upload=operation==="save"&&!!a&&!sameMaterialFile(a,old?.record.materialInfo?.attachment);
  if(upload&&!await cachedFile(scope,a!))throw Error("Select or download the original file before saving the copy.");
  guard();await documentsDb.entries.put({key,scope:scopeKey(scope),group:groupKey(group),confirmed:old?.confirmed,record,pending:[...(old?.pending??[]),command],fileUploads:[...(old?.fileUploads??[]),...(upload?[command.mutationId]:[])]});
  return record;
 });
 guard();
 return committed;
}
/** Keep the established id-only entry point for callers that do not edit in place. */
export async function saveLocalDocument(scope:DocumentScope,actorId:string,group:DocumentGroup,fields:DocumentFields,existing?:SchoolDocument,operation:"save"|"delete"="save",actorName=""){
 return (await saveLocalDocumentRecord(scope,actorId,group,fields,existing,operation,actorName)).id;
}
const locks=new Map<string,Promise<unknown>>();
function exclusive<T>(scope:DocumentScope,work:()=>Promise<T>):Promise<T>{
 const key=scopeKey(scope), previous=locks.get(key)??Promise.resolve();
 const next=previous.catch(()=>{}).then(async ():Promise<T>=>{
  // Web Locks serialises this membership across tabs when supported.
  const manager=typeof navigator!=="undefined"?navigator.locks:undefined;
  return manager?await manager.request("eleeveon-documents:"+key,{mode:"exclusive"},work):await work();
 });
 locks.set(key,next);
 void next.finally(()=>{if(locks.get(key)===next)locks.delete(key);}).catch(()=>{});
 return next;
}
const lastVisitRefresh=new Map<string,number>();
const runningVisitRefresh=new Map<string,Promise<boolean>>();
const visitRefreshKey=(scope:DocumentScope,group:DocumentGroup)=>JSON.stringify([scopeKey(scope),groupKey(group)]);
export function refreshDocumentsOnVisit(scope:DocumentScope,group:DocumentGroup,force=false):Promise<boolean>{
 const key=visitRefreshKey(scope,group);
 const running=runningVisitRefresh.get(key);if(running)return running;
 if(!shouldRefreshDocumentVisit(lastVisitRefresh.get(key),Date.now(),navigator.onLine,document.visibilityState!=="hidden",force))return Promise.resolve(false);
 const next=drainDocuments(scope).then(()=>refreshDocuments(scope,group)).then(ok=>{
  if(ok)lastVisitRefresh.set(key,Date.now());return ok;
 });
 runningVisitRefresh.set(key,next);
 void next.finally(()=>{if(runningVisitRefresh.get(key)===next)runningVisitRefresh.delete(key);}).catch(()=>{});
 return next;
}
async function setCurrentDocumentIssue(scope:DocumentScope,key:string,command:DocumentCommand,issue:string,guard:()=>void){
 await documentsDb.transaction("rw",documentsDb.entries,async()=>{
  guard();const latest=await documentsDb.entries.get(key);guard();
  if(!latest||latest.scope!==scopeKey(scope))return;
  const next=issueForCurrentHead(latest,command,issue);if(next)await documentsDb.entries.put(next);
 });
}
const statusOf=(error:unknown)=>Number((error as {status?:number;statusCode?:number}|null)?.status??(error as {statusCode?:number}|null)?.statusCode);
export async function refreshDocuments(scope:DocumentScope,group:DocumentGroup):Promise<boolean>{
 if(!navigator.onLine)return false;
 const guard=guardFor(scope);
 return exclusive(scope,async()=>{
  guard();
  const incoming=new Map<string,SchoolDocument>();let cursor:string|undefined;
  const cached=new Map<string,SchoolDocument>();
  for(const e of await listDocuments(scope,group)){
   const record=e.confirmed??(!e.pending.length?e.record:undefined);
   if(record&&record.attributionVersion===DOCUMENT_ATTRIBUTION_VERSION&&!record.isDeleted&&sameTenant(record,scope)&&sameGroup(record,group)&&cached.size<1000)cached.set(record.id,record);
  }
  const knownVersions=Object.fromEntries(Array.from(cached,([id,record])=>[id,record.version]));
  let conditional=cached.size>0;
  for(let page=0;;page++){
   guard();
   if(page>=200)throw Error("Too many documents to refresh at once.");
   let result:DocumentReadResponse;
   try{
    const request=()=>syncHttp<DocumentReadResponse>("/sync/documents/read",{method:"POST",body:{accountId:scope.accountId,membershipId:scope.membershipId,group,...(cursor?{afterId:cursor}:{}),...(conditional?{knownVersions}:{})}});
    try{result=await request();}catch(error){if(!conditional||statusOf(error)!==400)throw error;guard();conditional=false;result=await request();}
   }
   catch(error){
    guard();
    if(statusOf(error)===403){
     setDocumentGroupDenied(scope,group,true);
     // Retain unsent work, but do not display stale server records after a denial.
     await documentsDb.transaction("rw",documentsDb.entries,async()=>{
      for(const e of await listDocuments(scope,group))if(e.pending.length)await documentsDb.entries.put({...e,confirmed:undefined,issue:"Access to this subject changed."});else await documentsDb.entries.delete(e.key);
     });
    }
    throw error;
   }
   guard();
   if(scopeKey(result.identity)!==scopeKey(scope)||!sameGroup(result.group,group))throw Error("Workspace changed.");
   for(const id of result.unchangedIds??[]){
    const record=cached.get(id);
    if(!record||!conditional)throw Error("Unexpected cached document response.");
    incoming.set(id,record);
   }
   for(const record of result.records){
    if(!sameTenant(record,scope)||!sameGroup(record,group)||record.isDeleted)throw Error("Unexpected document response.");
    incoming.set(record.id,record);
   }
   if(!result.nextCursor)break;
   if(result.nextCursor===cursor)throw Error("Invalid document cursor.");
   cursor=result.nextCursor;
  }
  await documentsDb.transaction("rw",documentsDb.entries,async()=>{
   guard();
   const local=await listDocuments(scope,group);
   for(const e of local){
    const server=incoming.get(e.record.id);
    incoming.delete(e.record.id);
    if(e.pending.length){
     // A refresh cannot acknowledge a write. Replay the same command first.
     if(!server||!e.confirmed||server.version>=e.confirmed.version)await documentsDb.entries.put({...e,confirmed:server,issue:e.issue==="Access to this subject changed."?undefined:e.issue});
    }else if(server){
     if(server.version>=e.record.version)await documentsDb.entries.put({...e,record:server,confirmed:server,issue:undefined});
    }else await documentsDb.entries.delete(e.key);
   }
   for(const record of incoming.values())await documentsDb.entries.put({key:entryKey(scope,record.id),scope:scopeKey(scope),group:groupKey(group),record,confirmed:record,pending:[]});
  });
  guard();setDocumentGroupDenied(scope,group,false);
  return true;
 });
}
const runningDrains=new Map<string,Promise<void>>();
const drainAgain=new Set<string>();
export async function drainDocuments(scope:DocumentScope):Promise<void>{
 if(!navigator.onLine)return Promise.resolve();
 const key=scopeKey(scope),existing=runningDrains.get(key);if(existing){drainAgain.add(key);return existing;}
 const next=drainDocumentsOnce(scope);
 runningDrains.set(key,next);
 void next.finally(()=>{if(runningDrains.get(key)===next){runningDrains.delete(key);if(drainAgain.delete(key)&&navigator.onLine)void drainDocuments(scope).catch(()=>{});}}).catch(()=>{});
 return next;
}
async function drainDocumentsOnce(scope:DocumentScope){
 if(!navigator.onLine)return;
 const guard=guardFor(scope);
 return exclusive(scope,async()=>{
  guard();
  const entries=await documentsDb.entries.where("scope").equals(scopeKey(scope)).filter(e=>e.pending.length>0&&!e.issue).toArray();
  let formatVerified=false,questionFormatVerified=false,examFormatVerified=false,lessonFormatVerified=false,materialFormatVerified=false;
  for(const entry of entries){
   for(let n=0;n<100;n++){
    guard();
    const e=await documentsDb.entries.get(entry.key), cmd=e?.pending[0];
    if(!e||!cmd||e.issue)break;
    const relations=await readRelations(scope);guard();
    if(!canAccessGroup(scope,cmd.group,relations)){await setCurrentDocumentIssue(scope,e.key,cmd,"Access to this subject changed.",guard);break;}
    if((cmd.fields.richContent||cmd.fields.pageLayout)&&!formatVerified||cmd.fields.questionSet&&!questionFormatVerified||usesExamFormat(cmd.fields.questionSet)&&!examFormatVerified||cmd.fields.lessonPlan&&!lessonFormatVerified||cmd.fields.materialInfo&&!materialFormatVerified){
     try{
      const capability=await syncHttp<{identity:DocumentScope;formatVersion:number;questionFormatVersion?:number;examFormatVersion?:number;lessonFormatVersion?:number;materialFormatVersion?:number}>("/sync/documents/format",{method:"POST",body:{accountId:scope.accountId,membershipId:scope.membershipId}});
      guard();if(scopeKey(capability.identity)!==scopeKey(scope)||capability.formatVersion!==RICH_FORMAT_VERSION)return;
      formatVerified=true;questionFormatVerified=capability.questionFormatVersion===QUESTION_FORMAT_VERSION;
      if(cmd.fields.questionSet&&!questionFormatVerified)return;
      examFormatVerified=capability.examFormatVersion===EXAM_FORMAT_VERSION;
      if(usesExamFormat(cmd.fields.questionSet)&&!examFormatVerified)return;
      lessonFormatVerified=capability.lessonFormatVersion===LESSON_FORMAT_VERSION;
      if(cmd.fields.lessonPlan&&!lessonFormatVerified)return;
      materialFormatVerified=capability.materialFormatVersion===MATERIAL_FORMAT_VERSION;
      if(cmd.fields.materialInfo&&!materialFormatVerified)return;
     }catch{guard();return;} // backend is rolling out or unreachable; keep the local queue
    }
    let response:DocumentWriteResponse;
    try{response=await syncHttp<DocumentWriteResponse>("/sync/documents/write",{method:"POST",body:{accountId:scope.accountId,membershipId:scope.membershipId,command:cmd}});}
    catch(error){
     guard();const code=statusOf(error);
     if([400,403,404,409,422].includes(code)){await setCurrentDocumentIssue(scope,e.key,cmd,code===409?"An edit was made on another device. Keep a copy or use the school version.":code===403?"Access to this subject changed.":"The document needs a correction before it can sync.",guard);break;}
     return; // offline/temporary/session failure: leave durable queue intact
    }
    guard();
    const record=response.record;
    if(scopeKey(response.identity)!==scopeKey(scope)||!sameTenant(record,scope)||!sameGroup(record,cmd.group)||record.id!==cmd.id||record.version!==cmd.expectedVersion+1)throw Error("Unexpected document response.");
    if(!matchesDocumentAcknowledgement(cmd,record)){
     await setCurrentDocumentIssue(scope,e.key,cmd,"The school copy differs. Your local work is preserved.",guard);return;
    }
    // Re-read the queue: another tab may already have acknowledged this command
    // or saved a newer attachment while a slow request was in flight.
    const liveEntry=await documentsDb.entries.get(e.key);guard();
    if(!liveEntry||!isDocumentQueueHead(liveEntry,cmd))continue;
    if(liveEntry.fileUploads?.includes(cmd.mutationId)&&!liveEntry.record.isDeleted&&sameMaterialFile(cmd.fields.materialInfo?.attachment,liveEntry.record.materialInfo?.attachment)){
     const a=cmd.fields.materialInfo?.attachment;
     const blob=a?await cachedFile(scope,a):undefined;guard();
     if(!a||!blob){await setCurrentDocumentIssue(scope,e.key,cmd,"The original file is missing on this device. Keep a copy of the resource details.",guard);break;}
     const form=new FormData();
     form.set("accountId",scope.accountId);form.set("membershipId",scope.membershipId);form.set("documentId",cmd.id);form.set("attachmentId",a.id);form.set("file",blob,a.name);
     try{
      const uploaded=await syncHttp<MaterialFileResponse>("/sync/documents/file/upload",{method:"POST",body:form});guard();verifiedFileResponse(scope,cmd.id,a,uploaded);
     }catch(error){
      guard();const code=statusOf(error);
      if([400,403,404,409,413,422].includes(code))await setCurrentDocumentIssue(scope,e.key,cmd,"The school file could not be uploaded. Keep a copy or use the school version.",guard);
      return; // keep the same pending mutation, even when metadata already exists
     }
    }
    await documentsDb.transaction("rw",documentsDb.entries,async()=>{
     guard();
     const latest=await documentsDb.entries.get(e.key);
     if(!latest)return;
     const acknowledged=acknowledgeDocument(latest,cmd,record);
     if(acknowledged)await documentsDb.entries.put(acknowledged);
    });
   }
  }
 });
}
export async function useSchoolVersion(scope:DocumentScope,entry:DocumentEntry){
 const guard=guardFor(scope);guard();
 // Fetch authoritative group before discarding; preserve local work on network failure.
 const refreshed=await refreshDocuments(scope,entry.record);guard();
 if(!refreshed)throw Error("The school copy is not available right now. Your local work is preserved.");
 await documentsDb.transaction("rw",documentsDb.entries,async()=>{
  guard();const e=await documentsDb.entries.get(entry.key);
  if(!e||!sameDocumentRevision(e.record,entry.record)||e.pending.map(c=>c.mutationId).join(",")!==entry.pending.map(c=>c.mutationId).join(","))throw Error("Document changed.");
  if(e.confirmed)await documentsDb.entries.put({...e,record:e.confirmed,pending:[],fileUploads:[],issue:undefined});
  else await documentsDb.entries.delete(e.key);
 });
}
export async function keepDocumentCopy(scope:DocumentScope,actorId:string,entry:DocumentEntry,actorName=""){
 await prepareMaterialCopy(scope,entry.record);
 return saveLocalDocument(scope,actorId,entry.record,{...documentFields(entry.record),title:(entry.record.title+" (copy)").slice(0,160)},undefined,"save",actorName);
}
