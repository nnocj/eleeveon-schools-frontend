import type { EffectiveAccessResponse } from './types';
import { normalizeAccessResponse } from '../commercial/normalizeAccess';
import { apiClient } from '../api/apiClient';
async function request(path:string,method:'GET'|'POST'='GET'):Promise<EffectiveAccessResponse> {
  return normalizeAccessResponse(await apiClient<Parameters<typeof normalizeAccessResponse>[0]>(path,{method}));
}
export async function fetchCurrentAccess(): Promise<EffectiveAccessResponse> {
  // An offline owner can open the portal without a failed HTTP request.
  // Let the existing callers handle unavailable live data and scoped caches.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Connect to check your current plan.');
  }
  return request('/entitlements/current');
}
/** Rebuild is a privileged write and must be server-guarded. Do not call automatically. */
export const rebuildCurrentAccess=()=>request('/entitlements/rebuild','POST');
