"use client";
import {useEffect,useSyncExternalStore} from "react";
import Dexie,{type Table} from "dexie";
import {useBranchWorkspaceScope} from "../../hooks/useBranchWorkspaceScope";
import {isAcademicKind,validateAcademicDesign,type AcademicKind,type AcademicDesign} from "./academic-design";
export type CachedAcademicDesign={key:string;source:"local"|"published";design:AcademicDesign};
export const CLASS_ASSIGNED="class-assigned";
type Assigned={mapping:Record<string,string>;designs:CachedAcademicDesign[]};
type Row={id:string;choice:string;designs:CachedAcademicDesign[];assigned?:Assigned};
type State={ready:boolean;choice:string;designs:CachedAcademicDesign[];assigned?:Assigned;error?:string};
const EMPTY:State={ready:false,choice:"",designs:[]};
const NONE:State={ready:true,choice:"",designs:[]};
const values=new Map<string,State>(),inFlight=new Map<string,Promise<void>>(),listeners=new Set<()=>void>();
let cache:Dexie|undefined;
function table():Table<Row,string>{if(!cache){cache=new Dexie("eleeveon-academic-template-cache");cache.version(1).stores({selections:"id"});}return cache.table("selections");}
function announce(key:string,state:State){values.set(key,state);for(const fn of listeners)fn();}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
function load(key:string){
 if(!key||values.has(key)||inFlight.has(key))return;
 const request=(async()=>{try{const row=await table().get(key);const designs=(row?.designs||[]).flatMap(d=>{try{return [{...d,design:validateAcademicDesign(d.design,true)}];}catch{return [];}});const choice=row?.choice||"";const assigned=row?.assigned?{mapping:row.assigned.mapping,designs:row.assigned.designs.flatMap(d=>{try{return [{...d,design:validateAcademicDesign(d.design,true)}];}catch{return [];}})}:undefined;
  announce(key,{ready:true,choice,designs,assigned,...(choice===CLASS_ASSIGNED&&!assigned||choice&&choice!==CLASS_ASSIGNED&&!designs.some(d=>d.key===choice)?{error:"The saved design is no longer usable. Select a design in Filter."}:{})});}catch{announce(key,{...NONE,error:"Unable to open cached report designs."});}finally{inFlight.delete(key);}})();
 inFlight.set(key,request);
}
/** Separate browser-only cache; never touches Schools Dexie, sync revisions or network. */
export function useAcademicTemplate(kind:AcademicKind,classId?:string){
 const s=useBranchWorkspaceScope();
 const allowed=s.authenticated&&!!s.accountId&&!!s.schoolId&&!!s.branchId&&!!s.membership?.id&&["branch_admin","teacher"].includes(s.role||"");
 const key=allowed?JSON.stringify([s.accountId,s.schoolId,s.branchId,s.membership!.id,s.role,kind]):"";
 const state=useSyncExternalStore(subscribe,()=>key?values.get(key)||EMPTY:NONE,()=>NONE);
 useEffect(()=>{load(key);},[key]);
 const scope=allowed?{schoolId:s.schoolId!,branchId:s.branchId!}:null;
 const draftKey=allowed&&s.role==="branch_admin"?"eleeveon:design-drafts:"+s.accountId+":"+s.schoolId+":"+s.branchId:"";
 const assignedKey=classId?state.assigned?.mapping[classId]:undefined;
 const active=state.choice===CLASS_ASSIGNED?state.assigned?.designs.find(d=>d.key===assignedKey)?.design:state.designs.find(d=>d.key===state.choice)?.design;
 const missing=state.choice===CLASS_ASSIGNED?(!state.assigned||!!assignedKey&&!active):!!state.choice&&!active;
 return {key,state,scope,draftKey,role:s.role,active,missing};
}
export async function chooseAcademicTemplate(key:string,choice:string,entry?:CachedAcademicDesign){
 if(!key)throw Error("Open an authorized branch workspace first.");
 if(inFlight.has(key))await inFlight.get(key);
 const current=values.get(key)||NONE;
 let designs=current.designs;
 if(entry){const design=validateAcademicDesign(entry.design,true);if(!isAcademicKind(design.kind)||JSON.parse(key).at(-1)!==design.kind||entry.key!==choice)throw Error("Invalid document design selection.");designs=[{...entry,design},...designs.filter(d=>d.key!==entry.key)].slice(0,12);}
 if(choice===CLASS_ASSIGNED&&!current.assigned||choice&&choice!==CLASS_ASSIGNED&&!designs.some(d=>d.key===choice))throw Error("Download or select the design first.");
 // Put first; if storage fails, preserve the previous active design.
 await table().put({id:key,choice,designs,assigned:current.assigned});announce(key,{ready:true,choice,designs,assigned:current.assigned});
}
export function localAcademicDrafts(key:string,kind:AcademicKind):{valid:AcademicDesign[];invalid:number}{
 if(!key)return {valid:[],invalid:0};
 try{
  const rows=JSON.parse(localStorage.getItem(key)||"[]");
  if(!Array.isArray(rows))return {valid:[],invalid:0};
  let invalid=0;const valid=rows.filter(r=>r?.kind===kind).flatMap(r=>{try{return [validateAcademicDesign(r,true)];}catch{invalid++;return [];}});
  return {valid,invalid};
 }catch{return {valid:[],invalid:0};}
}

export async function installAcademicAssignments(key:string,mapping:Record<string,string>,entries:CachedAcademicDesign[]){
 if(!key||Object.keys(mapping).length>500||entries.length>12)throw Error("Download up to 12 distinct assigned designs at a time.");
 if(inFlight.has(key))await inFlight.get(key);
 const kind=JSON.parse(key).at(-1),designs=entries.map(e=>({...e,design:validateAcademicDesign(e.design,true)}));
 if(designs.some(e=>e.source!=="published"||e.design.kind!==kind)||Object.values(mapping).some(v=>!designs.some(d=>d.key===v)))throw Error("An assigned design is not available.");
 const current=values.get(key)||NONE,assigned={mapping,designs};
 const next={id:key,choice:CLASS_ASSIGNED,designs:current.designs,assigned};
 await table().put(next);announce(key,{...next,ready:true});
}
