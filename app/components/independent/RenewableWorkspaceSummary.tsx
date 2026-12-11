'use client';
import {useEffect,useRef,useState} from 'react';
import {browserRenewableSession} from '../../lib/auth/renewableSessionBrowser';
import type {planRenewablePortal} from '../../lib/auth/renewablePortalPreflight';
import {readOwnerRenewableSummary,sameSummaryScope,validateRenewableSummary,type SchoolSummary} from '../../lib/independent/renewableReadOnlySummary';
import {APP_DB_NAME} from '../../lib/db/db-version';
import {apiClient} from '../../lib/api/apiClient';
import {registerSessionAbortController,subscribeToSessionGeneration} from '../../lib/auth/sessionGeneration';
type Plan=ReturnType<typeof planRenewablePortal>;
export default function RenewableWorkspaceSummary({plan}:{plan:Plan}){
 const [summary,setSummary]=useState<SchoolSummary|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [auto,setAuto]=useState(()=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('recover')==='1');
 const active=useRef<AbortController|null>(null), latest=useRef(plan),autoOwnerReady=useRef(false);latest.current=plan;
 const staff=plan.membership.role!=='super_admin';
 const clear=()=>{active.current?.abort();active.current=null;setSummary(null);setMessage('');setBusy(false);};
 useEffect(()=>{
  const unsubscribe=subscribeToSessionGeneration(clear);const visibility=()=>{if(document.visibilityState!=='visible')clear();};
  window.addEventListener('storage',clear);window.addEventListener('offline',clear);window.addEventListener('online',clear);window.addEventListener('popstate',clear);document.addEventListener('visibilitychange',visibility);
  return()=>{active.current?.abort();active.current=null;unsubscribe();window.removeEventListener('storage',clear);window.removeEventListener('offline',clear);window.removeEventListener('online',clear);window.removeEventListener('popstate',clear);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 useEffect(()=>{const t=setTimeout(clear,Math.max(0,plan.expiresAt*1000-Date.now()));return()=>clearTimeout(t);},[plan.expiresAt]);
 const load=async(restore=false,catchup=false,refresh=false,automatic=false)=>{
  if(active.current)return;const ctrl=new AbortController();active.current=ctrl;const unregister=registerSessionAbortController(ctrl);const timeout=setTimeout(()=>ctrl.abort(),60000);setBusy(true);setSummary(null);setMessage(refresh?'Refreshing authorized staff records…':catchup?'Checking and applying missing journals…':restore?'Restoring authorized records…':'Checking authorized records…');
  try{
   const pilot=await browserRenewableSession(),before=await pilot.runtime.preflight();
   const selector=new URLSearchParams(window.location.search).get('license');
   const current=()=>!ctrl.signal.aborted&&active.current===ctrl&&pilot.current()&&document.visibilityState==='visible'&&selector===new URLSearchParams(window.location.search).get('license')&&sameSummaryScope(before,latest.current);
   if(!current()||selector!==before.licenseId||!sameSummaryScope(before,plan))throw Error('Workspace selection changed');
   if(automatic){
    if(!navigator.onLine||APP_DB_NAME!==before.databaseName||typeof indexedDB.databases!=='function')throw Error('Automatic recovery unavailable');
    const {openRenewableRecoveryDatabase}=await import('../../lib/independent/renewableDatabaseInitialization');const {isEmptyRecoveryTarget}=await import('../../lib/independent/managedRecovery');
    const known=await indexedDB.databases();if(!current())throw Error('Workspace changed');
    let empty=!known.some(d=>d.name===before.databaseName);
    if(!empty){const db=await openRenewableRecoveryDatabase(before,selector,APP_DB_NAME,ctrl.signal,current,indexedDB,true);try{empty=await isEmptyRecoveryTarget(db);}finally{db.close();}}
    if(!current())throw Error('Workspace changed');restore=empty;catchup=!empty&&before.membership.role==='super_admin';refresh=!empty&&before.membership.role!=='super_admin';
   }
   let result:SchoolSummary|null=null,description='';
   if(before.membership.role==='super_admin'&&(restore||catchup)){
    if(!navigator.onLine||APP_DB_NAME!==before.databaseName)throw Error('Online Owner recovery and matching database required');
    const body={licenseId:before.licenseId,installationId:before.installationId,membershipId:before.membership.id,subscriptionId:before.subscriptionId,periodId:before.periodId};
    const request={method:'POST' as const,body,signal:ctrl.signal,headers:{'Cache-Control':'no-store'}};
    const verify=async()=>{const v=await apiClient<Record<string,unknown>>('/drive-connection/managed-recovery/renewable-verify',request);const fresh=await pilot.runtime.preflight();if(!current()||!sameSummaryScope(before,fresh)||Date.now()>=fresh.expiresAt*1000||v.verified!==true||v.accountId!==before.membership.accountId||v.userId!==before.userId||Object.entries(body).some(([k,val])=>v[k]!==val))throw Error('Owner recovery authorization changed');};
    if(catchup){
     const {catchUpRenewableOwner}=await import('../../lib/independent/renewableJournalCatchup');
     const outcome=await catchUpRenewableOwner(before,selector,APP_DB_NAME,ctrl.signal,current,verify,!automatic||autoOwnerReady.current);
     if(outcome.state==='completed'||outcome.state==='refreshed')autoOwnerReady.current=true;
     description=(outcome.state==='completed'||outcome.state==='refreshed')?`${outcome.applied} missing journal batches applied; ${outcome.duplicates} duplicates skipped. Ordinary portal access remains disabled.`:'No pending snapshot recovery checkpoint. Legacy snapshots may require manual review.';
    }else{
    const raw=await apiClient<unknown>('/drive-connection/managed-recovery/renewable-restore',request);
    const after=await pilot.runtime.preflight();if(!current()||!sameSummaryScope(before,after))throw Error('Workspace authorization changed');
    const {restoreRenewableOwnerBackup}=await import('../../lib/independent/renewableOwnerRestore');
    const installed=await restoreRenewableOwnerBackup(raw,after,selector,APP_DB_NAME,ctrl.signal,current,verify);
    description=installed.state==='restored'?`${installed.inserted?.toLocaleString()} Owner records installed. ${installed.legacyCoverage?'Legacy snapshot coverage; review required. ':''}${installed.missingMedia?'Missing backup media; review required. ':''}Use Catch up journals if the snapshot includes a committed journal baseline. Ordinary portal access remains disabled.`:installed.state==='drive-disconnected'?'The school’s Google Drive is disconnected.':installed.state==='no-managed-backup'?'No managed school backup is available yet.':'Existing school records preserved.';
    if(automatic&&installed.state==='restored'){const {catchUpRenewableOwner}=await import('../../lib/independent/renewableJournalCatchup');const outcome=await catchUpRenewableOwner(before,selector,APP_DB_NAME,ctrl.signal,current,verify);if(outcome.state==='completed'){autoOwnerReady.current=true;description+=` ${outcome.applied} subsequent journal batches applied.`;}}
    }
   }else if(before.membership.role==='super_admin'){
    result=await readOwnerRenewableSummary(before,selector,APP_DB_NAME,ctrl.signal,current);
    description=result?'Counts from this device’s existing school database.':'No existing licensed database was found on this device. Use Restore authorized records when online.';
   }else{
    if(!navigator.onLine)throw Error('Online staff verification required');
    if(restore||refresh){
     if(APP_DB_NAME!==before.databaseName)throw Error('Staff database selection mismatch');
     if(!navigator.locks)throw Error('Web Locks required for coordinated staff recovery');
     const {staffCacheScope}=await import('../../lib/independent/staffRosterCache');
     const {listStaffProposals}=await import('../../lib/independent/staffProposalQueue');
     const m=before.membership;if(!m.id||!m.accountId)throw Error('Staff membership missing');
     const {renewableProposalScope}=await import('../../lib/independent/renewableStaffQueue');
     const scopes=[...['independent_essentials','independent_multi_device'].map(edition=>staffCacheScope({accountId:m.accountId,membershipId:m.id!,userId:before.userId,role:m.role,schoolId:m.schoolId,branchId:m.branchId,teacherId:m.teacherId,edition})),renewableProposalScope(before)].sort();
     const checkProposals=async()=>{for(const scope of scopes){if((await listStaffProposals(scope)).some(e=>!e.accepted||!e.published))throw Error('Unresolved staff proposals; reconcile before recovery');}if(!current())throw Error('Workspace authorization changed');};
     await navigator.locks.request('renewable-staff-recovery:'+before.databaseName,{signal:ctrl.signal},async()=>{
      await navigator.locks.request('staff-proposals:'+scopes[0],{signal:ctrl.signal},async()=>navigator.locks.request('staff-proposals:'+scopes[1],{signal:ctrl.signal},async()=>navigator.locks.request('staff-proposals:'+scopes[2],{signal:ctrl.signal},async()=>{
       await checkProposals();
       const raw=await apiClient<unknown>('/drive-connection/staff-sync/renewable-restore',{method:'POST',body:{licenseId:before.licenseId,installationId:before.installationId,membershipId:before.membership.id,subscriptionId:before.subscriptionId,periodId:before.periodId},signal:ctrl.signal,headers:{'Cache-Control':'no-store'}});
       const after=await pilot.runtime.preflight();if(!current()||!sameSummaryScope(before,after)||Date.now()>=after.expiresAt*1000)throw Error('Workspace authorization changed');
       await checkProposals();
       const {restoreRenewableStaffDatabase,refreshRenewableStaffDatabase}=await import('../../lib/independent/renewableStaffRestore');
       const installed=await (refresh?refreshRenewableStaffDatabase:restoreRenewableStaffDatabase)(raw,after,selector,APP_DB_NAME,ctrl.signal,current);
       description=installed.state==='restored'?`${installed.inserted.toLocaleString()} authorized records installed. Ordinary portal access remains disabled.`:installed.state==='refreshed'?`${installed.inserted.toLocaleString()} current authorized records installed. Prior baseline matched; no unresolved local work replaced.`:installed.state==='baseline-adopted'?'Existing records exactly match the verified projection. Refresh baseline recorded without replacing records.':installed.state==='unchanged'?'Staff records already match the verified projection.':installed.state==='drive-disconnected'?'The school’s Google Drive is disconnected.':'No managed school backup is available yet.';
      })));
     });
    }else{
    const response=await apiClient<{state:string;summary:unknown;createdAt?:string}>('/drive-connection/staff-sync/renewable-summary',{method:'POST',body:{licenseId:before.licenseId,installationId:before.installationId,membershipId:before.membership.id,subscriptionId:before.subscriptionId,periodId:before.periodId},signal:ctrl.signal,headers:{'Cache-Control':'no-store'}});
    if(response.state==='ready'){
     result=validateRenewableSummary(response.summary,before.features);
     if(typeof response.createdAt!=='string'||!Number.isFinite(Date.parse(response.createdAt)))throw Error('Invalid backup date');
     description='Authorized counts from the school’s Google Drive backup (snapshot '+new Date(response.createdAt).toLocaleString()+'). Journal catch-up applies only when enabled.';
    }else if(response.summary===null&&response.state==='no-managed-backup')description='No managed school backup is available yet.';
    else if(response.summary===null&&response.state==='drive-disconnected')description='The school’s Google Drive is not connected.';
    else throw Error('Invalid recovery response');
    }
   }
   const after=await pilot.runtime.preflight();if(!current()||!sameSummaryScope(before,after)||Date.now()>=after.expiresAt*1000)throw Error('Workspace authorization changed');
   setSummary(result);setMessage(description);
  }catch{if(active.current===ctrl){setSummary(null);setMessage(refresh?'Staff refresh unavailable. Verify journal history, existing records, unresolved proposals, membership and connection.':catchup?'Journal catch-up unavailable or interrupted. Committed batches are retained; retry after checking authorization, connection and conflicts.':restore?'Restoration unavailable or interrupted. Existing records are never overwritten; check the database and authorization before retrying.':'Read-only inspection unavailable. Check authorization, selected membership, connection and backup status. Local records were not modified.');}}
  finally{clearTimeout(timeout);unregister();if(active.current===ctrl){active.current=null;setBusy(false);}}
 };
 const loadRef=useRef(load);loadRef.current=load;
 useEffect(()=>{if(!auto)return;const wake=()=>{if(navigator.onLine&&document.visibilityState==='visible'&&!active.current)void loadRef.current(false,false,false,true);};const timer=setInterval(wake,120000);window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);wake();return()=>{clearInterval(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake);};},[auto]);
 return <section className="space-y-3 rounded-xl border p-4"><h2 className="font-semibold">{staff?'Authorized Google Drive recovery':'Local school records and recovery'}</h2><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/> Automatically recover or refresh while this pilot is open</label><p className="text-sm">{staff?'Requires online verification, the active staff membership, Owner consent and existing recovery pilot settings. Preview counts, install authorized records into an empty baseline, or refresh an unchanged verified staff projection. A missing baseline can be initialized.':'Inspect existing records or explicitly restore an encrypted managed backup into an empty Owner baseline.'}</p><button className="rounded border px-3 py-2" disabled={busy} onClick={()=>void load()}>{busy?'Checking…':'Check records'}</button>{<button className="rounded border px-3 py-2 ml-2" disabled={busy||APP_DB_NAME!==plan.databaseName} onClick={()=>void load(true)}>Restore authorized records</button>}{staff&&<button className="rounded border px-3 py-2 ml-2" disabled={busy||APP_DB_NAME!==plan.databaseName} onClick={()=>void load(false,false,true)}>Refresh staff records</button>}{!staff&&<button className="rounded border px-3 py-2 ml-2" disabled={busy||APP_DB_NAME!==plan.databaseName} onClick={()=>void load(false,true)}>Catch up journals</button>}{message&&<p role="status">{message}</p>}{summary&&<dl className="grid grid-cols-2 gap-2">{Object.entries(summary).map(([name,value])=><div key={name} className="rounded border p-2"><dt className="capitalize text-sm">{name==='results'?'Computed results':name==='attendance'?'Attendance records':name}</dt><dd className="font-semibold">{value===null?'Not authorized':value.toLocaleString()}</dd></div>)}</dl>}<p className="text-xs">Recovery and conservative refresh only. Published staff proposals can be acknowledged in the draft panel; routine editing and normal portal access are still disabled.</p></section>;
}
