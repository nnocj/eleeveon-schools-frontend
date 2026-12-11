import {apiClient} from '../api/apiClient';
import {readVerifiedBrowserLicense} from '../independent/browserLicense';
import {saveVerifiedOfflineGrant,forgetOfflineGrant} from './offlineGrantStore';
import {trustedOfflineGrantKeys} from './trustedOfflineGrantKeys';
import {verifyOfflineGrant} from './verifyOfflineGrant';
import {getSessionGeneration,isSessionGenerationCurrent,registerSessionAbortController} from './sessionGeneration';
import type {VerifiedIndependentIdentity} from './independentVerifiedIdentity';

/** Reissue only after live authorization. Network outages preserve the signed local grant. */
export async function revalidateIndependentIdentity(identity:VerifiedIndependentIdentity):Promise<'verified'|'offline'|'revoked'|'signin-required'> {
  if(typeof navigator!=='undefined' && !navigator.onLine)return 'offline';
  const generation=getSessionGeneration();
  const current=()=>isSessionGenerationCurrent(generation);
  if(!current())return 'signin-required';
  const license=await readVerifiedBrowserLicense();
  if(!license || !current() || license.claims.accountId!==identity.accountId)return 'signin-required';
  const binding={userId:identity.userId,accountId:identity.accountId,licenseId:String(license.claims.licenseId),installationId:license.record.installationId};
  const payload={membershipId:identity.membership.id,licenseId:binding.licenseId,installationId:binding.installationId};
  const controller=new AbortController();
  const unregister=registerSessionAbortController(controller);
  try {
    const response=await apiClient<{grant:string;keyId:string}>('/auth/offline-grant',{method:'POST',body:payload,signal:controller.signal});
    if(!current())return 'signin-required';
    const keys=await trustedOfflineGrantKeys();
    if(!response?.grant||!keys[response.keyId])throw new Error('Unexpected signing key');
    const verified=await verifyOfflineGrant(response.grant,binding,keys);
    if(!current())return 'signin-required';
    const role=identity.membership.role==='super_admin'?'owner':identity.membership.role;
    if(verified.edition!==identity.edition||verified.membershipId!==identity.membership.id||verified.role!==role||verified.schoolId!==(identity.membership.schoolId||null)||verified.branchId!==(identity.membership.branchId||null)||verified.teacherId!==(identity.membership.teacherId||null)){
      await forgetOfflineGrant(binding);return 'revoked';
    }
    await saveVerifiedOfflineGrant(response.grant,binding,keys,generation);
    return current()?'verified':'signin-required';
  }catch(err){
    if(!current())return 'signin-required';
    const status=(err as {status?:number}).status;
    if(status===403||status===401){await forgetOfflineGrant(binding);return status===403?'revoked':'signin-required';}
    return 'offline';
  }finally{unregister();}
}
