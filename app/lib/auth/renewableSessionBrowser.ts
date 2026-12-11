import {apiClient} from '../api/apiClient';
import {browserInstallationId} from '../independent/browserLicense';
import {commercialBrowserVersion} from '../independent/offlineLicense';
import {trustedOfflineGrantKeys} from './trustedOfflineGrantKeys';
import {getSessionGeneration,isSessionGenerationCurrent} from './sessionGeneration';
import {createRenewableSession,RENEWABLE_SESSION_KEY,type RenewableScope,type RenewableDiscovery,type RenewablePair} from './renewableSession';
export async function browserRenewableSession(){
 const generation=getSessionGeneration(),installationId=browserInstallationId();
 const kid=process.env.NEXT_PUBLIC_ELEEVEON_CERT_KID||'',pem=(process.env.NEXT_PUBLIC_ELEEVEON_CERT_PUBLIC_KEY_PEM||'').replace(/\\n/g,'\n');
 const grantKeys=await trustedOfflineGrantKeys();
 if(!kid||!pem.includes('BEGIN PUBLIC KEY')||!Object.keys(grantKeys).length||!navigator.locks)throw Error('Renewable session prerequisites unavailable');
 const current=()=>isSessionGenerationCurrent(generation)&&browserInstallationId()===installationId;
 async function request<T>(path:string,signal:AbortSignal,body?:unknown):Promise<T>{const ctrl=new AbortController();const cancel=()=>ctrl.abort();if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});const timer=setTimeout(cancel,path.includes('/lifecycle/reconcile')?35000:15000);try{return await apiClient<T>(path,{method:body?'POST':'GET',...(body?{body}:{}),signal:ctrl.signal,headers:{'Cache-Control':'no-store'}});}catch(e){if(ctrl.signal.aborted&&!signal.aborted)throw Object.assign(Error('Renewable request timed out'),{status:408});throw e;}finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}}
 const reconcile=async(scope:RenewableScope,signal:AbortSignal)=>{if(scope.role==='owner'){await request('/licenses/renewable-checkout/lifecycle/reconcile',signal,{});if(!current()||signal.aborted)throw Error('Session changed');}};
 const runtime=createRenewableSession({generation,installationId,storage:localStorage,lock:async fn=>await navigator.locks.request(RENEWABLE_SESSION_KEY,{mode:'exclusive'},fn),current,online:()=>navigator.onLine,certificateKeys:{[kid]:pem},grantKeys,...commercialBrowserVersion(),discover:async(scope,signal)=>{await reconcile(scope,signal);return request<RenewableDiscovery>('/auth/renewable-workspace',signal,{membershipId:scope.membershipId,installationId});},refresh:async(binding,membershipId,signal,scope)=>{await reconcile(scope,signal);return request<RenewablePair>('/auth/renewable-offline-grant',signal,{membershipId,licenseId:binding.licenseId,installationId});}});
 async function memberships(signal:AbortSignal):Promise<RenewableScope[]>{
  const me=await request<{user:{id:string;accountId:string};memberships:Array<{id:string;accountId:string;role:string;active:boolean;status:string|null;schoolId:string|null;branchId:string|null;teacherId:string|null}>}>('/auth/me',signal);
  if(!current()||signal.aborted||!me.user?.id||!me.user.accountId||!Array.isArray(me.memberships))throw Error('Authenticated membership unavailable');
  return me.memberships.filter(m=>m.active&&m.status==='active'&&m.accountId===me.user.accountId&&['owner','super_admin','branch_admin','teacher'].includes(m.role)).map(m=>({accountId:me.user.accountId,userId:me.user.id,membershipId:m.id,role:m.role==='super_admin'?'owner':m.role as RenewableScope['role'],schoolId:m.schoolId??null,branchId:m.branchId??null,teacherId:m.role==='teacher'?m.teacherId??null:null}));
 }
 return {runtime,current,memberships};
}
