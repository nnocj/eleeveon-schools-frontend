"use client";
import React,{useEffect,useState} from "react";
import {apiRequest} from "../../lib/platformApi";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";

export type BranchAccessRole="branch_admin"|"accountant";
type Staff={key:string;kind:"existing"|"new";userId:string;fullName:string;email:string;password:string;roles:BranchAccessRole[]};
export type BranchAccessDraft={selfRoles:BranchAccessRole[];staff:Staff[]};
export const emptyBranchAccess=():BranchAccessDraft=>({selfRoles:[],staff:[]});
export const wantsBranchAccess=(d:BranchAccessDraft)=>d.selfRoles.length>0||d.staff.length>0;
type UserOption={id:string;accountId:string;email:string;fullName:string;role:string;active:boolean};
export const branchAccessPayload=(d:BranchAccessDraft,schoolId:string)=>({
 schoolId,selfRoles:d.selfRoles,staff:d.staff.map(s=>s.kind==="existing"?{kind:s.kind,userId:s.userId,roles:s.roles}:{kind:s.kind,fullName:s.fullName.trim(),email:s.email.trim().toLowerCase(),password:s.password,roles:s.roles}),
});
export function validateBranchAccess(d:BranchAccessDraft,ownerId:string,ownerEmail:string){
 const ids=new Set([ownerId]),emails=new Set([ownerEmail.trim().toLowerCase()]);
 for(const s of d.staff){
  if(!s.roles.length)return "Choose a portal for each person.";
  if(s.kind==="existing"){
   if(!s.userId)return "Select an existing account user.";
   if(ids.has(s.userId))return "Select each person once. Use the checkboxes for your own access.";
   ids.add(s.userId);
  }else{
   const email=s.email.trim().toLowerCase();
   if(s.fullName.trim().length<2||s.fullName.trim().length>160)return "Enter the full name of each new user.";
   if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return "Enter a valid email address for each new user.";
   if(emails.has(email))return "Use a different email for each new user. Use the checkboxes for your own access.";
   emails.add(email);
   if(s.password.trim().length<12||new TextEncoder().encode(s.password).length>72)return "Initial passwords must contain at least 12 characters and no more than 72 bytes.";
  }
 }
 return "";
}
function initialPassword(){
 const chars="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
 const bytes=crypto.getRandomValues(new Uint8Array(18));
 return Array.from(bytes,n=>chars[n%chars.length]).join("")+"!7a";
}
const newStaff=(kind:Staff["kind"]):Staff=>({key:crypto.randomUUID(),kind,userId:"",fullName:"",email:"",password:kind==="new"?initialPassword():"",roles:["branch_admin"]});
const roleValue=(roles:BranchAccessRole[])=>roles.length===2?"both":roles[0];
const rolesFor=(v:string):BranchAccessRole[]=>v==="both"?["branch_admin","accountant"]:v==="accountant"?["accountant"]:["branch_admin"];

export default function BranchAccessFields({draft,onChange,ownerId,accountId,disabled,active,editing=false}:{
 draft:BranchAccessDraft;onChange:(d:BranchAccessDraft)=>void;ownerId:string;ownerEmail:string;accountId:string;disabled:boolean;active:boolean;editing?:boolean;
}){
 const [users,setUsers]=useState<UserOption[]>([]),[loading,setLoading]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState("");
 const [revealed,setRevealed]=useState<string[]>([]),[copied,setCopied]=useState("");
 const hasExisting=draft.staff.some(s=>s.kind==="existing");
 useEffect(()=>{
  if(!hasExisting||loaded||error)return;
  let live=true;const generation=getSessionGeneration(),controller=new AbortController();
  setLoading(true);
  void (async()=>{
   try{
    const rows=await apiRequest<UserOption[]>("/accounts/me/users",{signal:controller.signal});
    if(live&&isSessionGenerationCurrent(generation)){
     setUsers(Array.isArray(rows)?rows.filter(u=>u.id!==ownerId&&u.accountId===accountId&&u.active!==false&&!["developer","platform_team","marketing_manager","marketing_staff","customer_service"].includes(u.role)):[]);
     setLoaded(true);
    }
   }catch(e){if(live&&!controller.signal.aborted)setError(e instanceof Error?e.message:"Could not load account users.");}
   finally{if(live)setLoading(false);}
  })();
  return()=>{live=false;controller.abort();};
 // Loading is managed by this request, not a dependency that cancels it.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[hasExisting,loaded,error,accountId,ownerId]);
 const update=(key:string,patch:Partial<Staff>)=>onChange({...draft,staff:draft.staff.map(s=>s.key===key?{...s,...patch}:s)});
 const toggle=(role:BranchAccessRole,checked:boolean)=>onChange({...draft,selfRoles:checked?[...draft.selfRoles,role]:draft.selfRoles.filter(r=>r!==role)});
 const add=(kind:Staff["kind"])=>onChange({...draft,staff:[...draft.staff,newStaff(kind)]});
 return <section className="ba-form-section branch-access-section">
  <h3>Portal Access <small className="branch-access-optional">Optional</small></h3>
  {!active?<p className="ba-section-note">Activate the branch before assigning portal access.</p>:<>
   <div className="ba-form branch-access-self">
    <label className="ba-check"><input type="checkbox" disabled={disabled} checked={draft.selfRoles.includes("branch_admin")} onChange={e=>toggle("branch_admin",e.target.checked)}/><span>Give me Branch Admin access</span></label>
    <label className="ba-check"><input type="checkbox" disabled={disabled} checked={draft.selfRoles.includes("accountant")} onChange={e=>toggle("accountant",e.target.checked)}/><span>Give me Accountant access</span></label>
   </div>
   <p className="ba-section-note">{editing?"Grant additional access without changing existing logins.":"Your selected portals will appear in the workspace selector after setup."}</p>
   {draft.staff.map((s,i)=><article className="branch-access-person" key={s.key}>
    <div className="branch-access-person-header"><strong>{s.kind==="existing"?"Existing account user":"New staff login"}</strong><button type="button" disabled={disabled} aria-label={"Remove staff "+(i+1)} onClick={()=>onChange({...draft,staff:draft.staff.filter(x=>x.key!==s.key)})}>Remove</button></div>
    <div className="ba-form">
     {s.kind==="existing"?<label className="wide"><span>Account user</span><select aria-label={"Account user "+(i+1)} value={s.userId} disabled={disabled||loading||!loaded} onChange={e=>update(s.key,{userId:e.target.value})}><option value="">{loading?"Loading users…":"Select account user"}</option>{users.filter(u=>u.id===s.userId||!draft.staff.some(other=>other.key!==s.key&&other.userId===u.id)).map(u=><option key={u.id} value={u.id}>{u.fullName||u.email} · {u.email}</option>)}</select>{error&&<small role="alert">{error} <button type="button" onClick={()=>{setLoading(false);setError("");}}>Retry</button></small>}{loaded&&!users.length&&<small>No other active account users. Add a new staff login instead.</small>}</label>:<>
      <label><span>Full name</span><input aria-label={"Full name "+(i+1)} value={s.fullName} disabled={disabled} onChange={e=>update(s.key,{fullName:e.target.value})} autoComplete="off"/></label>
      <label><span>Email</span><input aria-label={"Staff email "+(i+1)} type="email" value={s.email} disabled={disabled} onChange={e=>update(s.key,{email:e.target.value})} autoComplete="off"/></label>
      <label className="wide"><span>Initial password</span><div className="branch-access-password"><input aria-label={"Initial password "+(i+1)} type={revealed.includes(s.key)?"text":"password"} autoComplete="new-password" disabled={disabled} value={s.password} onChange={e=>update(s.key,{password:e.target.value})}/><button type="button" disabled={disabled} onClick={()=>setRevealed(old=>old.includes(s.key)?old.filter(k=>k!==s.key):[...old,s.key])}>{revealed.includes(s.key)?"Hide":"Show"}</button><button type="button" disabled={disabled||!s.password} onClick={async()=>{try{await navigator.clipboard.writeText(s.password);setCopied(s.key);setTimeout(()=>setCopied(k=>k===s.key?"":k),1500);}catch{setRevealed(old=>old.includes(s.key)?old:[...old,s.key]);}}}>{copied===s.key?"Copied":"Copy"}</button></div><small>Share the initial password privately before saving. The user can change it in their profile.</small></label>
     </>}
     <label className="wide"><span>Portal access</span><select aria-label={"Portal access "+(i+1)} value={roleValue(s.roles)} disabled={disabled} onChange={e=>update(s.key,{roles:rolesFor(e.target.value)})}><option value="branch_admin">Branch Admin</option><option value="accountant">Accountant</option><option value="both">Branch Admin and Accountant</option></select></label>
    </div>
   </article>)}
   <div className="branch-access-add"><button type="button" disabled={disabled||draft.staff.length>=12} onClick={()=>add("existing")}>+ Existing user</button><button type="button" disabled={disabled||draft.staff.length>=12} onClick={()=>add("new")}>+ New user</button></div>
   {wantsBranchAccess(draft)&&<small className="branch-access-note">Portal access is confirmed online after the branch is saved.</small>}
  </>}
 </section>;
}
