import type { EffectiveAccessResponse } from './types';
import { normalizeAccessResponse } from '../commercial/normalizeAccess';
import { apiClient } from '../api/apiClient';
async function request(path:string,method:'GET'|'POST'='GET'):Promise<EffectiveAccessResponse> {
  return normalizeAccessResponse(await apiClient<Parameters<typeof normalizeAccessResponse>[0]>(path,{method}));
}
export const fetchCurrentAccess=()=>request('/entitlements/current');
/** Rebuild is a privileged write and must be server-guarded. Do not call automatically. */
export const rebuildCurrentAccess=()=>request('/entitlements/rebuild','POST');
