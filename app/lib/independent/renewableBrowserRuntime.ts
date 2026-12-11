/** Browser adapter for the dedicated Owner pilot. No ordinary portal grants. */
import {createRenewableRuntime,type RenewableIdentity,type RenewableRuntime,type RenewableRuntimeStatus} from './renewableRuntime';
import {browserInstallationId} from './browserLicense';
import {commercialBrowserVersion,type OfflineLicenseEnvelope} from './offlineLicense';
import {apiRequest} from '../platformApi';
import {getSessionGeneration,isSessionGenerationCurrent,registerSessionAbortController,subscribeToSessionGeneration} from '../auth/sessionGeneration';
export function browserRenewableRuntime(identity:Omit<RenewableIdentity,'installationId'>){
 const generation=getSessionGeneration(),installationId=browserInstallationId();
 const kid=process.env.NEXT_PUBLIC_ELEEVEON_CERT_KID||'',pem=(process.env.NEXT_PUBLIC_ELEEVEON_CERT_PUBLIC_KEY_PEM||'').replace(/\\n/g,'\n');
 if(!kid||!pem.includes('BEGIN PUBLIC KEY'))throw Error('Pinned certificate issuer unavailable');
 if(!navigator.locks)throw Error('Browser coordination unavailable');
 const current=()=>isSessionGenerationCurrent(generation)&&browserInstallationId()===installationId;
 async function request(kind:'activate'|'renew',signal:AbortSignal){const ctrl=new AbortController();const cancel=()=>ctrl.abort();if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});const timer=setTimeout(cancel,50000);try{await apiRequest('/licenses/renewable-checkout/lifecycle/reconcile',{method:'POST',body:'{}',signal:ctrl.signal,cache:'no-store'});if(!current()||ctrl.signal.aborted)throw Error('Session changed');return await apiRequest<OfflineLicenseEnvelope>(`/licenses/${encodeURIComponent(identity.licenseId)}/${kind==='activate'?'renewable-activate':'renewable-certificate'}`,{method:'POST',body:JSON.stringify({installationId}),signal:ctrl.signal,cache:'no-store'});}catch(e){if(ctrl.signal.aborted&&!signal.aborted)throw Object.assign(Error('Renewable request timed out'),{status:408});throw e;}finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}}
 const runtime=createRenewableRuntime({identity:{...identity,installationId},publicKeys:{[kid]:pem},...commercialBrowserVersion(),storage:localStorage,lock:async (key,fn)=>await navigator.locks.request(key,{mode:'exclusive'},fn),now:()=>Math.floor(Date.now()/1000),online:()=>navigator.onLine,current,request});
 return {runtime,current};
}
/** Check even while offline, so expiry is reflected. Network renewal is foreground
 * only; no background worker, payment or school data mutation. */
export function startRenewableBrowserScheduler(runtime:RenewableRuntime,current:()=>boolean,report:(status:RenewableRuntimeStatus|null)=>void){
 const ctrl=new AbortController();const unregister=registerSessionAbortController(ctrl);let timer:ReturnType<typeof setTimeout>|undefined,running=false;
 const stop=()=>{ctrl.abort();if(timer!==undefined)clearTimeout(timer);window.removeEventListener('online',wake);window.removeEventListener('offline',wake);document.removeEventListener('visibilitychange',wake);unsubscribe();unregister();};
 const unsubscribe=subscribeToSessionGeneration(()=>{stop();report(null);});
 async function tick(){if(ctrl.signal.aborted||running)return;if(!current()){stop();report(null);return;}if(timer!==undefined)clearTimeout(timer);running=true;
  try{const s=document.visibilityState==='visible'?await runtime.cycle(ctrl.signal):await runtime.inspect();if(!ctrl.signal.aborted&&current())report(s);}
  catch{if(!ctrl.signal.aborted&&current())report(null);}
  finally{running=false;if(!ctrl.signal.aborted&&current())timer=setTimeout(()=>void tick(),15_000);}
 }
 const wake=()=>void tick();window.addEventListener('online',wake);window.addEventListener('offline',wake);document.addEventListener('visibilitychange',wake);void tick();return stop;
}
