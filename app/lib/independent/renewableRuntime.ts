/** F8.2C3B: separate renewable lease vault. A lease is NOT a signed membership
 * grant, and this module must not authorize the ordinary school portal. */
import {verifyRenewableActivation} from './renewableActivation';
import {renewableLeaseState,verifyRenewalResponse,sameRenewableFeatureRights,type RenewableLeaseState} from './renewableLeaseLifecycle';
import {verifyOfflineLicense,type OfflineLicenseEnvelope,type OfflineLicenseClaims,type IndependentEdition} from './offlineLicense';
import {initialRetryState,nextBackupRetry,type RetryState} from './automaticBackupRetry';
export type RenewableIdentity={accountId:string;installationId:string;licenseId:string;subscriptionId:string;edition:IndependentEdition};
export type RenewableRuntimeStatus={state:RenewableLeaseState|'not-installed'|'review-required';expiresAt:number|null;paidThrough:number|null;retry:RetryState};
type RecordV1={v:1;envelope:OfflineLicenseEnvelope;observed:number;retry:RetryState;review:boolean};
type Options={identity:RenewableIdentity;publicKeys:Record<string,string>;appVersion:string;appMajorVersion:number;storage:Pick<Storage,'getItem'|'setItem'>;lock:<T>(key:string,fn:()=>Promise<T>)=>Promise<T>;now:()=>number;online:()=>boolean;current:()=>boolean;request:(kind:'activate'|'renew',signal:AbortSignal)=>Promise<OfflineLicenseEnvelope>};
const validId=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=128&&/^[a-zA-Z0-9_-]+$/.test(v);
export function renewableVaultKey(i:RenewableIdentity){if(![i.accountId,i.installationId,i.licenseId,i.subscriptionId].every(validId)||!['independent_essentials','independent_multi_device'].includes(i.edition))throw Error('Invalid renewable identity');return 'eleeveon-renewable-lease-v1:'+JSON.stringify([i.accountId,i.installationId,i.licenseId,i.subscriptionId,i.edition]);}
const empty=():RenewableRuntimeStatus=>({state:'not-installed',expiresAt:null,paidThrough:null,retry:initialRetryState()});
function parse(raw:string):RecordV1{
 if(raw.length>65536)throw Error('Renewable lease record too large');
 const r=JSON.parse(raw) as RecordV1;
 if(!r||r.v!==1||!r.envelope||typeof r.envelope.payload!=='string'||typeof r.envelope.signature!=='string'||typeof r.envelope.kid!=='string'||!Number.isSafeInteger(r.observed)||r.observed<0||typeof r.review!=='boolean'||!r.retry||!Number.isSafeInteger(r.retry.failures)||r.retry.failures<0||r.retry.failures>6||!Number.isSafeInteger(r.retry.nextAt)||r.retry.nextAt<0||typeof r.retry.blocked!=='boolean')throw Error('Invalid renewable lease record');return r;
}
export function createRenewableRuntime(o:Options){
 const key=renewableVaultKey(o.identity),common={publicKeys:o.publicKeys,appVersion:o.appVersion,appMajorVersion:o.appMajorVersion};
 const ensure=(signal?:AbortSignal)=>{if(!o.current()||signal?.aborted)throw Error('Renewable session changed');};
 const read=()=>{const raw=o.storage.getItem(key);return raw===null?null:parse(raw);};
 const write=(r:RecordV1,signal?:AbortSignal)=>{ensure(signal);o.storage.setItem(key,JSON.stringify(r));};
 // Verify even expired envelopes at their signed issue time to establish historical
 // identity only. Current access status is always evaluated separately, never at that historical time.
 async function historical(r:RecordV1){const hint=JSON.parse(r.envelope.payload)?.issuedAt;if(!Number.isSafeInteger(hint)||hint<0)throw Error('Invalid issue time');const c=await verifyOfflineLicense({...common,envelope:r.envelope,expectedAccountId:o.identity.accountId,expectedInstallationId:o.identity.installationId,expectedEdition:o.identity.edition,nowSeconds:hint,allowRenewableSubscription:true});if(c.acquisition!=='independent_subscription'||c.licenseId!==o.identity.licenseId||c.subscriptionId!==o.identity.subscriptionId)throw Error('Stored renewable identity mismatch');return c;}
 function status(r:RecordV1,c:OfflineLicenseClaims,now:number):RenewableRuntimeStatus{const state=renewableLeaseState(c,now,r.observed);return {state:r.review?'review-required':state,expiresAt:c.expiresAt,paidThrough:c.paidThrough!,retry:{...r.retry}};}
 async function inspect(signal?:AbortSignal){ensure(signal);const r=read();if(!r)return empty();const c=await historical(r);ensure(signal);const now=o.now(),s=status(r,c,now);if(s.state!=='clock-review'&&now>r.observed)write({...r,observed:now},signal);return s;}
 function locked<T>(f:()=>Promise<T>){return o.lock(key,async()=>{ensure();return f();});}
 return {key,inspect:()=>locked(()=>inspect()),
  activate:(signal:AbortSignal)=>locked(async()=>{ensure(signal);if(read())return inspect(signal);if(!o.online())return empty();const envelope=await o.request('activate',signal);ensure(signal);const now=o.now();const {claims}=await verifyRenewableActivation({...common,...o.identity,envelope,nowSeconds:now});ensure(signal);const r:RecordV1={v:1,envelope,observed:now,retry:initialRetryState(),review:false};write(r,signal);return status(r,claims,now);}),
  cycle:(signal:AbortSignal,force=false)=>locked(async()=>{ensure(signal);const r=read();if(!r)return empty();const c=await historical(r);ensure(signal);const now=o.now();const s=status(r,c,now);if(s.state==='clock-review'||s.state==='review-required')return s;
   if(now>r.observed){r.observed=now;write(r,signal);}
   if(!o.online()||r.retry.blocked||r.retry.nextAt>now*1000||(!force&&s.state==='valid'))return s;
   let networkPhase=true;
   try{const envelope=await o.request('renew',signal);networkPhase=false;ensure(signal);const received=o.now();const next=await verifyRenewalResponse({...common,envelope,previous:c,nowSeconds:received,lastObservedSeconds:r.observed});ensure(signal);
    if((next.expiresAt!) < (c.expiresAt!)||next.issuedAt===c.issuedAt&&next.expiresAt!==c.expiresAt||next.versionPolicy?.minimumAppVersion!==c.versionPolicy?.minimumAppVersion||next.versionPolicy?.maximumAppVersion!==c.versionPolicy?.maximumAppVersion||!sameRenewableFeatureRights(c,next))throw Error('Renewable rights changed; review required');
    const replacement:RecordV1={v:1,envelope,observed:received,retry:{...initialRetryState(),nextAt:Math.min(received+900,next.expiresAt!)*1000},review:false};write(replacement,signal);return status(replacement,next,received);
   }catch(error){ensure(signal);if(!o.online())return status(r,c,o.now());const e=error as {status?:number};const transient=networkPhase&&error instanceof TypeError?{isNetworkError:true}:error;const retry=nextBackupRetry(r.retry,transient,o.now()*1000);const review=retry.blocked&&retry.failures===r.retry.failures; // hard failure, not exhaustion
    const updated={...r,observed:Math.max(r.observed,o.now()),retry,review:r.review||review||e?.status===401||e?.status===403};write(updated,signal);return status(updated,c,o.now());}
  }),
  // Explicit online review. Preserve the historical signed envelope and rollback
  // checkpoint until a new paid-period proof is independently verified.
  reconcilePurchasedRights:(signal:AbortSignal)=>locked(async()=>{ensure(signal);const r=read();if(!r||!o.online())throw Error('Online paid-period review required');const previous=await historical(r);const now=o.now();if(now<r.observed||now<previous.paidThrough!)throw Error('Prior paid period must have ended');const envelope=await o.request('renew',signal);ensure(signal);const received=o.now();const next=await verifyRenewalResponse({...common,envelope,previous,nowSeconds:received,lastObservedSeconds:r.observed,allowPurchasedCapacityChange:true});ensure(signal);const replacement:RecordV1={v:1,envelope,observed:received,retry:initialRetryState(),review:false};write(replacement,signal);return status(replacement,next,received);}),
  resetRetry:()=>locked(async()=>{const r=read();if(!r)return empty();await historical(r);ensure();if(r.review)throw Error('Renewable authorization requires review');write({...r,retry:initialRetryState()});return inspect();})};
}
export type RenewableRuntime=ReturnType<typeof createRenewableRuntime>;
