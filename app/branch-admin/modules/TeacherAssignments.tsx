"use client";
import React, {useEffect, useState} from "react";
import {db} from "../../lib/db/db";
import {createLocal, updateLocal, softDeleteLocal} from "../../lib/sync/syncUtils";
import {useBranchTableRevision} from "../../hooks/useBranchTableRevision";

type Props = {teacherId:string; action:"Subjects"|"Class Teacher"; accountId:string; schoolId:string; branchId:string};
type Row = {id:string; accountId?:string; schoolId?:string; branchId?:string; isDeleted?:boolean; active?:boolean; status?:string; teacherId?:string|null; classId?:string; subjectId?:string; name?:string; fullName?:string; academicPeriodId?:string; version?:number};
export default function TeacherAssignments({teacherId,action,accountId,schoolId,branchId}:Props){
 const revision=useBranchTableRevision(["classes","classSubjects","classTeachers","subjects","teachers","academicPeriods"]);
 const [data,setData]=useState<Record<string,Row[]>>({});
 const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [selected,setSelected]=useState<string[]>([]); const [ready,setReady]=useState(false);
 const scoped=(r:Row)=>!r.isDeleted&&String(r.accountId)===accountId&&String(r.schoolId)===schoolId&&String(r.branchId)===branchId;
 const active=(r:Row)=>r.active!==false&&r.status!=="inactive";
 const read=async()=>{const names=["classes","classSubjects","classTeachers","subjects","teachers","academicPeriods"]; const entries=await Promise.all(names.map(async name=>[name,(await db.table(name).toArray()).filter((r:Row)=>scoped(r))] as const)); return Object.fromEntries(entries) as Record<string,Row[]>;};
 useEffect(()=>{let cancelled=false;read().then(d=>{if(!cancelled){setData(d);setReady(true);}}).catch(e=>{if(!cancelled)setError(String(e));});return()=>{cancelled=true;};},[revision,accountId,schoolId,branchId]);
 const subjects=action==="Subjects";
 const name=(table:string,id?:string|null)=>data[table]?.find(r=>String(r.id)===String(id))?.name||data[table]?.find(r=>String(r.id)===String(id))?.fullName||id||"Unassigned";
 const links=(d:Record<string,Row[]>,id:string)=> (d.classTeachers||[]).filter(r=>String(r.classId)===id);
 const owner=(r:Row)=>subjects?r.teacherId:links(data,r.id).find(active)?.teacherId;
 const assigned=(r:Row)=>subjects?String(r.teacherId)===teacherId:links(data,r.id).some(l=>String(l.teacherId)===teacherId);
 const rows=(data[subjects?"classSubjects":"classes"]||[]).filter(r=>active(r)||assigned(r));
 const label=(r:Row)=>subjects?`${name("classes",r.classId)} · ${r.name||name("subjects",r.subjectId)}${r.academicPeriodId?` · ${name("academicPeriods",r.academicPeriodId)}`:""}`:r.name||r.id;
 const change=async(ids:string[],remove:boolean)=>{if(busy||!ids.length)return;setBusy(true);setError("");try{
  const fresh=await read(); const teacher=fresh.teachers.find(r=>String(r.id)===teacherId);if(!teacher||(!remove&&!active(teacher)))throw new Error("Teacher is not eligible for this assignment.");
  const targets=ids.map(id=>{const row=fresh[subjects?"classSubjects":"classes"].find(r=>String(r.id)===id);if(!row||(!remove&&!active(row)))throw new Error("Assignment is no longer available.");return row;});
  const transfers=targets.filter(r=>subjects?Boolean(r.teacherId&&String(r.teacherId)!==teacherId):links(fresh,r.id).some(l=>String(l.teacherId)!==teacherId));
  if(!remove&&transfers.length&&!window.confirm(`Replace the existing teacher on ${transfers.length} assignment(s)?`))return;
  if(remove&&!window.confirm(`Remove ${targets.length} assignment(s) from this teacher?`))return;
  for(const row of targets){
   if(subjects){if(remove&&String(row.teacherId)!==teacherId)continue;if(!remove&&String(row.teacherId)===teacherId)continue;await updateLocal("classSubjects",row.id,{teacherId:remove?null:teacherId} as any,{accountId,schoolId,branchId,teacherId:row.teacherId,version:row.version});}
   else {const existing=links(fresh,row.id);if(remove){for(const l of existing.filter(l=>String(l.teacherId)===teacherId))await softDeleteLocal("classTeachers",l.id,{accountId,schoolId,branchId,teacherId:l.teacherId,version:l.version});}else{for(const l of existing.filter(l=>String(l.teacherId)!==teacherId))await softDeleteLocal("classTeachers",l.id,{accountId,schoolId,branchId,teacherId:l.teacherId,version:l.version});const matching=existing.find(l=>String(l.teacherId)===teacherId);if(matching){if(!active(matching))await updateLocal("classTeachers",matching.id,{active:true} as any,{accountId,schoolId,branchId,version:matching.version});}else await createLocal("classTeachers",{accountId,schoolId,branchId,classId:row.id,teacherId,active:true,isDeleted:false} as any);}}
  }setSelected([]);
 }catch(e){setError(e instanceof Error?e.message:String(e));}finally{try{setData(await read());}catch(e){setError(String(e));}setBusy(false);}};
 return <section className="ba-form-section"><h3>{action}</h3>{error&&<p role="alert">{error}</p>}{!ready?<p>Loading…</p>:<><div className="ba-table-scroll"><table><thead><tr><th>Select</th><th>{subjects?"Class subject":"Class"}</th><th>Teacher</th><th>Action</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><input type="checkbox" aria-label={`Select ${label(r)}`} disabled={busy||assigned(r)} checked={selected.includes(r.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id))}/></td><td>{label(r)}</td><td>{name("teachers",owner(r))}</td><td><div className="ba-table-actions"><button type="button" disabled={busy} onClick={()=>void change([r.id],assigned(r))}>{assigned(r)?"Remove":owner(r)?"Replace":"Assign"}</button></div></td></tr>)}</tbody></table></div>{!rows.length&&<p>No records found.</p>}<div className="ba-modal-actions"><button type="button" disabled={busy||!selected.length} onClick={()=>void change(selected,false)}>Assign selected</button></div></>}</section>;
}
