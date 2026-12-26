"use client";
import Dexie,{type Table} from "dexie";
import type {HelpTutorial,HelpResource} from "./supportApi";
type Saved={id:string;scope:string;tutorialId:string;tutorial:HelpTutorial;resourceId:string;blob?:Blob;savedAt:number};
let db:Dexie|undefined;
function rows():Table<Saved,string>{if(!db){db=new Dexie("eleeveon-help-offline");db.version(1).stores({resources:"id,scope,[scope+tutorialId]"});}return db.table("resources");}
const key=(scope:string,tid:string,rid:string)=>JSON.stringify([scope,tid,rid]);
function snapshot(t:HelpTutorial):HelpTutorial{return {...t,resources:(t.resources||[]).filter(r=>r.status==="ready")};}
export async function offlineTutorials(scope:string){
 const saved=await rows().where("scope").equals(scope).toArray();
 const unique=new Map<string,Saved>();for(const row of saved){const old=unique.get(row.tutorialId);if(!old||old.savedAt<row.savedAt)unique.set(row.tutorialId,row);}
 return {tutorials:[...unique.values()].map(r=>r.tutorial),savedIds:saved.filter(r=>r.blob).map(r=>r.resourceId)};
}
export async function saveOfflineTutorial(scope:string,tutorial:HelpTutorial,resource?:HelpResource,blob?:Blob){
 if(!scope||!tutorial.published)throw Error("Only published tutorials can be saved offline.");
 if(resource&&(!blob||blob.size!==resource.sizeBytes||resource.status!=="ready"||!tutorial.resources?.some(r=>r.id===resource.id)))throw Error("The downloaded resource is incomplete.");
 await rows().put({id:key(scope,tutorial.id,resource?.id||"text"),scope,tutorialId:tutorial.id,tutorial:snapshot(tutorial),resourceId:resource?.id||"text",blob,savedAt:Date.now()});
}
export async function getOfflineResource(scope:string,tid:string,rid:string){return (await rows().get(key(scope,tid,rid)))?.blob;}
export async function removeOfflineTutorial(scope:string,tid:string){await rows().where("[scope+tutorialId]").equals([scope,tid]).delete();}
export async function reconcileOfflineTutorials(scope:string,authorized:HelpTutorial[]){
 // Only an authenticated fresh catalogue can remove previously saved permissions.
 const catalog=new Map(authorized.filter(t=>t.published).map(t=>[t.id,t]));
 for(const saved of await rows().where("scope").equals(scope).toArray()){
  const current=catalog.get(saved.tutorialId);
  if(!current||(saved.resourceId!=="text"&&!current.resources?.some(r=>r.id===saved.resourceId&&r.status==="ready")))await rows().delete(saved.id);
  else await rows().put({...saved,tutorial:snapshot(current),savedAt:Date.now()});
 }
}
