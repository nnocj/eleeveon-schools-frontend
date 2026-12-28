"use client";
import React,{useEffect,useRef,useState} from "react";
import {apiClient} from "../../lib/api/apiClient";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
import {type OpsData,type OpsRecord,type Scope,TICKET_STATUS} from "../../lib/platform-operations/operationsCore";
import {printBranchTable} from "../role-portals/shell/BranchTablePrint";
import {useHubActivityForWorkspace} from "./HubActivity";
import {WorkspacePickerTrail} from "../role-portals/assessments/WorkspacePickerCards";

type Staff={id:string;fullName:string;role:string};
type Candidate={id:string;subject:string;status:string;updatedAt:string};
type CaseRow={id:string;version:number;schoolRecordId:string;schoolName:string;assigneeId:string;teamId:string;data:OpsData;subject:string;hubStatus:string;updatedAt:string};
type Attachment={index:number;name:string;sizeBytes:number;mimeType:string;kind:string};
type Message={id:string;authorType:string;mine:boolean;body:string;createdAt:string;unavailable:string;hasAttachment:boolean;attachments?:Attachment[]};
type Thread={case:CaseRow;conversationId?:string;opening:{body:string;authorType:string;createdAt:string;hasAttachment:boolean;attachments?:Attachment[]};messages:Message[];next:string|null;readThrough?:string;maxAttachmentBytes?:number};
type Page<T>={items:T[];next:string|null};
const base="/platform-operations/hub";
const date=()=>new Date().toISOString().slice(0,10);
const stamp=(value:string)=>new Date(value).toLocaleString("en-GH",{dateStyle:"medium",timeStyle:"short"});
const err=(e:unknown)=>e instanceof Error?e.message:"Unable to complete the request.";
const path=(id:string)=>encodeURIComponent(id);
const append=<T extends {id:string}>(old:T[],next:T[])=>[...old.filter(r=>!next.some(n=>n.id===r.id)),...next];

export default function HubCaseWorkspace({scope,records,staff,onChanged,onBackToWork}:{scope:Scope;records:OpsRecord[];staff:Staff[];onChanged:()=>void;onBackToWork?:()=>void}){
 const dev=scope.role==="developer";
 const activity=useHubActivityForWorkspace(scope.accountId+"/"+scope.userId);
 const [cases,setCases]=useState<CaseRow[]>([]),[next,setNext]=useState<string|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const [thread,setThread]=useState<Thread|null>(null),[selected,setSelected]=useState(""),[assignment,setAssignment]=useState(false),[schoolId,setSchoolId]=useState(""),[candidates,setCandidates]=useState<Candidate[]>([]),[candidateNext,setCandidateNext]=useState<string|null>(null),[candidateId,setCandidateId]=useState(""),[assignee,setAssignee]=useState(""),[priority,setPriority]=useState("normal"),[due,setDue]=useState("");
 const [query,setQuery]=useState(""),[status,setStatus]=useState(""),[filter,setFilter]=useState(false),[more,setMore]=useState(false),[layout,setLayout]=useState<"auto"|"table"|"list">("auto");
 const [draft,setDraft]=useState(""),[sending,setSending]=useState(false),[saving,setSaving]=useState(false),[caseEdit,setCaseEdit]=useState<OpsData|null>(null);
 const [file,setFile]=useState<File|null>(null),[downloading,setDownloading]=useState(""),[activityNotice,setActivityNotice]=useState(false);
 const openStarted=useRef(0),listStarted=useRef(0),seenActivity=useRef<object|null>(null);
 const filePicker=useRef<HTMLInputElement|null>(null),lastRevision=useRef(""),lastRegister=useRef<string|null>(null),marked=useRef(""),markInFlight=useRef("");
 const active=useRef(true),seq=useRef(0),candidateSeq=useRef(0),listSeq=useRef(0),writeLock=useRef(false),pending=useRef<{caseId:string;body:string;file:File|null;id:string}|null>(null);
 const generation=useRef(getSessionGeneration());
 const current=()=>active.current&&isSessionGenerationCurrent(generation.current);
 const schools=records.filter(r=>r.kind==="school"&&r.data.linkedAccountId&&r.data.supportTeamId);
 const teamId=String(schools.find(r=>r.id===schoolId)?.data.supportTeamId||"");
 const teamMemberIds=new Set(records.filter(r=>r.kind==="member"&&r.teamId===teamId).map(r=>String(r.data.userId)));
 const assignees=staff.filter(s=>s.id===scope.userId&&dev||s.role==="customer_service"&&teamMemberIds.has(s.id));
 const name=(id:string)=>staff.find(s=>s.id===id)?.fullName|| (id===scope.userId?"Me":"Assigned staff");
 async function loadCases(after?:string){
  const run=++listSeq.current;listStarted.current=Date.now();setLoading(true);setError("");
  try{const result=await apiClient<Page<CaseRow>>(base+"/cases"+(after?"?after="+path(after):""));if(!current()||run!==listSeq.current)return;setCases(old=>after?append(old,result.items):result.items);setNext(result.next);}
  catch(e){if(current()&&run===listSeq.current){setCases([]);setNext(null);setError(err(e));}}
  finally{if(current()&&run===listSeq.current)setLoading(false);}
 }
 async function openCase(id:string,before?:string,quiet=false){
  const run=++seq.current;setError("");setLoading(true);
  if(!before){setSelected(id);if(!quiet){openStarted.current=Date.now();setThread(null);setCaseEdit(null);}lastRevision.current=activity.data?.items.find(r=>r.id===id)?.revision||"";setActivityNotice(false);}
  try{const result=await apiClient<Thread>(base+"/cases/"+path(id)+"/messages"+(before?"?before="+path(before):""));
   if(!current()||run!==seq.current)return;
   if(result.case.id!==id)throw Error("Unexpected case response.");
   setThread(old=>before&&old?.case.id===id?{...result,readThrough:old.readThrough,messages:append(result.messages,old.messages)}:result);
   setCases(old=>old.map(r=>r.id===id?result.case:r));
  }catch(e){if(current()&&run===seq.current){const status=(e as {status?:number})?.status;if(!quiet||status===401||status===403)setThread(null);if(status===401||status===403){setDraft("");setFile(null);pending.current=null;}setError(err(e));}}
  finally{if(current()&&run===seq.current)setLoading(false);}
 }
 async function loadCandidates(id:string,after?:string){
  const run=++candidateSeq.current;setError("");
  if(!after){setCandidates([]);setCandidateId("");setCandidateNext(null);}
  if(!id)return;
  try{const result=await apiClient<Page<Candidate>>(base+"/schools/"+path(id)+"/conversations"+(after?"?after="+path(after):""));if(!current()||run!==candidateSeq.current)return;setCandidates(old=>after?append(old,result.items):result.items);setCandidateNext(result.next);}
  catch(e){if(current()&&run===candidateSeq.current)setError(err(e));}
 }
 function back(){if(writeLock.current)return;if((draft.trim()||file)&&!window.confirm("Discard the unsent message?"))return;seq.current++;setSelected("");setThread(null);setDraft("");setFile(null);pending.current=null;setAssignment(false);setCaseEdit(null);void loadCases();}
 function newAssignment(){if(!dev||selected||writeLock.current)return;setSchoolId("");setCandidateId("");setCandidates([]);setCandidateNext(null);setAssignee(scope.userId);setPriority("normal");setDue("");setAssignment(true);setError("");}
 function reassign(){if(!thread||!dev)return;setSchoolId(thread.case.schoolRecordId);setCandidateId(thread.conversationId||"");setAssignee(thread.case.assigneeId);setAssignment(true);setError("");}
 async function assign(){
  if(writeLock.current||!dev)return;writeLock.current=true;setSaving(true);setError("");
  try{const result=await apiClient<CaseRow>(base+"/assign",{method:"POST",body:{schoolRecordId:schoolId,conversationId:candidateId,assigneeId:assignee,priority,dueDate:due||undefined,...(thread?{caseId:thread.case.id,version:thread.case.version}:{})}});if(!current())return;setAssignment(false);onChanged();await openCase(result.id);activity.refresh();}
  catch(e){if(current())setError(err(e));}finally{writeLock.current=false;if(current())setSaving(false);}
 }
 async function send(){
  if(writeLock.current||!thread||(!draft.trim()&&!file))return;
  const id=thread.case.id,body=draft.trim();if(!pending.current||pending.current.caseId!==id||pending.current.body!==body||pending.current.file!==file)pending.current={caseId:id,body,file,id:crypto.randomUUID()};
  writeLock.current=true;setSending(true);setError("");
  try{
   let payload:FormData|{body:string;clientId:string}={body,clientId:pending.current.id};
   if(file){const form=new FormData();form.append("body",body);form.append("clientId",pending.current.id);form.append("file",file,file.name);payload=form;}
   await apiClient(base+"/cases/"+path(id)+"/reply",{method:"POST",body:payload});if(!current())return;pending.current=null;setDraft("");setFile(null);await openCase(id);activity.refresh();
  }
  catch(e){if(current())setError(err(e));}finally{writeLock.current=false;if(current())setSending(false);}
 }
 async function saveCase(){
  if(!thread||!caseEdit||writeLock.current)return;writeLock.current=true;setSaving(true);setError("");
  const row=thread.case;
  try{await apiClient("/platform-operations/records/"+path(row.id),{method:"PATCH",body:{version:row.version,teamId:row.teamId,schoolRecordId:row.schoolRecordId,assigneeId:row.assigneeId,data:caseEdit}});if(!current())return;setCaseEdit(null);onChanged();await openCase(row.id);activity.refresh();}
  catch(e){if(current())setError(err(e));}finally{writeLock.current=false;if(current())setSaving(false);}
 }
 function chooseFile(chosen:File|undefined){
  if(!chosen)return;
  if(chosen.size<=0||chosen.size>(thread?.maxAttachmentBytes||15*1024*1024)){setError("Choose a non-empty attachment within the allowed size.");return;}
  setFile(chosen);setError("");
 }
 async function download(messageId:string,a:Attachment){
  if(!thread||downloading)return;
  const id=thread.case.id,k=messageId+"/"+a.index;setDownloading(k);setError("");
  try{
   const result=await apiClient<{url:string;name:string}>(base+"/cases/"+path(id)+"/attachments/"+path(messageId)+"/"+a.index);
   if(!current()||selectedRef.current!==id)return;
   const url=new URL(result.url);
   if(url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname)))throw Error("Invalid attachment URL.");
   const anchor=document.createElement("a");anchor.href=url.href;anchor.download=result.name;anchor.rel="noopener noreferrer";anchor.referrerPolicy="no-referrer";document.body.appendChild(anchor);anchor.click();anchor.remove();
  }catch(e){if(current())setError(err(e));}finally{if(current())setDownloading("");}
 }
 const selectedRef=useRef(selected);selectedRef.current=selected;
 const attachments=(messageId:string,items:Attachment[]|undefined)=>(items||[]).map(a=><button type="button" className="po-hub-file" key={a.index} disabled={!!downloading} onClick={()=>void download(messageId,a)} title="Download attachment"><span aria-hidden="true">📎</span><span>{a.name}<small>{a.sizeBytes<1024? a.sizeBytes+" B":Math.round(a.sizeBytes/1024)+" KB"}</small></span><span>{downloading===messageId+"/"+a.index?"…":"↓"}</span></button>);
 // A poll never downloads transcripts. Only a changed selected case refreshes its page.
 useEffect(()=>{
  if(activity.status==="denied"){seq.current++;setCases([]);setThread(null);setDraft("");setFile(null);pending.current=null;setError("Hub access is no longer available.");return;}
  if(activity.status!=="ready"||!activity.data)return;
  const map=new Map(activity.data.items.map(r=>[r.id,r]));
  if(seenActivity.current!==activity.data&&!writeLock.current){seenActivity.current=activity.data;if((activity.data.requestStartedAt||0)>=listStarted.current)setCases(old=>old.filter(r=>map.has(r.id)));}
  const signature=activity.data.items.map(r=>r.id+":"+r.revision).join("|");
  const changed=lastRegister.current!==null&&lastRegister.current!==signature;
  if(selected){
   const entry=map.get(selected);
   if(!entry&&!loading&&!writeLock.current&&(activity.data.requestStartedAt||0)>=openStarted.current){seq.current++;setThread(null);setDraft("");setFile(null);pending.current=null;setAssignment(false);setCaseEdit(null);setError("This case is no longer available.");}
   else if(entry&&thread&&!loading&&!writeLock.current&&lastRevision.current!==entry.revision){
    if(caseEdit||assignment||thread.messages.length>50){setActivityNotice(true);}
    else {lastRevision.current=entry.revision;void openCase(selected,undefined,true);}
   }
  }else if(changed&&!loading&&!assignment&&!writeLock.current){
   setActivityNotice(true);
   if(cases.length<=25){setActivityNotice(false);void loadCases();}
  }
  if(!loading&&!writeLock.current&&!assignment)lastRegister.current=signature;
 },[activity.data,activity.status,selected,loading,assignment,caseEdit,thread?.case.id]);
 // Acknowledge only a server-returned visible message, after the conversation is shown.
 useEffect(()=>{
  if(!thread||!thread.readThrough||thread.case.id!==selected)return;
  const acknowledge=()=>{
   if(document.visibilityState!=="visible"||!navigator.onLine||!current()||selectedRef.current!==thread.case.id)return;
   const key=thread.case.id+"/"+thread.readThrough;
   if(marked.current===key||markInFlight.current===key)return;
   markInFlight.current=key;
   void apiClient(base+"/cases/"+path(thread.case.id)+"/read",{method:"POST",body:{throughId:thread.readThrough}}).then(()=>{if(current()){marked.current=key;activity.refresh();}}).catch(()=>{/* Next visible conversation refresh can retry. */}).finally(()=>{if(markInFlight.current===key)markInFlight.current="";});
  };
  acknowledge();document.addEventListener("visibilitychange",acknowledge);window.addEventListener("online",acknowledge);
  return()=>{document.removeEventListener("visibilitychange",acknowledge);window.removeEventListener("online",acknowledge);};
 },[thread,selected]);
 useEffect(()=>{active.current=true;void loadCases();return()=>{active.current=false;seq.current++;listSeq.current++;candidateSeq.current++;};},[]);
 useEffect(()=>{
  const add=()=>newAssignment(),search=(e:Event)=>setQuery(String((e as CustomEvent).detail||"")),f=()=>setFilter(v=>!v),m=()=>setMore(v=>!v),print=()=>{const rows=(selected&&thread?[thread.case]:filtered).map(r=>({subject:r.subject,school:r.schoolName,assignee:name(r.assigneeId),status:String(r.data.status),followUp:String(r.data.dueDate||"—"),updated:stamp(r.updatedAt)}));printBranchTable({title:"Hub cases",subtitle:"Case register · visible records (messages excluded)",columns:[{key:"subject",label:"Conversation"},{key:"school",label:"School"},{key:"assignee",label:"Assigned to"},{key:"status",label:"Case status"},{key:"followUp",label:"Follow-up"},{key:"updated",label:"Updated"}],rows});};
  window.addEventListener("eleeveon-hub-case-add",add);window.addEventListener("eleeveon-hub-case-search",search);window.addEventListener("eleeveon-hub-case-filter",f);window.addEventListener("eleeveon-hub-case-more",m);window.addEventListener("eleeveon-hub-case-print",print);
  return()=>{window.removeEventListener("eleeveon-hub-case-add",add);window.removeEventListener("eleeveon-hub-case-search",search);window.removeEventListener("eleeveon-hub-case-filter",f);window.removeEventListener("eleeveon-hub-case-more",m);window.removeEventListener("eleeveon-hub-case-print",print);};
 });
 const unread=(id:string)=>activity.data?.items.find(r=>r.id===id)?.unreadCount||0;
 const filtered=cases.filter(r=>(!status||r.data.status===status)&&[r.subject,r.schoolName,name(r.assigneeId),r.data.priority].join(" ").toLowerCase().includes(query.toLowerCase())).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 const closed=thread&&["closed","resolved"].includes(String(thread.case.data.status));
 return <div className="po-hub">
  {!selected&&!assignment&&onBackToWork&&<WorkspacePickerTrail back={{label:"Customer service",onClick:onBackToWork}} context="Hub cases"/>}
  {activity.status==="stale"&&<small role="status" className="po-hub-update">Hub updates paused. Reconnect or refresh.</small>}
  {error&&<div className="po-error" role="alert">{error}</div>}
  {assignment?<div className="po-card"><div className="po-actions"><b>{thread?"Reassign case":"Assign Hub conversation"}</b><span className="po-spacer"/><button disabled={saving} onClick={()=>{setAssignment(false);candidateSeq.current++;}}>Cancel</button></div><div className="po-form-grid">
   <label>School<select aria-label="School" disabled={!!thread||saving} value={schoolId} onChange={e=>{setSchoolId(e.target.value);setAssignee(scope.userId);void loadCandidates(e.target.value);}}><option value="">Select school</option>{schools.map(s=><option key={s.id} value={s.id}>{String(s.data.name)}</option>)}</select></label>
   {!thread&&<label>Conversation<select aria-label="Conversation" disabled={!schoolId||saving} value={candidateId} onChange={e=>setCandidateId(e.target.value)}><option value="">Select conversation</option>{candidates.map(c=><option value={c.id} key={c.id}>{c.subject} · {stamp(c.updatedAt)}</option>)}</select></label>}
   {!thread&&candidateNext&&<button disabled={saving} onClick={()=>void loadCandidates(schoolId,candidateNext)}>Load more conversations</button>}
   {!schools.length&&<small className="po-span">In Schools, link the customer's account and customer service team before assigning a conversation.</small>}
   <label>Assigned to<select aria-label="Assigned to" value={assignee} disabled={saving} onChange={e=>setAssignee(e.target.value)}><option value="">Select person</option>{assignees.map(s=><option key={s.id} value={s.id}>{s.fullName}{s.id===scope.userId?" (me)":""}</option>)}</select></label>
   {!thread&&<><label>Priority<select value={priority} onChange={e=>setPriority(e.target.value)}>{["low","normal","high","urgent"].map(p=><option key={p}>{p}</option>)}</select></label><label>Follow-up date<input type="date" value={due} onChange={e=>setDue(e.target.value)}/></label></>}
  </div><div className="po-actions"><span className="po-spacer"/><button className="po-primary" disabled={saving||!schoolId||!candidateId||!assignee} onClick={()=>void assign()}>{saving?"Saving…":thread?"Reassign":"Assign case"}</button></div></div>:selected?<>
   <WorkspacePickerTrail back={{label:"Hub cases",onClick:back}} context={thread?.case.subject||"Conversation"}/>
   <div className="po-actions"><button disabled={loading||sending||saving} onClick={()=>{void openCase(selected);activity.refresh();}}>{activityNotice?"New updates · Refresh":"Refresh"}</button>{thread&&<><button disabled={saving||sending} onClick={()=>setCaseEdit({...thread.case.data})}>Case details</button>{dev&&<button disabled={saving||sending} onClick={reassign}>Reassign</button>}<span className="po-spacer"/><span className="po-pill">{String(thread.case.data.status)}</span></>}</div>
   {caseEdit&&thread&&<div className="po-card po-form-grid"><label>Case status<select aria-label="Case status" value={String(caseEdit.status)} onChange={e=>setCaseEdit({...caseEdit,status:e.target.value,completedDate:["resolved","closed"].includes(e.target.value)?String(caseEdit.completedDate||date()):null})}>{TICKET_STATUS.map(s=><option key={s}>{s}</option>)}</select></label><label>Priority<select value={String(caseEdit.priority)} onChange={e=>setCaseEdit({...caseEdit,priority:e.target.value})}>{["low","normal","high","urgent"].map(s=><option key={s}>{s}</option>)}</select></label><label>Follow-up date<input type="date" value={String(caseEdit.dueDate||"")} onChange={e=>setCaseEdit({...caseEdit,dueDate:e.target.value})}/></label>{["resolved","closed"].includes(String(caseEdit.status))&&<label>Resolved date<input type="date" value={String(caseEdit.completedDate||"")} onChange={e=>setCaseEdit({...caseEdit,completedDate:e.target.value})}/></label>}<label className="po-span">Internal case notes<textarea rows={3} value={String(caseEdit.notes||"")} onChange={e=>setCaseEdit({...caseEdit,notes:e.target.value})}/></label><div className="po-actions po-span"><small>Case tracking does not change the customer's Hub status.</small><span className="po-spacer"/><button disabled={saving} onClick={()=>setCaseEdit(null)}>Cancel</button><button className="po-primary" disabled={saving} onClick={()=>void saveCase()}>Save case</button></div></div>}
   {thread?<div className="po-card po-hub-thread"><header><b>{thread.case.schoolName}</b><small>Hub: {thread.case.hubStatus} · {name(thread.case.assigneeId)}</small></header><div className="po-hub-messages">
    <div className={"po-hub-message "+(thread.opening.authorType==="platform"?"platform":"")}><small>{thread.opening.authorType==="platform"?"Eleeveon":"School"} · {stamp(thread.opening.createdAt)}</small><div>{thread.opening.body}</div>{attachments("opening",thread.opening.attachments)}</div>
    {thread.next&&<button disabled={loading} onClick={()=>void openCase(selected,thread.next!)}>Load older replies</button>}
    {thread.messages.map(m=><div key={m.id} className={"po-hub-message "+(m.authorType==="platform"?"platform":"")}><small>{m.mine?"You":m.authorType==="platform"?"Eleeveon":"School"} · {stamp(m.createdAt)}</small><div>{m.unavailable||m.body}</div>{attachments(m.id,m.attachments)}</div>)}
   </div>{file&&<div className="po-hub-file-ready"><span>📎 {file.name}</span><button disabled={sending} onClick={()=>setFile(null)}>Remove</button></div>}<form className="po-hub-compose" onSubmit={e=>{e.preventDefault();void send();}}><input ref={filePicker} type="file" hidden aria-label="Choose attachment" onChange={e=>{chooseFile(e.target.files?.[0]);e.target.value="";}}/><button type="button" disabled={sending||saving||!!closed} aria-label="Attach file" title="Attach file" onClick={()=>filePicker.current?.click()}>📎</button><textarea aria-label="Reply to school" placeholder={closed?"Reopen the case to reply":"Type a reply…"} value={draft} maxLength={10000} rows={2} disabled={sending||saving||!!closed} onChange={e=>setDraft(e.target.value)}/><button type="submit" className="po-primary" disabled={sending||saving||!!closed||(!draft.trim()&&!file)}>{sending?"Sending…":"Send"}</button></form></div>:<div className="po-state">{loading?"Loading conversation…":"Conversation unavailable."}</div>}
  </>:<>
   <div className="po-actions po-list-heading"><span>{cases.length} loaded case(s){activity.data?.totalUnread? <span className="po-hub-unread" role="status">{activity.data.totalUnread} unread</span>:null}</span><div className="po-actions"><button disabled={loading} onClick={()=>{setActivityNotice(false);void loadCases();activity.refresh();}}>{activityNotice?"Updates available · Refresh":"Refresh"}</button>{dev&&<button className="po-primary" onClick={newAssignment}>Assign conversation</button>}</div></div>
   {(filter||query)&&<div className="po-filter"><label>Search<input value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Case status<select aria-label="Case status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{TICKET_STATUS.map(s=><option key={s}>{s}</option>)}</select></label></div>}
   {more&&<div className="po-actions"><button onClick={()=>setLayout("auto")}>Automatic</button><button onClick={()=>setLayout("table")}>Table</button><button onClick={()=>setLayout("list")}>List</button><button onClick={()=>setMore(false)}>Close</button></div>}
   {loading&&!cases.length?<div className="po-state">Loading Hub cases…</div>:!filtered.length?<div className="po-state">{cases.length?"No matching cases.":"No assigned Hub conversations."}</div>:<div className={"po-table po-layout-"+layout}><table><thead><tr>{["Conversation","School","Assigned to","Case status","Follow-up","Updated","Actions"].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td data-label="Conversation"><b>{r.subject}</b>{unread(r.id)>0&&<span className="po-hub-unread">{unread(r.id)} unread</span>}<small>{String(r.data.priority)} priority</small></td><td data-label="School">{r.schoolName}</td><td data-label="Assigned to">{name(r.assigneeId)}</td><td data-label="Case status"><span className="po-pill">{String(r.data.status)}</span></td><td data-label="Follow-up">{String(r.data.dueDate||"—")}</td><td data-label="Updated">{stamp(r.updatedAt)}</td><td data-label="Actions"><button onClick={()=>void openCase(r.id)}>Open</button></td></tr>)}</tbody></table></div>}
   {next&&<div className="po-actions"><button disabled={loading} onClick={()=>void loadCases(next)}>Load more cases</button></div>}
  </>}
 </div>;
}
