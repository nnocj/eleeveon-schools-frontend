import {initialRetryState,nextBackupRetry,readBackupRetry,saveBackupRetry,safeSyncFailure} from './automaticBackupRetry';
export type WorkspaceCycleResult='complete'|'wait'|'stop';
export type WorkspaceSyncStatus={phase:'waiting'|'running'|'offline'|'retry'|'blocked';message:string};
export const workspaceSyncKey=(scope:string,installation:string,kind:'recovery'|'staff-upload'|'owner-publication')=>'eleeveon-workspace-sync-v1:'+JSON.stringify([scope,installation,kind]);
/** Foreground scheduling only. Persist cooldown per verified installation and operation.
 * Offline recovery may inspect local state, but must not perform network work. */
export function startWorkspaceSyncScheduler(options:{cycle:(signal:AbortSignal)=>Promise<WorkspaceCycleResult>;report:(status:WorkspaceSyncStatus)=>void;storage:Storage;key:string;interval?:number;inspectOffline?:boolean}){
 const {cycle,report,storage,key,inspectOffline=false,interval=60_000}=options;
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,running=false,finished=false,nextCycleAt=0;
 const clear=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;};
 const schedule=(ms:number)=>{clear();if(!controller.signal.aborted&&!finished)timer=setTimeout(()=>void tick(),Math.max(0,Math.min(ms,300_000)));};
 const emit=(phase:WorkspaceSyncStatus['phase'],message:string)=>{if(!controller.signal.aborted)report({phase,message});};
 async function tick(){
  if(controller.signal.aborted||running||finished)return;clear();
  let retry;try{retry=readBackupRetry(storage,key);}catch{emit('blocked','Synchronization retry state unavailable. Review before retrying.');return;}
  if(retry.blocked){emit('blocked','Synchronization paused. Review the issue before retrying.');return;}
  if(document.visibilityState!=='visible'){schedule(interval);return;}
  const online=navigator.onLine;
  if(!online&&!inspectOffline){emit('offline','Waiting for connection; local work is retained.');schedule(interval);return;}
  if(online&&retry.nextAt>Date.now()){emit('retry','Retry scheduled for '+new Date(retry.nextAt).toLocaleTimeString());schedule(retry.nextAt-Date.now());return;}
  if(online&&nextCycleAt>Date.now()){schedule(nextCycleAt-Date.now());return;}
  running=true;emit('running','Checking authorized school data…');
  try{
   const result=await cycle(controller.signal);if(controller.signal.aborted)return;
   if(result==='stop'){finished=true;return;}
   if(online&&navigator.onLine)saveBackupRetry(storage,key,initialRetryState());
   nextCycleAt=Date.now()+interval;emit(navigator.onLine?'waiting':'offline',navigator.onLine?'Check completed; waiting for next cycle.':'Waiting for connection; local work is retained.');schedule(interval);
  }catch(error){
   if(controller.signal.aborted)return;
   if(!navigator.onLine){emit('offline','Connection interrupted; local work is retained.');schedule(interval);return;}
   const next=nextBackupRetry(retry,error,Date.now());try{saveBackupRetry(storage,key,next);}catch{emit('blocked','Cannot persist retry state; synchronization paused.');return;}
   const message=safeSyncFailure(error);emit(next.blocked?'blocked':'retry',next.blocked?message:message+' — retry at '+new Date(next.nextAt).toLocaleTimeString());if(!next.blocked)schedule(next.nextAt-Date.now());
  }finally{running=false;}
 }
 const wake=()=>void tick();const reconnect=()=>{nextCycleAt=0;void tick();};window.addEventListener('online',reconnect);window.addEventListener('offline',wake);document.addEventListener('visibilitychange',wake);void tick();
 return ()=>{controller.abort();finished=true;clear();window.removeEventListener('online',reconnect);window.removeEventListener('offline',wake);document.removeEventListener('visibilitychange',wake);};
}
export function resetWorkspaceSyncRetry(storage:Storage,key:string){saveBackupRetry(storage,key,initialRetryState());}
