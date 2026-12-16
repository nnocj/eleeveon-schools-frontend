import { syncHttp } from './syncHttp';
import { getSessionGeneration, isSessionGenerationCurrent } from '../auth/sessionGeneration';
import { readSharedAccessToken } from '../auth/sharedAccessToken';
import { getAccountId } from './syncConfig';
import { cacheSyncPolicy, readCachedSyncPolicy, clearCachedSyncPolicy, getSyncPolicyInvalidationVersion } from './syncPolicyCache';
import { createRequestCoordinator } from '../api/requestCoordinator';
import { FALLBACK_READ_ONLY_POLICY, type EffectiveSyncPolicy } from './syncPolicy';
const POLICY_ENDPOINT='/sync/policy';
const coordinate = createRequestCoordinator<EffectiveSyncPolicy>();
/** Remote decisions are authoritative; simultaneous reads share only the same
 * session/account/token and invalidation version. No completed request is held.
 */
export async function resolveSyncPolicy(accountId:string,options?:{forceRefresh?:boolean;online?:boolean}):Promise<EffectiveSyncPolicy> {
  const generation = getSessionGeneration();
  const invalidation = getSyncPolicyInvalidationVersion();
  const current = () => isSessionGenerationCurrent(generation) && getAccountId() === accountId && getSyncPolicyInvalidationVersion() === invalidation;
  const denied = (reason:string) => FALLBACK_READ_ONLY_POLICY(accountId,reason);
  if (!current()) return denied('Session or account changed before resolving sync policy.');
  const cached = readCachedSyncPolicy(accountId);
  if (cached && !options?.forceRefresh) return cached;
  const online=options?.online ?? (typeof navigator==='undefined'?true:navigator.onLine);
  if (!online) return cached??denied('No verified sync policy while offline.');
  const key = JSON.stringify([generation, accountId, readSharedAccessToken(), invalidation]);
  return coordinate(key, async () => {
    if (!current()) return denied('Session or policy changed before synchronization.');
    try {
      const policy=await syncHttp<EffectiveSyncPolicy>(POLICY_ENDPOINT,{method:'POST',body:{accountId}});
      if(!policy || policy.accountId!==accountId || !['full','hybrid','offline','developer','read_only'].includes(policy.mode) ||
         !['allowPush','allowPull','allowLocalMutations','allowWorkspaceBootstrap','allowPlatformCache','allowDeviceRegistration'].every(k=>typeof (policy as unknown as Record<string,unknown>)[k]==='boolean')) {
        throw new Error('Invalid account-scoped sync policy received.');
      }
      if(policy.expiresAt != null && policy.expiresAt<=Date.now()) throw new Error('Received an expired sync policy.');
      if (!current()) return denied('Session or policy changed during synchronization.');
      cacheSyncPolicy(policy); return policy;
    } catch(error) {
      if (!current()) return denied('Session or policy changed during synchronization.');
      const status=Number((error as {status?:number;statusCode?:number})?.status ?? (error as {statusCode?:number})?.statusCode);
      if (status===401 || status===403) { clearCachedSyncPolicy(accountId); return denied('Server authorization denied.'); }
      return readCachedSyncPolicy(accountId)??denied(error instanceof Error?error.message:'Unable to resolve sync policy.');
    }
  });
}
