/** Lightweight, membership-scoped card catalogue; authoritative score rows stay
 * in memory only. The cache may render cards but never grants write authority. */
export type EntryScope = {accountId:string;membershipId:string;schoolId:string;branchId:string;role:string};
export type EntryIdentity = EntryScope & {teacherId:string;generation:number};
export type EntryRow = {tableName:string;row:Record<string,unknown>};
export type EntryResponse = EntryScope & {records:EntryRow[]};
export type EntrySnapshot = {records:EntryRow[];complete:boolean;capturedAt:number};
type Ticket = {key:string;epoch:number;sequence:number};
type Command = {tableName:string;localId:string;payload:Record<string,unknown>};
export const ASSESSMENT_ENTRY_CATALOGUE_KEY="eleeveon-assessment-entry-catalogue-v1";
const scopeFields=["accountId","membershipId","schoolId","branchId","role"] as const;
const rowFields=["accountId","schoolId","branchId"] as const;
const fields:Record<string,readonly string[]> = {
 assessmentContexts:["id",...rowFields,"academicPeriodId","name","shortName","status","order","opensAt","closesAt","active","isDeleted","version"],
 assessmentContextSubjects:["id",...rowFields,"contextId","academicPeriodId","classId","classSubjectId","subjectId","assessmentStructureId","gradingStructureId","candidateMode","active","isDeleted","version"],
};
const entryTables=new Set([...Object.keys(fields),"assessmentContextCandidates","contextScores","aggregateRuleSets"]);
const str=(v:unknown)=>typeof v==="string"&&v.length>0&&v.length<=160;
export function entryIdentityKey(i:EntryIdentity):string {
 if(!scopeFields.every(k=>str(i[k]))||!["branch_admin","teacher"].includes(i.role)||
    (i.teacherId!==""&&!str(i.teacherId))||!Number.isSafeInteger(i.generation)||i.generation<0)throw Error("Invalid assessment entry scope");
 return JSON.stringify([...scopeFields.map(k=>i[k]),i.teacherId||"",i.generation]);
}
function belongs(row:Record<string,unknown>,scope:EntryScope){
 return !!row&&str(row.id)&&rowFields.every(k=>row[k]===scope[k])&&row.active!==false&&row.isDeleted!==true;
}
function matchesScope(response:EntryResponse,identity:EntryIdentity){
 return !!response&&scopeFields.every(k=>response[k]===identity[k])&&Array.isArray(response.records);
}
function entryRows(records:readonly EntryRow[],identity:EntryIdentity):EntryRow[]{
 return records.filter(r=>r&&entryTables.has(r.tableName)&&r.row&&belongs(r.row,identity)).map(r=>({tableName:r.tableName,row:{...r.row}}));
}
function cardRows(records:readonly EntryRow[],identity:EntryIdentity):EntryRow[]{
 const result:EntryRow[]=[];
 for(const item of records){
  if(!item||!Object.prototype.hasOwnProperty.call(fields,item.tableName)||!item.row||!belongs(item.row,identity))continue;
  const row:Record<string,unknown>={};
  for(const k of fields[item.tableName]){
   const v=item.row[k];
   // Persist only bounded, primitive card metadata; no candidate records,
   // student identifiers, scores, published documents or nested payloads.
   if(typeof v==="string"&&v.length<=300||typeof v==="number"&&Number.isFinite(v)||typeof v==="boolean")row[k]=v;
  }
  if(item.tableName==="assessmentContexts"){
   if(!str(row.academicPeriodId)||!str(row.name)||!["draft","open","closed","published"].includes(String(row.status)))continue;
  }else if(!["contextId","academicPeriodId","classId","classSubjectId","subjectId","assessmentStructureId"].every(k=>str(row[k]))||!["all","selected"].includes(String(row.candidateMode)))continue;
  result.push({tableName:item.tableName,row});
 }
 return result;
}
export function encodeEntryCatalogue(identity:EntryIdentity,snapshot:EntrySnapshot):string {
 return JSON.stringify({key:entryIdentityKey(identity),capturedAt:snapshot.capturedAt,records:cardRows(snapshot.records,identity)});
}
export function decodeEntryCatalogue(identity:EntryIdentity,raw:string|null):EntrySnapshot|undefined {
 if(!raw)return;
 try{
  const value=JSON.parse(raw);
  if(!value||value.key!==entryIdentityKey(identity)||!Number.isFinite(value.capturedAt)||!Array.isArray(value.records))return;
  return {complete:false,capturedAt:value.capturedAt,records:cardRows(value.records,identity)};
 }catch{return undefined;}
}
export function createAssessmentEntryCache(storage:{read:()=>string|null;write:(raw:string)=>void;clear:()=>void},now:()=>number=Date.now){
 let current:{key:string;snapshot:EntrySnapshot}|undefined;
 let sequence=0,epoch=0,lastAccepted=0;
 function peek(identity:EntryIdentity):EntrySnapshot|undefined {
  const key=entryIdentityKey(identity);
  return current?.key===key?current.snapshot:decodeEntryCatalogue(identity,storage.read());
 }
 function store(identity:EntryIdentity,snapshot:EntrySnapshot){
  current={key:entryIdentityKey(identity),snapshot};
  try{storage.write(encodeEntryCatalogue(identity,snapshot));}catch{/* Optional cache never blocks normal entry. */}
  return snapshot;
 }
 function begin(identity:EntryIdentity):Ticket{return {key:entryIdentityKey(identity),epoch,sequence:++sequence};}
 function commit(identity:EntryIdentity,ticket:Ticket,response:EntryResponse):EntrySnapshot|undefined {
  if(ticket.key!==entryIdentityKey(identity)||ticket.epoch!==epoch||ticket.sequence<lastAccepted||!matchesScope(response,identity))return;
  lastAccepted=ticket.sequence;
  return store(identity,{complete:true,capturedAt:now(),records:entryRows(response.records,identity)});
 }
 function clear(identity?:EntryIdentity){
  epoch++;lastAccepted=++sequence;
  if(!identity||current?.key===entryIdentityKey(identity))current=undefined;
  try{if(!identity||decodeEntryCatalogue(identity,storage.read()))storage.clear();}catch{}
 }
 function applyWrite(identity:EntryIdentity,command:Command,response:EntryResponse){
  if(!matchesScope(response,identity))return;
  // Any in-flight earlier read cannot undo a successful mutation.
  epoch++;lastAccepted=++sequence;
  if(!entryTables.has(command.tableName))return;
  const previous=peek(identity);
  // Never claim a partial write response is a complete branch snapshot.
  if(!previous)return;
  if(command.tableName==="contextScores"&&!previous.complete)return;
  const deleting=command.payload.delete===true;
  const records=previous.records.filter(r=>{
   if(r.tableName===command.tableName&&r.row.id===command.localId)return false;
   if(deleting&&command.tableName==="assessmentContexts"&&r.row.contextId===command.localId)return false;
   if(deleting&&command.tableName==="assessmentContextSubjects"&&r.row.contextSubjectId===command.localId)return false;
   return true;
  });
  if(!deleting)records.push(...entryRows(response.records,identity).filter(r=>r.tableName===command.tableName&&r.row.id===command.localId));
  // Changes to assessment scope/candidate configuration require a new complete
  // projection; the amended catalogue can still open the card immediately.
  const complete=previous.complete&&command.tableName==="contextScores";
  const updated={complete,capturedAt:previous.capturedAt,records:complete?records:cardRows(records,identity)};
  if(command.tableName==="contextScores"){current={key:entryIdentityKey(identity),snapshot:updated};return updated;}
  return store(identity,updated);
 }
 return {peek,begin,commit,applyWrite,clear};
}
