"use client";
import React,{useEffect,useRef,useState} from "react";
import {apiClient} from "../../lib/api/apiClient";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
import {displayRoleLabel} from "../../lib/auth/roleDisplay";
import {printBranchTable} from "../role-portals/shell/BranchTablePrint";
import {safeFinanceCsv} from "../../lib/finance/financeAuditCore";
import BranchViewportPortal from "../role-portals/shell/BranchViewportPortal";
import {type OpsRecord,titleOf,workspaceForRole} from "../../lib/platform-operations/operationsCore";

type StaffAccess={id:string;fullName:string;email:string;role:"marketing_manager"|"marketing_staff"|"customer_service";active:boolean};
type StaffForm={id?:string;fullName:string;email:string;role:StaffAccess["role"];teamId:string;password:string;active:boolean};
const blank=():StaffForm=>({fullName:"",email:"",role:"marketing_manager",teamId:"",password:"",active:true});
export default function PortalAccess({teams,onChanged}:{teams:OpsRecord[];onChanged:()=>void}){
 const [users,setUsers]=useState<StaffAccess[]>([]),[loaded,setLoaded]=useState(false),[error,setError]=useState(""),[query,setQuery]=useState(""),[form,setForm]=useState<StaffForm|null>(null),[busy,setBusy]=useState(false),[formError,setFormError]=useState("");
 const [status,setStatus]=useState(""),[roleFilter,setRoleFilter]=useState(""),[filter,setFilter]=useState(false),[more,setMore]=useState(false),[layout,setLayout]=useState<"auto"|"table"|"list">("auto");
 const live=useRef(true),lock=useRef(false);
 const read=async()=>{const g=getSessionGeneration();try{const data=await apiClient<StaffAccess[]>("/platform-operations/staff-access");if(live.current&&isSessionGenerationCurrent(g)){setUsers(data);setLoaded(true);setError("");}}catch(e){if(live.current)setError(e instanceof Error?e.message:"Unable to load portal access.");}};
 useEffect(()=>{live.current=true;void read();const add=()=>{setForm(blank());setFormError("");};window.addEventListener("eleeveon-portal-access-add",add);return()=>{live.current=false;window.removeEventListener("eleeveon-portal-access-add",add);};},[]);
 const update=(p:Partial<StaffForm>)=>setForm(f=>f?{...f,...p}:f);
 const save=async()=>{if(!form||lock.current)return;lock.current=true;setBusy(true);setFormError("");const g=getSessionGeneration(),f=form;try{
  const body=f.id?{fullName:f.fullName,active:f.active,...(f.password?{password:f.password}:{})}:{fullName:f.fullName,email:f.email,role:f.role,teamId:f.teamId,password:f.password};
  const row=await apiClient<StaffAccess>("/platform-operations/staff-access"+(f.id?"/"+encodeURIComponent(f.id):""),{method:f.id?"PATCH":"POST",body});
  if(!live.current||!isSessionGenerationCurrent(g))return;
  setUsers(old=>[row,...old.filter(u=>u.id!==row.id)].sort((a,b)=>a.fullName.localeCompare(b.fullName)));setForm(null);onChanged();
 }catch(e){if(live.current)setFormError(e instanceof Error?e.message:"Unable to save access.");}finally{lock.current=false;if(live.current)setBusy(false);}};
 const filtered=users.filter(u=>(u.fullName+" "+u.email+" "+displayRoleLabel(u.role)).toLowerCase().includes(query.toLowerCase())&&(!status||u.active===(status==="active"))&&(!roleFilter||u.role===roleFilter));
 const columns=["Name","Email","Portal","Status"];
 const entries=filtered.map(u=>[u.fullName,u.email,displayRoleLabel(u.role),u.active?"Active":"Suspended"]);
 const print=()=>printBranchTable({title:"Portal access",columns:columns.map((label,i)=>({key:String(i),label})),rows:entries.map(row=>Object.fromEntries(row.map((v,i)=>[String(i),v])))});
 const download=()=>{const url=URL.createObjectURL(new Blob(["\uFEFF"+safeFinanceCsv([columns,...entries])],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="eleeveon-portal-accounts.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const printRef=useRef(print);printRef.current=print;
 useEffect(()=>{const handlers:Record<string,EventListener>={"eleeveon-portal-access-filter":()=>setFilter(v=>!v),"eleeveon-portal-access-more":()=>setMore(v=>!v),"eleeveon-portal-access-print":()=>printRef.current(),"eleeveon-portal-access-search":e=>setQuery(String((e as CustomEvent).detail||""))};for(const [k,v] of Object.entries(handlers))window.addEventListener(k,v);return()=>{for(const [k,v] of Object.entries(handlers))window.removeEventListener(k,v);};},[]);
 return <div className="po">
  {error&&<div className="po-error" role="alert">{error} <button onClick={()=>void read()}>Retry</button></div>}
  {filter&&<div className="po-filter"><label>Portal<select value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}><option value="">All roles</option><option value="marketing_manager">Marketing Manager</option><option value="marketing_staff">Marketing Staff</option><option value="customer_service">Customer Service</option></select></label><label>Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label><button onClick={()=>{setRoleFilter("");setStatus("");setQuery("");}}>Clear</button><button onClick={()=>setFilter(false)}>Apply</button></div>}
  {more&&<div className="po-actions"><button onClick={()=>void read()}>Refresh</button><button onClick={download}>Export CSV</button><button onClick={print}>Print</button>{(["auto","table","list"] as const).map(mode=><button key={mode} className={layout===mode?"active":""} onClick={()=>setLayout(mode)}>{mode==="auto"?"Automatic":mode==="table"?"Table":"List"}</button>)}<button onClick={()=>setMore(false)}>Close</button></div>}
  <div className="po-actions po-list-heading"><span>{loaded?filtered.length+" portal accounts":"Loading accounts…"}</span><div className="po-actions"><input aria-label="Find portal accounts" placeholder="Search" value={query} onChange={e=>setQuery(e.target.value)}/><button onClick={()=>{setForm(blank());setFormError("");}}>Add account</button></div></div>
  {loaded&&filtered.length===0?<div className="po-state">No matching portal accounts.</div>:<div className={"po-table po-layout-"+layout}><table><thead><tr><th>Name</th><th>Email</th><th>Portal</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filtered.map(u=><tr key={u.id}><td data-label="Name"><b>{u.fullName}</b></td><td data-label="Email">{u.email}</td><td data-label="Portal">{displayRoleLabel(u.role)}</td><td data-label="Status"><span className="po-pill">{u.active?"Active":"Suspended"}</span></td><td data-label="Actions"><button onClick={()=>{setForm({...u,teamId:"",password:""});setFormError("");}}>Edit access</button></td></tr>)}</tbody></table></div>}
  {form&&<BranchViewportPortal><div className="ba-modal-backdrop"><form className="ba-modal po-dialog po" onSubmit={e=>{e.preventDefault();void save()}}><header><b>{form.id?"Edit portal account":"Add portal account"}</b><button type="button" aria-label="Close" disabled={busy} onClick={()=>setForm(null)}>×</button></header><div className="po-dialog-body">
   {formError&&<div className="po-error" role="alert">{formError}</div>}
   <div className="po-form-grid"><label>Full name<input required minLength={2} maxLength={200} value={form.fullName} onChange={e=>update({fullName:e.target.value})}/></label><label>Email<input type="email" required disabled={!!form.id} value={form.email} onChange={e=>update({email:e.target.value})}/></label>
   <label>Portal<select disabled={!!form.id} value={form.role} onChange={e=>update({role:e.target.value as StaffAccess["role"],teamId:""})}><option value="marketing_manager">Marketing Manager</option><option value="marketing_staff">Marketing Staff</option><option value="customer_service">Customer Service</option></select></label>
   {!form.id&&<label>Team<select required value={form.teamId} onChange={e=>update({teamId:e.target.value})}><option value="">Select team</option>{teams.filter(t=>t.data.workspace===workspaceForRole(form.role)).map(t=><option key={t.id} value={t.id}>{titleOf(t)}</option>)}</select></label>}
   <label className="po-span">{form.id?"Reset password (optional)":"Initial password"}<input type="password" autoComplete="new-password" required={!form.id} minLength={12} maxLength={72} value={form.password} onChange={e=>update({password:e.target.value})}/></label>
   {form.id&&<label>Status<select value={form.active?"active":"suspended"} onChange={e=>update({active:e.target.value==="active"})}><option value="active">Active</option><option value="suspended">Suspended</option></select></label>}</div>
   <small>{form.id?"Suspension or a password reset revokes the existing sign-in sessions. Team assignments are managed under Team members.":"Create a team with the matching work area first. Share the initial password privately; the staff member can change it after signing in."}</small>
  </div><footer><span className="po-spacer"/><button type="button" disabled={busy} onClick={()=>setForm(null)}>Cancel</button><button className="po-primary" disabled={busy} type="submit">{busy?"Saving…":"Save"}</button></footer></form></div></BranchViewportPortal>}
 </div>;
}
