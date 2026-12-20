'use client';
import {useEffect,useRef,useState} from 'react';
import type {planRenewablePortal} from '../../lib/auth/renewablePortalPreflight';
import {browserRenewableSession} from '../../lib/auth/renewableSessionBrowser';
import {registerSessionAbortController} from '../../lib/auth/sessionGeneration';
import {captureRenewableNewDraft,type NewStaffDraft} from '../../lib/independent/renewableNewStaffDraft';
import {reconcileRenewableStaffAcknowledgements} from '../../lib/independent/renewableStaffAcknowledgements';
import {APP_DB_NAME} from '../../lib/db/db-version';
import {sameSummaryScope} from '../../lib/independent/renewableReadOnlySummary';
import {captureRenewableExistingDraft,flushRenewableStaffDrafts,renewableQueueStatus,type RenewableDraftInput} from '../../lib/independent/renewableStaffQueue';
type Plan=ReturnType<typeof planRenewablePortal>;
export default function RenewableStaffDrafts({plan}:{plan:Plan}){
 const [kind,setKind]=useState<RenewableDraftInput['kind']>(plan.membership.role==='teacher'?'score':'student_name'),[recordId,setRecordId]=useState(''),[value,setValue]=useState(''),[counts,setCounts]=useState({pending:0,awaiting:0,recovered:0}),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [create,setCreate]=useState(false),[target,setTarget]=useState({studentId:'',classId:'',academicPeriodId:'',subjectId:'',classSubjectId:'',assessmentId:'',academicStructureId:'',date:''});
 const latest=useRef(plan);latest.current=plan;
 const active=useRef<AbortController|null>(null),mounted=useRef(false);
 const run=async(action:'capture'|'retry'|'automatic')=>{
  if(!mounted.current||active.current||APP_DB_NAME!==latest.current.databaseName)return;
  const ctrl=new AbortController();active.current=ctrl;const unregister=registerSessionAbortController(ctrl);const timer=setTimeout(()=>ctrl.abort(),45000);setBusy(true);
  try{
   const session=await browserRenewableSession(),before=await session.runtime.preflight(),selector=new URLSearchParams(window.location.search).get('license');
   const current=()=>mounted.current&&active.current===ctrl&&!ctrl.signal.aborted&&session.current()&&document.visibilityState==='visible'&&selector===new URLSearchParams(window.location.search).get('license')&&selector===before.licenseId&&sameSummaryScope(before,latest.current);
   if(!current())throw Error('Workspace changed');
   const verify=()=>session.runtime.preflight();
   if(action==='capture'){
    if(!value.trim())throw Error('Proposed value required');
    if(create){if(kind==='student_name')throw Error('New student proposals unavailable');const {studentId,classId,academicPeriodId,subjectId,classSubjectId,assessmentId,academicStructureId,date}=target;const input:NewStaffDraft=kind==='score'?{kind,studentId,classId,academicPeriodId,subjectId,classSubjectId,assessmentId,score:Number(value)}:{kind,studentId,classId,academicPeriodId,academicStructureId,date,status:value as 'present'|'absent'|'late'};await captureRenewableNewDraft(before,input,selector,APP_DB_NAME,ctrl.signal,verify,current);}
    else{if(!recordId.trim())throw Error('Record required');const input:RenewableDraftInput=kind==='score'?{kind,recordId:recordId.trim(),score:Number(value)}:kind==='attendance'?{kind,recordId:recordId.trim(),status:value as 'present'|'absent'|'late'}:{kind,recordId:recordId.trim(),fullName:value};await captureRenewableExistingDraft(before,input,selector,APP_DB_NAME,ctrl.signal,verify,current);}
    if(current()){setRecordId('');setValue('');setMessage('Draft saved locally. Not yet published.');}
   }
   if(navigator.onLine){const sent=await flushRenewableStaffDrafts(before,ctrl.signal,verify,current,action==='retry');if(sent&&current())setMessage(`${sent} proposal(s) accepted; awaiting Owner publication.`);const confirmed=await reconcileRenewableStaffAcknowledgements(before,ctrl.signal,verify,current);if(confirmed&&current())setMessage(`${confirmed} publication acknowledgement(s) verified. Refresh staff records to receive the current projection.`);}
   const next=await renewableQueueStatus(before);if(current())setCounts(next);
  }catch{if(mounted.current&&active.current===ctrl&&!ctrl.signal.aborted)setMessage('Operation unavailable or submission interrupted. Saved drafts are retained; check the verified baseline, permissions, network and conflicts.');}
  finally{clearTimeout(timer);unregister();if(active.current===ctrl){active.current=null;if(mounted.current)setBusy(false);}}
 };
 const runRef=useRef(run);runRef.current=run;
 useEffect(()=>{mounted.current=true;const wake=()=>{if(document.visibilityState==='visible')void runRef.current('automatic');};window.addEventListener('online',wake);wake();return()=>{mounted.current=false;active.current?.abort();active.current=null;window.removeEventListener('online',wake);};},[]);
 return <section className="rounded-xl border p-4 space-y-3"><h2 className="font-semibold">Staff draft queue — pilot</h2><p className="text-sm">Capture existing corrections or eligible new score and attendance proposals from an unchanged verified staff projection. Use record identifiers from the pilot dataset. Ordinary portal forms remain disabled.</p><label className="block">Record type<select className="block w-full border rounded p-2" value={kind} onChange={e=>{setKind(e.target.value as RenewableDraftInput['kind']);setCreate(false);setValue('');}}>{plan.membership.role==='teacher'?<><option value="score">Assessment score</option>{plan.features.attendance&&<option value="attendance">Manual attendance</option>}</>:<option value="student_name">Student name</option>}</select></label>{kind!=='student_name'&&<label className="flex items-center gap-2"><input type="checkbox" checked={create} onChange={e=>setCreate(e.target.checked)}/> Create a missing record</label>}{create?<div className="grid gap-2">{(['studentId','classId','academicPeriodId',...(kind==='score'?['subjectId','classSubjectId','assessmentId']:['academicStructureId','date'])] as (keyof typeof target)[]).map(k=><label key={k}>{k}<input className="block w-full border rounded p-2" type={k==='date'?'date':'text'} maxLength={128} value={target[k]} onChange={e=>setTarget(t=>({...t,[k]:e.target.value.trim()}))}/></label>)}</div>:<label className="block">Existing record ID<input className="block w-full border rounded p-2" value={recordId} maxLength={128} onChange={e=>setRecordId(e.target.value)}/></label>}<label className="block">Proposed value{kind==='attendance'?<select className="block w-full border rounded p-2" value={value} onChange={e=>setValue(e.target.value)}><option value="">Select status</option><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option></select>:<input className="block w-full border rounded p-2" type={kind==='score'?'number':'text'} min={kind==='score'?0:undefined} step={kind==='score'?'any':undefined} maxLength={300} value={value} onChange={e=>setValue(e.target.value)}/>}</label><div className="flex gap-2 flex-wrap"><button className="rounded border px-3 py-2" disabled={busy||!create&&!recordId.trim()||!value.trim()} onClick={()=>void run('capture')}>Save local draft</button><button className="rounded border px-3 py-2" disabled={busy} onClick={()=>void run('retry')}>Retry pending submissions</button></div><p>Pending: {counts.pending} · Accepted, awaiting publication: {counts.awaiting} · Published: {counts.recovered}</p>{message&&<p role="status">{message}</p>}<p className="text-xs">Automatic attempts run while this verified pilot page is open and online. Accepted drafts are retained and block staff refresh until their exact publication acknowledgements are verified.</p></section>;
}
