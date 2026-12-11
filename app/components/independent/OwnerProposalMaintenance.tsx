'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {db} from '../../lib/db';
import {startWorkspaceSyncScheduler,resetWorkspaceSyncRetry,workspaceSyncKey,type WorkspaceSyncStatus} from '../../lib/independent/workspaceSyncScheduler';
import {runOwnerProposalCycle} from '../../lib/independent/runOwnerProposalCycle';
import {registerSessionAbortController} from '../../lib/auth/sessionGeneration';
import {managedProposalSyncEnabled} from '../../lib/independent/managedStaffAcknowledgements';

/** Deliberately exclusive within this tab. Other editing tabs must be closed:
 * ordinary direct IndexedDB writes do not all participate in the writer lock. */
export default function OwnerProposalMaintenance({accountId,installationId,children}:{accountId:string;installationId:string;children:ReactNode}){
 const [active,setActive]=useState(false),[stopping,setStopping]=useState(false),[attempt,setAttempt]=useState(0);
 const retryKey=workspaceSyncKey(accountId,installationId,'owner-publication');
 const [status,setStatus]=useState<WorkspaceSyncStatus>({phase:'waiting',message:'Ready'}),[summary,setSummary]=useState('');
 const stopRef=useRef<(()=>void)|null>(null),running=useRef<Promise<unknown>|null>(null);
 useEffect(()=>{if(!active)return;let mounted=true;const session=new AbortController(),unregister=registerSessionAbortController(session);
  const stop=startWorkspaceSyncScheduler({storage:localStorage,key:retryKey,cycle:async signal=>{
   const task=runOwnerProposalCycle(db,accountId,signal);running.current=task;
   try{const r=await task;if(mounted&&!signal.aborted)setSummary(`${r.applied} applied, ${r.blocked} blocked, ${r.duplicates} previously applied, ${r.uploaded} journals uploaded.`);}
   finally{if(running.current===task)running.current=null;}
   return 'complete';
  },report:s=>{if(mounted)setStatus(s);}});
  stopRef.current=stop;session.signal.addEventListener('abort',stop,{once:true});
  return()=>{mounted=false;session.abort();unregister();stop();if(stopRef.current===stop)stopRef.current=null;};
 },[active,accountId,attempt,retryKey]);
 async function leave(){setStopping(true);stopRef.current?.();try{await running.current;}catch{/* existing durable state remains */}finally{setActive(false);setStopping(false);}}
 if(!managedProposalSyncEnabled(accountId))return <>{children}</>;
 if(!active)return <><section className="px-4 py-2 text-xs"><button type="button" className="underline" onClick={()=>{if(window.confirm('Staging only. Finish current edits, close every other school editing tab, and use only this registered Owner writer. The portal will be paused while staff changes are processed.')){setSummary('');setActive(true);}}}>Start automatic staff journal processing</button></section>{children}</>;
 return <main className="mx-auto max-w-xl space-y-4 p-6" aria-busy={stopping}><h1 className="text-xl font-semibold">Staff synchronization — maintenance mode</h1><p>Editing is paused in this tab. Keep other editing tabs closed. The registered Owner writer processes queued staff changes while this screen is open and visible.</p><p role="status">{status.phase}: {status.message}</p><p>{summary}</p><p>Blocked proposals are retained. Publication does not mean a staff device has refreshed.</p>{status.phase==='blocked'&&<button type="button" disabled={stopping} className="border rounded p-2" onClick={()=>{try{resetWorkspaceSyncRetry(localStorage,retryKey);setAttempt(n=>n+1);}catch{setStatus({phase:'blocked',message:'Cannot reset retry state; queued work retained.'});}}}>Retry processing</button>}<button type="button" disabled={stopping} className="border rounded p-2" onClick={()=>void leave()}>{stopping?'Stopping safely…':'Stop and return to school portal'}</button></main>;
}
