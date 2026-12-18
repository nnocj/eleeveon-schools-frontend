"use client";
import Dexie, { type Table } from "dexie";
import { db } from "../db/db";
import { EXAM_FORMAT_VERSION } from "./exam-layout";
import { QUESTION_FORMAT_VERSION, validateQuestionSet, usesExamFormat } from "./question-set";
import { RICH_FORMAT_VERSION, validateRichDocument } from "./rich-document";
import { syncHttp } from "../sync/syncHttp";
import { assertAccountId } from "../sync/syncConfig";
import { readFinancePortalMembership } from "../sync/financePortalMembership";
import { getSessionGeneration, isSessionGenerationCurrent } from "../auth/sessionGeneration";
import { canAccessGroup, documentFields, fieldsFor, groupKey, live, parseCommand, prepareDocument, sameGroup, sameTenant, scopeKey, validPeriod, type DocumentCommand, type DocumentFields, type DocumentGroup, type DocumentReadResponse, type DocumentScope, type DocumentWriteResponse, type Relation, type Relations, type SchoolDocument } from "./document-model";

export type DocumentEntry = {
 key:string; scope:string; group:string;
 confirmed?:SchoolDocument; record:SchoolDocument; pending:DocumentCommand[];
 issue?:string;
};
export type LocalDocumentDraft={key:string;scope:string;group:DocumentGroup;fields:DocumentFields;sourceVersion:number;updatedAt:number};
class DocumentsDb extends Dexie {
 entries!:Table<DocumentEntry,string>;
 drafts!:Table<LocalDocumentDraft,string>;
 constructor(){super("EleeveonDocumentsCloud_v1");this.version(1).stores({entries:"key,scope,[scope+group]"});this.version(2).stores({entries:"key,scope,[scope+group]",drafts:"key,scope"});}
}
export const documentsDb=new DocumentsDb();
const entryKey=(scope:DocumentScope,id:string)=>JSON.stringify([scopeKey(scope),id]);
export async function readRelations(scope:DocumentScope):Promise<Relations>{
 const read=async(name:string)=> (await db.table(name).where("accountId").equals(scope.accountId).toArray() as Relation[]).filter(r=>sameTenant(r,scope));
 const [classes,subjects,classSubjects,academicPeriods,schoolBranchSettings,academicStructures]=await Promise.all(["classes","subjects","classSubjects","academicPeriods","schoolBranchSettings","academicStructures"].map(read));
 return {classes,subjects,classSubjects,academicPeriods,schoolBranchSettings,academicStructures};
}
export function relationPairs(scope:DocumentScope,r:Relations){
 const pairs=new Map<string,{classId:string;subjectId:string;className:string;subjectName:string}>();
 for(const row of r.classSubjects){
  if(!live(row))continue;
  const g={classId:String(row.classId),subjectId:String(row.subjectId),kind:"test" as const};
  if(!canAccessGroup(scope,g,r))continue;
  const c=r.classes.find(x=>x.id===g.classId),s=r.subjects.find(x=>x.id===g.subjectId);
  pairs.set(JSON.stringify([g.classId,g.subjectId]),{classId:g.classId,subjectId:g.subjectId,className:String(c?.name??g.classId),subjectName:String(s?.name??g.subjectId)});
 }
 return [...pairs.values()].sort((a,b)=>a.className.localeCompare(b.className,undefined,{numeric:true})||a.subjectName.localeCompare(b.subjectName));
}
function guardFor(scope:DocumentScope){
 const generation=getSessionGeneration();
 return ()=>{
  const accountId=assertAccountId(), m=readFinancePortalMembership(accountId);
  if(!isSessionGenerationCurrent(generation)||scopeKey({accountId,membershipId:m.membershipId,schoolId:m.schoolId??"",branchId:m.branchId??"",role:m.role as DocumentScope["role"],teacherId:m.role==="teacher"?m.teacherId??"":""})!==scopeKey(scope))throw Error("Workspace changed.");
 };
}
const draftStorageKey=(scope:DocumentScope,key:string)=>JSON.stringify([scopeKey(scope),key]);
export async function readDocumentDraft(scope:DocumentScope,key:string){
 const guard=guardFor(scope);guard();const draft=await documentsDb.drafts.get(draftStorageKey(scope,key));guard();
 if(!draft)return undefined;
 const relations=await readRelations(scope);guard();
 return canAccessGroup(scope,draft.group,relations)?draft:undefined;
}
export async function saveDocumentDraft(scope:DocumentScope,key:string,group:DocumentGroup,fields:DocumentFields,sourceVersion:number){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();if(!canAccessGroup(scope,group,relations))throw Error("This class subject is no longer available.");
 if(fields.richContent)validateRichDocument(fields.richContent);
 if(fields.questionSet)validateQuestionSet(fields.questionSet);
 await documentsDb.drafts.put({key:draftStorageKey(scope,key),scope:scopeKey(scope),group,fields,sourceVersion,updatedAt:Date.now()});
 guard();
}
export async function deleteDocumentDraft(scope:DocumentScope,key:string){
 const guard=guardFor(scope);guard();await documentsDb.drafts.delete(draftStorageKey(scope,key));guard();
}
export async function listDocuments(scope:DocumentScope,group:DocumentGroup){
 return documentsDb.entries.where("[scope+group]").equals([scopeKey(scope),groupKey(group)]).toArray();
}
export async function saveLocalDocument(scope:DocumentScope,actorId:string,group:DocumentGroup,fields:DocumentFields,existing?:SchoolDocument,operation:"save"|"delete"="save"){
 const guard=guardFor(scope);guard();
 const relations=await readRelations(scope);guard();
 if(!canAccessGroup(scope,group,relations))throw Error("Choose an assigned class subject.");
 if(operation==="save"&&!validPeriod(scope,fields.academicPeriodId,relations))throw Error("Choose a valid academic period.");
 const id=existing?.id??crypto.randomUUID(), key=entryKey(scope,id);
 await documentsDb.transaction("rw",documentsDb.entries,async()=>{
  guard();
  const old=await documentsDb.entries.get(key);
  if(existing&&(!old||old.record.version!==existing.version||old.record.isDeleted))throw Error("This document has changed.");
  if(old?.issue)throw Error("Keep a copy or resolve the unsent change first.");
  const command=parseCommand({id,mutationId:crypto.randomUUID(),expectedVersion:old?.record.version??0,group,operation,fields:fieldsFor(group.kind,fields)});
  const record=prepareDocument(scope,actorId,command,old?.record,Date.now());
  await documentsDb.entries.put({key,scope:scopeKey(scope),group:groupKey(group),confirmed:old?.confirmed,record,pending:[...(old?.pending??[]),command]});
 });
 guard();
 return id;
}
const locks=new Map<string,Promise<void>>();
function exclusive(scope:DocumentScope,work:()=>Promise<void>){
 const key=scopeKey(scope), previous=locks.get(key)??Promise.resolve();
 const next=previous.catch(()=>{}).then(work);
 locks.set(key,next);
 void next.finally(()=>{if(locks.get(key)===next)locks.delete(key);}).catch(()=>{});
 return next;
}
const statusOf=(error:unknown)=>Number((error as {status?:number;statusCode?:number}|null)?.status??(error as {statusCode?:number}|null)?.statusCode);
export async function refreshDocuments(scope:DocumentScope,group:DocumentGroup){
 if(!navigator.onLine)return;
 const guard=guardFor(scope);
 return exclusive(scope,async()=>{
  guard();
  const incoming=new Map<string,SchoolDocument>();let cursor:string|undefined;
  const cached=new Map<string,SchoolDocument>();
  for(const e of await listDocuments(scope,group)){
   const record=e.confirmed??(!e.pending.length?e.record:undefined);
   if(record&&!record.isDeleted&&sameTenant(record,scope)&&sameGroup(record,group)&&cached.size<1000)cached.set(record.id,record);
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
 });
}
export async function drainDocuments(scope:DocumentScope){
 if(!navigator.onLine)return;
 const guard=guardFor(scope);
 return exclusive(scope,async()=>{
  guard();
  const entries=await documentsDb.entries.where("scope").equals(scopeKey(scope)).toArray();
  let formatVerified=false,questionFormatVerified=false,examFormatVerified=false;
  for(const entry of entries){
   for(let n=0;n<100;n++){
    guard();
    const e=await documentsDb.entries.get(entry.key), cmd=e?.pending[0];
    if(!e||!cmd||e.issue)break;
    const relations=await readRelations(scope);guard();
    if(!canAccessGroup(scope,cmd.group,relations)){await documentsDb.entries.update(e.key,{issue:"Access to this subject changed."});break;}
    if(cmd.fields.richContent&&!formatVerified||cmd.fields.questionSet&&!questionFormatVerified||usesExamFormat(cmd.fields.questionSet)&&!examFormatVerified){
     try{
      const capability=await syncHttp<{identity:DocumentScope;formatVersion:number;questionFormatVersion?:number;examFormatVersion?:number}>("/sync/documents/format",{method:"POST",body:{accountId:scope.accountId,membershipId:scope.membershipId}});
      guard();if(scopeKey(capability.identity)!==scopeKey(scope)||capability.formatVersion!==RICH_FORMAT_VERSION)return;
      formatVerified=true;questionFormatVerified=capability.questionFormatVersion===QUESTION_FORMAT_VERSION;
      if(cmd.fields.questionSet&&!questionFormatVerified)return;
      examFormatVerified=capability.examFormatVersion===EXAM_FORMAT_VERSION;
      if(usesExamFormat(cmd.fields.questionSet)&&!examFormatVerified)return;
     }catch{guard();return;} // backend is rolling out or unreachable; keep the local queue
    }
    let response:DocumentWriteResponse;
    try{response=await syncHttp<DocumentWriteResponse>("/sync/documents/write",{method:"POST",body:{accountId:scope.accountId,membershipId:scope.membershipId,command:cmd}});}
    catch(error){
     guard();const code=statusOf(error);
     if([400,403,404,409,422].includes(code)){await documentsDb.entries.update(e.key,{issue:code===409?"An edit was made on another device. Keep a copy or use the school version.":code===403?"Access to this subject changed.":"The document needs a correction before it can sync."});break;}
     return; // offline/temporary/session failure: leave durable queue intact
    }
    guard();
    const record=response.record;
    if(scopeKey(response.identity)!==scopeKey(scope)||!sameTenant(record,scope)||!sameGroup(record,cmd.group)||record.id!==cmd.id||record.version!==cmd.expectedVersion+1)throw Error("Unexpected document response.");
    if(cmd.fields.richContent&&!record.richContent){
     await documentsDb.entries.update(e.key,{issue:"The server did not preserve document formatting. Keep your local copy."});return;
    }
    if(cmd.fields.richContent&&JSON.stringify(validateRichDocument(record.richContent))!==JSON.stringify(cmd.fields.richContent)){
     await documentsDb.entries.update(e.key,{issue:"The server returned different formatting. Keep your local copy."});return;
    }
    if(cmd.fields.questionSet&&(!record.questionSet||JSON.stringify(validateQuestionSet(record.questionSet))!==JSON.stringify(cmd.fields.questionSet))){
     await documentsDb.entries.update(e.key,{issue:"The server did not preserve the structured test. Keep your local copy."});return;
    }
    await documentsDb.transaction("rw",documentsDb.entries,async()=>{
     guard();
     const latest=await documentsDb.entries.get(e.key);
     if(!latest||latest.pending[0]?.mutationId!==cmd.mutationId)return;
     const pending=latest.pending.slice(1);
     await documentsDb.entries.put({...latest,confirmed:record,record:pending.length?latest.record:record,pending,issue:undefined});
    });
   }
  }
 });
}
export async function useSchoolVersion(scope:DocumentScope,entry:DocumentEntry){
 const guard=guardFor(scope);guard();
 // Fetch authoritative group before discarding; preserve local work on network failure.
 await refreshDocuments(scope,entry.record);guard();
 await documentsDb.transaction("rw",documentsDb.entries,async()=>{
  guard();const e=await documentsDb.entries.get(entry.key);
  if(!e||e.record.version!==entry.record.version)throw Error("Document changed.");
  if(e.confirmed)await documentsDb.entries.put({...e,record:e.confirmed,pending:[],issue:undefined});
  else await documentsDb.entries.delete(e.key);
 });
}
export async function keepDocumentCopy(scope:DocumentScope,actorId:string,entry:DocumentEntry){
 return saveLocalDocument(scope,actorId,entry.record,{...documentFields(entry.record),title:(entry.record.title+" (copy)").slice(0,160)});
}
