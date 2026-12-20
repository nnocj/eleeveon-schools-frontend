'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import {db} from '../../lib/db';
import {getStoredActiveMembership} from '../../lib/auth/activeMembership';
import {getSessionGeneration,isSessionGenerationCurrent,registerSessionAbortController} from '../../lib/auth/sessionGeneration';
import {useIndependentPortalIdentity} from '../../lib/independent/independentPortalContext';
import {staffRecoveryEnabled,staffRecoveryScope} from '../../lib/independent/staffRecoveryScope';
import type {VerifiedIndependentIdentity} from '../../lib/auth/independentVerifiedIdentity';
import {managedRecoveryEnabled} from '../../lib/independent/managedRecovery';
import {runPortalRecoveryCycle} from '../../lib/independent/portalRecoveryCycle';
import {startWorkspaceSyncScheduler,resetWorkspaceSyncRetry,workspaceSyncKey} from '../../lib/independent/workspaceSyncScheduler';
export default function ManagedRecoveryGate({children}:{children:ReactNode}){
 const pathname=usePathname();
 const identity=useIndependentPortalIdentity()?.verified;
 const staff=identity&&staffRecoveryEnabled(identity.accountId)&&['teacher','branch_admin'].includes(identity.membership.role)&&pathname==='/independent/workspace';
 if(staff)return <Recovery key={`${identity.accountId}:${identity.membership.id}:${db.name}:${identity.grant.installationId}`} accountId={identity.accountId} scope={staffRecoveryScope(identity.membership)} installation={identity.grant.installationId??''} staffIdentity={identity}>{children}</Recovery>;
 const m=typeof window!=='undefined'?getStoredActiveMembership():null;
 const accountId=String(m?.accountId??'');
 const eligible=managedRecoveryEnabled(accountId)&&db.name.startsWith('EleeveonIndependentDB')&&['owner','super_admin'].includes(String(m?.role))&&(pathname==='/owner'||pathname==='/independent/workspace');
 if(!eligible)return <>{children}</>;
 return <Recovery key={`${accountId}:${m?.id}:${db.name}:${identity?.grant.installationId}`} accountId={accountId} scope={JSON.stringify([accountId,m?.id,db.name])} installation={identity?.grant.installationId??''}>{children}</Recovery>;
}
function Recovery({accountId,scope,installation,children,staffIdentity}:{accountId:string;scope:string;installation:string;children:ReactNode;staffIdentity?:VerifiedIndependentIdentity}){
 const [state,setState]=useState<'checking'|'ready'|'missing'|'waiting'|'error'>('checking');
 const [coverage,setCoverage]=useState('');
 const [message,setMessage]=useState('Checking school recovery and authorized updates…');const [attempt,setAttempt]=useState(0);
 const retryKey=workspaceSyncKey(scope,installation,'recovery');const ready=state==='ready';
 // The editable tree is absent during recovery. A user-requested refresh remounts it only after the verified transaction.
 useEffect(()=>{if(ready)return;const c=new AbortController(),unregister=registerSessionAbortController(c);let active=true,waitingMessage='';const generation=getSessionGeneration();
  const guard=()=>{c.signal.throwIfAborted();if(!isSessionGenerationCurrent(generation))throw Error('Recovery session changed');};
  const stop=startWorkspaceSyncScheduler({storage:localStorage,key:retryKey,inspectOffline:true,cycle:async signal=>{
   guard();const result=await runPortalRecoveryCycle(db,accountId,staffIdentity,signal,notice=>{if(active)setCoverage(notice);},attempt>0);guard();signal.throwIfAborted();
   if(result==='ready'){resetWorkspaceSyncRetry(localStorage,retryKey);if(active)setState('ready');return 'stop';}
   waitingMessage=result==='waiting-online'?'Connect to the internet to finish recovery. This screen retries automatically.':result==='drive-disconnected'?'Google Drive is not connected. The app will check again automatically.':staffIdentity?'No managed school backup was found. Ask the Owner to publish one; the app will check again automatically.':'No managed recovery backup was found. Older passphrase-protected backups require manual recovery. The app will check again automatically.';
   if(active){setState(result==='waiting-online'?'waiting':'missing');setMessage(waitingMessage);}return 'wait';
  },report:s=>{if(!active)return;if(s.phase==='running'){waitingMessage='';setState('checking');setMessage(s.message);}else if(s.phase==='blocked'){setState('error');setMessage(s.message);}else if(s.phase==='retry'){setState('waiting');setMessage(s.message);}else if(!waitingMessage){setState('waiting');setMessage(s.message);}}});
  c.signal.addEventListener('abort',stop,{once:true});return()=>{active=false;c.abort();stop();unregister();};
 // Only ready vs non-ready is a lifecycle boundary; status changes must not restart the cycle.
 },[accountId,retryKey,attempt,staffIdentity,ready]);
 function retry(){try{resetWorkspaceSyncRetry(localStorage,retryKey);setState('checking');setMessage('Checking school recovery and authorized updates…');setAttempt(n=>n+1);}catch{setState('error');setMessage('Cannot reset retry state; school records remain unchanged.');}}
 if(state==='ready')return <>{coverage&&<p role="status" className="px-4 py-2 text-xs">{coverage} Review the backup coverage with the school Owner.</p>}{staffIdentity&&process.env.NEXT_PUBLIC_ELEEVEON_STAFF_REFRESH_TEST_ACCOUNT===accountId&&<section className="px-4 py-2 text-xs"><button className="underline" type="button" onClick={()=>{if(window.confirm('Save or queue any current edits and close other school tabs before refreshing authorized records. Continue?'))retry();}}>Refresh authorized school records</button></section>}{children}</>;
 return <main className="mx-auto max-w-lg p-6 space-y-4" aria-busy={state==='checking'}><h1 className="text-xl font-semibold">School workspace recovery</h1><p role="status">{message}</p><p>Unsynchronized local work is preserved. If a refresh reports a conflict, do not clear your browser data. Connect to the internet on a newly activated device.</p>{state!=='checking'&&<><button className="rounded border px-3 py-2" onClick={retry}>Retry recovery</button>{state==='missing'&&!staffIdentity&&<button className="rounded border px-3 py-2" onClick={()=>setState('ready')}>Open workspace for setup or manual recovery</button>}<a className="block underline" href="/login">Return to sign-in</a></>}</main>;
}
