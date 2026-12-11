export type RetryState={failures:number;nextAt:number;blocked:boolean};
export const initialRetryState=():RetryState=>({failures:0,nextAt:0,blocked:false});
export const MAX_BACKUP_RETRIES=6;
export function retryableBackupError(error:unknown){
 const e=error as {status?:number;isNetworkError?:boolean;message?:string}|null;
 const status=e?.status;
 return e?.isNetworkError===true||status===408||status===425||status===429||(typeof status==='number'&&status>=500&&status<=599)||
  (status===409&&/Automatic backup coordination busy|Transfer busy|Another automatic backup is uploading/.test(e?.message??''))||e?.message==='Online verification temporarily unavailable';
}
export function safeSyncFailure(error:unknown):string {
 const e=error as {status?:number;message?:string}|null;
 const message=e?.message??'';
 if(e?.status===401||e?.status===403||/authorization|verified .*installation required|consent|session changed|scope changed/i.test(message))return 'Authorization or session needs review. Sign in again if required.';
 if(/checksum|integrity|verification failed|digest|corrupt/i.test(message))return 'Backup or data verification failed. Preserve local records and review recovery history.';
 if(/drive disconnected|connect the school google drive/i.test(message))return 'School Google Drive is disconnected. Ask the Owner to reconnect it.';
 if(retryableBackupError(error))return 'Temporary connection or service problem.';
 if(e?.status===409||/writer|journal|history|conflict|checkpoint/i.test(message))return 'Writer, journal or recovery history needs review. Local work is retained.';
 return 'Synchronization could not complete. Review the connection and recovery settings; local work is retained.';
}
export function nextBackupRetry(state:RetryState,error:unknown,now:number):RetryState{
 if(!retryableBackupError(error))return {...state,nextAt:0,blocked:true};
 const failures=state.failures+1;
 return {failures,nextAt:failures>=MAX_BACKUP_RETRIES?0:now+Math.min(300_000,15_000*2**(failures-1)),blocked:failures>=MAX_BACKUP_RETRIES};
}
export function readBackupRetry(storage:Pick<Storage,'getItem'>,key:string):RetryState{
 const raw=storage.getItem(key);if(!raw)return initialRetryState();
 const p=JSON.parse(raw) as RetryState;
 if(!p||!Number.isSafeInteger(p.failures)||p.failures<0||p.failures>MAX_BACKUP_RETRIES||!Number.isSafeInteger(p.nextAt)||p.nextAt<0||typeof p.blocked!=='boolean')throw Error('Automatic backup retry settings invalid; review before continuing');
 return p;
}
export function saveBackupRetry(storage:Pick<Storage,'setItem'>,key:string,p:RetryState){storage.setItem(key,JSON.stringify(p));}
export type BackupScheduleState={phase:'waiting'|'running'|'offline'|'retry'|'blocked';message:string};
/** Foreground only. Persistent cooldown prevents reconnect storms and reload loops. */
export function startAutomaticBackupScheduler(cycle:(signal:AbortSignal)=>Promise<unknown>,report:(s:BackupScheduleState)=>void,storage:Storage,key:string,interval:number){
 const stop=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined, running=false,nextScanAt=0;
 const clear=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;};
 const schedule=(ms:number)=>{clear();if(!stop.signal.aborted)timer=setTimeout(()=>void tick(),Math.min(2_147_000_000,Math.max(0,ms)));};
 async function tick(){
  if(stop.signal.aborted||running)return;clear();
  let retry:RetryState;
  try{retry=readBackupRetry(storage,key);}catch{report({phase:'blocked',message:'Backup retry state unavailable; review before retrying.'});return;}
  if(retry.blocked){report({phase:'blocked',message:'Automatic backup paused. Review the connection and backup history, then retry.'});return;}
  if(!navigator.onLine){report({phase:'offline',message:'Waiting for connection; local records retained'});schedule(interval);return;}
  if(document.visibilityState!=='visible'){schedule(interval);return;}
  if(retry.nextAt>Date.now()){report({phase:'retry',message:'Automatic backup will retry at '+new Date(retry.nextAt).toLocaleTimeString()});schedule(retry.nextAt-Date.now());return;}
  if(nextScanAt>Date.now()){schedule(nextScanAt-Date.now());return;}
  running=true;report({phase:'running',message:'Checking automatic backup…'});
  try{await cycle(stop.signal);if(!stop.signal.aborted){saveBackupRetry(storage,key,initialRetryState());nextScanAt=Date.now()+interval;report({phase:'waiting',message:'Backup check completed'});schedule(interval);}}
  catch(error){if(!stop.signal.aborted){if(!navigator.onLine){report({phase:'offline',message:'Connection interrupted; backup will be checked again'});schedule(interval);}else{const next=nextBackupRetry(retry,error,Date.now());try{saveBackupRetry(storage,key,next);}catch{report({phase:'blocked',message:'Cannot persist retry state; backup paused'});return;}const message=safeSyncFailure(error);report({phase:next.blocked?'blocked':'retry',message:next.blocked?message:`${message} — retry at ${new Date(next.nextAt).toLocaleTimeString()}`});if(!next.blocked)schedule(next.nextAt-Date.now());}}}
  finally{running=false;}
 }
 const wake=()=>void tick();const reconnect=()=>{nextScanAt=0;void tick();};window.addEventListener('online',reconnect);window.addEventListener('offline',wake);document.addEventListener('visibilitychange',wake);void tick();
 return ()=>{stop.abort();clear();window.removeEventListener('online',reconnect);window.removeEventListener('offline',wake);document.removeEventListener('visibilitychange',wake);};
}
