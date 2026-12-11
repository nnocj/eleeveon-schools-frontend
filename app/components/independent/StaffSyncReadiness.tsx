'use client';
import {useEffect,useState} from 'react';
import type {VerifiedIndependentIdentity} from '../../lib/auth/independentVerifiedIdentity';
import {apiClient} from '../../lib/api/apiClient';
import {staffProposalEnabled} from '../../lib/independent/managedStaffRevision';
import {restoreVerifiedIndependentIdentity} from '../../lib/auth/independentVerifiedIdentity';
import {revalidateIndependentIdentity} from '../../lib/auth/revalidateIndependentIdentity';
import {getSessionGeneration,isSessionGenerationCurrent,registerSessionAbortController} from '../../lib/auth/sessionGeneration';
import {flushStaffProposals,listStaffProposals,summarizeStaffQueue,STAFF_QUEUE_CHANGED} from '../../lib/independent/staffProposalQueue';
import {startJournalScheduler,type SchedulerState} from '../../lib/independent/journalScheduler';
import {startWorkspaceSyncScheduler,resetWorkspaceSyncRetry,workspaceSyncKey,type WorkspaceSyncStatus} from '../../lib/independent/workspaceSyncScheduler';
import {staffCacheScope,readStaffRosterCache,writeStaffRosterCache,clearStaffRosterCache,validateStaffRoster,type StaffRosterSnapshot} from '../../lib/independent/staffRosterCache';
type Status={accountId:string;membershipId:string;role:string;schoolId:string;branchId:string;teacherId:string|null;edition:string;connected:boolean};
export default function StaffSyncReadiness({identity}:{identity:VerifiedIndependentIdentity}){return <StaffRoster key={JSON.stringify([staffCacheScope(identity.grant),identity.grant.installationId,identity.grant.licenseId])} identity={identity}/>;}
function StaffRoster({identity}:{identity:VerifiedIndependentIdentity}){
 const g=identity.grant;const scope=staffCacheScope(g);
 const managed=staffProposalEnabled(g.accountId);
 const retryKey=workspaceSyncKey(scope,g.installationId??'','staff-upload');
 const [counts,setCounts]=useState<ReturnType<typeof summarizeStaffQueue>|null>(null);
 const [attempt,setAttempt]=useState(0),[blocked,setBlocked]=useState(false);
 const [enabled,setEnabled]=useState(managed);const [snapshot,setSnapshot]=useState<StaffRosterSnapshot|null>(null);const [message,setMessage]=useState(managed?'Checking pending staff edits…':'Experimental staff roster cache disabled.');
 useEffect(()=>{if(!managed||g.role==='owner')return;let active=true,revision=0;const generation=getSessionGeneration(),session=new AbortController(),unregister=registerSessionAbortController(session);const valid=()=>active&&!session.signal.aborted&&isSessionGenerationCurrent(generation);let timer:ReturnType<typeof setTimeout>|undefined;
  const refresh=async()=>{if(!valid())return;const n=++revision;try{const entries=await listStaffProposals(scope);if(valid()&&n===revision)setCounts(summarizeStaffQueue(entries));}catch{if(valid()&&n===revision)setCounts(null);}};
  const wake=()=>{if(!valid())return;if(timer!==undefined)clearTimeout(timer);timer=setTimeout(()=>{timer=undefined;void refresh();},500);};
  void refresh();window.addEventListener(STAFF_QUEUE_CHANGED,wake);window.addEventListener('focus',wake);window.addEventListener('online',wake);
  // Cross-tab writes are reflected on focus or the next visible periodic check; no record contents are emitted.
  const periodic=setInterval(()=>{if(document.visibilityState==='visible')wake();},60_000);
  const abort=()=>{if(active)setCounts(null);};session.signal.addEventListener('abort',abort,{once:true});
  return()=>{active=false;session.abort();unregister();revision++;if(timer!==undefined)clearTimeout(timer);clearInterval(periodic);window.removeEventListener(STAFF_QUEUE_CHANGED,wake);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);};
 },[managed,scope,g.role]);
 // Expire legacy roster at its actual deadline instead of waking React every second.
 useEffect(()=>{if(!snapshot)return;const expire=()=>setSnapshot(v=>v&&v.expiresAt<=Date.now()?null:v);const timer=setTimeout(expire,Math.max(0,Math.min(2_147_000_000,snapshot.expiresAt-Date.now())));window.addEventListener('focus',expire);return()=>{clearTimeout(timer);window.removeEventListener('focus',expire);};},[snapshot]);
 useEffect(()=>{if(!enabled||g.role==='owner')return;let active=true;const generation=getSessionGeneration(),c=new AbortController();const unregister=registerSessionAbortController(c);
 const guard=()=>{c.signal.throwIfAborted();if(!isSessionGenerationCurrent(generation))throw Error('Staff session changed');};
 const cycle=async(signal:AbortSignal)=>{
 const verify=async()=>{
 guard();if(managed){const fresh=await restoreVerifiedIndependentIdentity();if(!fresh||staffCacheScope(fresh.grant)!==scope||fresh.grant.installationId!==g.installationId||fresh.grant.licenseId!==g.licenseId)throw Error('Verified staff installation required');const result=await revalidateIndependentIdentity(fresh);guard();if(result==='offline')throw Error('Online verification temporarily unavailable');if(result!=='verified')throw Error('Verified staff installation required');}
 const s=await apiClient<Status>('/drive-connection/staff-sync/status',{signal});signal.throwIfAborted();guard();
 if(s.accountId!==g.accountId||s.membershipId!==g.membershipId||s.role!==g.role||s.schoolId!==g.schoolId||s.branchId!==g.branchId||s.teacherId!==g.teacherId||s.edition!==g.edition)throw new Error('Staff scope changed');
 return s;};
 if(managed){
  guard();const entries=await listStaffProposals(scope);const pending=entries.filter(e=>!e.accepted);guard();
  if(!pending.length){if(active)setMessage(`${entries.filter(e=>e.published).length} published and recovered; ${entries.filter(e=>e.accepted&&!e.published).length} uploaded awaiting publication or refresh.`);return;}
  const uploaded=await flushStaffProposals(scope,async()=>{const current=await verify();if(!current.connected)throw Error('Drive disconnected');guard();},signal,{licenseId:g.licenseId,installationId:g.installationId});
  if(active)setMessage(`${uploaded} staff proposals uploaded; Owner application pending.`);return;
 }
 const s=await verify();
 if(!s.connected){await clearStaffRosterCache(scope);if(active){setSnapshot(null);setMessage('Drive disconnected.');}return;}
 const r=await apiClient<{published:boolean;roster:unknown;expiresAt?:number}>('/drive-connection/staff-sync/roster',{signal});signal.throwIfAborted();
 if(!r.published){await clearStaffRosterCache(scope);if(active){setSnapshot(null);setMessage('No current roster.');}return;}
 const valid=validateStaffRoster(r);await writeStaffRosterCache(scope,valid);
 const uploaded=await flushStaffProposals(scope,async()=>{const current=await verify();if(!current.connected)throw Error('Drive disconnected');guard();},signal);if(active){setSnapshot(valid);setMessage(`Roster cached; ${uploaded} proposals uploaded (not yet applied).`);}
 };
 const report=(state:SchedulerState|WorkspaceSyncStatus)=>{if(!active)return;if(state.phase==='retry'){setMessage(state.message+'; pending edits retained.');}if(state.phase==='offline'&&managed){setMessage('Offline — pending staff edits retained.');return;}if(state.phase==='offline'){void readStaffRosterCache(scope).then(v=>{if(active&&!navigator.onLine){setSnapshot(v);setMessage(v?'Offline — cached roster.':'Offline — no valid cached roster.');}}).catch(()=>{if(active)setSnapshot(null);});}if(state.phase==='blocked'){setBlocked(true);setSnapshot(null);setMessage(state.message+' — pending edits are retained.');if(!managed)void clearStaffRosterCache(scope).catch(()=>{});}};
 const stop=managed?startWorkspaceSyncScheduler({cycle:async signal=>{await cycle(signal);return 'complete';},report,storage:localStorage,key:retryKey}):startJournalScheduler(cycle,report,60000);
 c.signal.addEventListener('abort',stop,{once:true});return()=>{active=false;c.abort();stop();unregister();};
 },[enabled,scope,g.accountId,g.membershipId,g.role,g.schoolId,g.branchId,g.teacherId,g.edition,g.installationId,g.licenseId,managed,retryKey,attempt]);
 if(g.role==='owner')return null;
 function retry(){try{resetWorkspaceSyncRetry(localStorage,retryKey);setBlocked(false);setAttempt(n=>n+1);setMessage('Checking pending staff edits…');}catch{setMessage('Cannot reset retry state; pending edits retained.');}}
 return <section className="px-4 py-2 text-xs space-y-1" aria-label="Staff synchronization"><p role="status">{message}</p>{managed&&<details><summary>Staff synchronization details</summary>{counts?<dl className="grid grid-cols-2 gap-1 py-2"><dt>Queued on this device</dt><dd>{counts.pending}</dd><dt>Uploaded, awaiting publication or refresh</dt><dd>{counts.awaiting}</dd><dt>Published and recovered</dt><dd>{counts.recovered}</dd></dl>:<p>Queue counts unavailable; this does not mean the queue is empty.</p>}<p>Counts are for the authorized local workspace. Upload does not mean the Owner has applied the edit. Published records require verified workspace recovery.</p></details>}<button type="button" onClick={()=>{if(enabled){setEnabled(false);setSnapshot(null);void clearStaffRosterCache(scope).catch(()=>setMessage('Cache removal failed; retry without clearing school data.'));setMessage(managed?'Staff uploads paused; queued edits retained.':'Experimental cache disabled.');}else {setBlocked(false);setEnabled(true);}}}>{enabled?(managed?'Pause staff uploads':'Disable experimental cache'):(managed?'Resume staff uploads':'Enable experimental cache (test device only)')}</button>{managed&&enabled&&blocked&&<button type="button" className="ml-3 underline" onClick={retry}>Retry staff uploads</button>}{snapshot&&snapshot.expiresAt>Date.now()&&<details><summary>Cached roster ({snapshot.roster.length})</summary>Diagnostic only; not imported into portal records.</details>}</section>;
}
