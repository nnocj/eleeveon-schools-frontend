"use client";
import React,{useEffect,useState,useRef} from "react";
import {academicApi,type AcademicTemplateMeta} from "../../lib/academic-templates/academic-api";
import {chooseAcademicTemplate,localAcademicDrafts,useAcademicTemplate,installAcademicAssignments,CLASS_ASSIGNED} from "../../lib/academic-templates/academic-cache";
import {validateAcademicDesign,type AcademicKind,type AcademicDesign} from "../../lib/academic-templates/academic-design";

export default function AcademicTemplateFilter({kind}:{kind:AcademicKind}){
 const {key,state,scope,draftKey}=useAcademicTemplate(kind);
 const [catalog,setCatalog]=useState<AcademicTemplateMeta[]>([]),[drafts,setDrafts]=useState<AcademicDesign[]>([]),[invalid,setInvalid]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const latest=useRef(key);latest.current=key;
 useEffect(()=>{setCatalog([]);setMessage("");setBusy(false);const d=localAcademicDrafts(draftKey,kind);setDrafts(d.valid);setInvalid(d.invalid);},[key,draftKey,kind]);
 if(!scope||!key)return null;
 const selected=state.choice;
 const cached=state.designs;
 const known=new Set<string>(cached.map(d=>d.key));
 const options=[...cached.map(d=>({key:d.key,name:d.design.name+(d.source==="published"?" · downloaded":" · device"),design:d.design})),...drafts.filter(d=>!known.has("local:"+d.id)).map(d=>({key:"local:"+d.id,name:d.name+" · device",design:d})),...catalog.filter(d=>!known.has("published:"+d.id)).map(d=>({key:"published:"+d.id,name:d.name+" · branch",design:undefined}))];
 async function loadBranch(){if(!scope||busy)return;setBusy(true);setMessage("");const current=key;try{const rows=await academicApi.list(scope,kind);if(latest.current!==current)return;setCatalog(rows);setMessage(rows.length?"":"No published designs for this document type.");}catch(e){if(latest.current===current)setMessage(e instanceof Error?e.message:"Could not load branch designs.");}finally{if(latest.current===current)setBusy(false);}}
 async function loadAssigned(){
  if(!scope||busy)return;
  const current=key;setBusy(true);setMessage("");
  try{const assignments=await academicApi.assignments(scope,kind);const ids=[...new Set(assignments.map(a=>a.templateId))];if(ids.length>12)throw Error("More than 12 assigned designs. Reduce distinct designs or select one template.");
   const entries=[];for(const id of ids){const row=await academicApi.get(scope,id);if(latest.current!==current)return;entries.push({key:"published:"+id,source:"published" as const,design:validateAcademicDesign(row.design,true)});}
   if(latest.current!==current)return;await installAcademicAssignments(current,Object.fromEntries(assignments.map(a=>[a.classId,"published:"+a.templateId])),entries);setMessage(assignments.length?"Class assignments downloaded.":"No assignments; classes use their existing layouts.");
  }catch(e){if(latest.current===current)setMessage(e instanceof Error?e.message:"Unable to download assignments.");}finally{if(latest.current===current)setBusy(false);}
 }
 async function choose(value:string,refresh=false){
  if(!scope||busy)return;
  if(value===CLASS_ASSIGNED&&!state.assigned){await loadAssigned();return;}
  const current=key;setBusy(true);setMessage("");
  try{
   const isPublished=value.startsWith("published:");
   const cachedDesign=cached.find(d=>d.key===value);
   const draft=drafts.find(d=>"local:"+d.id===value);
   if(!value||value===CLASS_ASSIGNED)await chooseAcademicTemplate(current,value);
   else if(isPublished&&(refresh||!cachedDesign)){const row=await academicApi.get(scope,value.slice(10));if(latest.current!==current)return;if(row.kind!==kind)throw Error("This design belongs to another document type.");await chooseAcademicTemplate(current,value,{key:value,source:"published",design:validateAcademicDesign(row.design,true)});}
   else if(draft)await chooseAcademicTemplate(current,value,{key:value,source:"local",design:draft});
   else if(cachedDesign)await chooseAcademicTemplate(current,value);
   else throw Error("Select an available template.");
  }catch(e){if(latest.current===current)setMessage(e instanceof Error?e.message:"Unable to select the design.");}
  finally{if(latest.current===current)setBusy(false);}
 }
 return <><label><span>Report design</span><select value={selected} disabled={busy||!state.ready} onChange={e=>void choose(e.target.value)}><option value="">Existing report layout</option><option value={CLASS_ASSIGNED}>Class assignments</option>{selected&&selected!==CLASS_ASSIGNED&&!options.some(o=>o.key===selected)&&<option value={selected} disabled>Unavailable saved design</option>}{options.map(o=><option key={o.key} value={o.key}>{o.name}</option>)}</select></label>
 <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}><button type="button" className="workspace-picker-pill" disabled={busy} onClick={()=>void loadBranch()}>Load branch designs</button><button type="button" className="workspace-picker-pill" disabled={busy} onClick={()=>void loadAssigned()}>{state.assigned?"Update class assignments":"Download class assignments"}</button>{selected.startsWith("published:")&&<button type="button" className="workspace-picker-pill" disabled={busy} onClick={()=>void choose(selected,true)}>Update selected design</button>}{selected.startsWith("local:")&&drafts.some(d=>"local:"+d.id===selected)&&<button type="button" className="workspace-picker-pill" disabled={busy} onClick={()=>void choose(selected)}>Update from draft</button>}</div>
 {(message||state.error||invalid>0)&&<small role="status">{message||state.error||(invalid+" unfinished design(s). Complete the required fields in Setup.")}</small>}</>;
}
