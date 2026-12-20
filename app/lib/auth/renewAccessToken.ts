import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from "./sessionGeneration";
import { browserSessionDeadline, readSharedAccessToken, writeSharedAccessToken, sameBrowserSession } from "./sharedAccessToken";
import { browserSessionUrl } from "./browserSessionEndpoint";
import type { AccountInfo, AccountUser } from "../../context/account-context";

type Profile = { user: AccountUser; account: AccountInfo };
type Renewal = { token: string; profile?: Profile } | null;
const pending = new Map<string, Promise<Renewal>>();
function temporaryFailure(message: string, status = 503) { return Object.assign(new Error(message), { status, isNetworkError: true }); }
export async function renewAccessToken(apiBaseUrl: string, rejectedToken?: string | null): Promise<string | null> {
  return (await renewBrowserSession(apiBaseUrl, rejectedToken))?.token ?? null;
}

// A refresh response already carries the same server projection as /auth/me.
// Other tabs may share the token, never an unverified cached account projection.
export function renewBrowserSession(apiBaseUrl: string, rejectedToken?: string | null): Promise<Renewal> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!navigator.onLine) return Promise.reject(temporaryFailure("Network offline; session renewal postponed."));
  const generation = getSessionGeneration();
  if (!isSessionGenerationCurrent(generation)) return Promise.resolve(null);
  const endpoint = browserSessionUrl("/auth/refresh", apiBaseUrl);
  const key = JSON.stringify([generation, endpoint]);
  const previous = readSharedAccessToken();
  const deadline = browserSessionDeadline(previous);
  if (deadline !== null && deadline <= Date.now()) return Promise.resolve(null);
  if (rejectedToken !== undefined && previous && previous !== rejectedToken)
    return Promise.resolve(sameBrowserSession(previous, rejectedToken) ? { token: previous } : null);
  const existing = pending.get(key);
  if (existing) return existing;
  const controller = new AbortController();
  const unregister = registerSessionAbortController(controller);
  const timeout = setTimeout(() => controller.abort(), 95_000);
  const request = async (): Promise<Renewal> => {
    if (!isSessionGenerationCurrent(generation)) return null;
    const latest = readSharedAccessToken();
    if (latest !== previous) return latest && sameBrowserSession(latest, previous) ? { token: latest } : null;
    let response: Response;
    try { response = await fetch(endpoint, { method: "POST", signal: controller.signal, credentials: "include", cache: "no-store", headers: { Accept: "application/json" } }); }
    catch { if (!isSessionGenerationCurrent(generation)) return null; throw temporaryFailure("Network unavailable; session renewal postponed."); }
    if (!isSessionGenerationCurrent(generation)) return null;
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw temporaryFailure("Authentication service temporarily unavailable.", response.status);
    const payload = await response.json().catch(() => null) as (Partial<Profile> & { accessToken?: string; token?: string }) | null;
    const token = payload?.accessToken || payload?.token;
    if (!token || typeof token !== "string") throw temporaryFailure("Authentication service returned an invalid response.");
    if (!isSessionGenerationCurrent(generation)) return null;
    const current = readSharedAccessToken();
    if (current !== previous) return current && sameBrowserSession(current, token) ? { token: current } : null;
    if (previous && !sameBrowserSession(previous, token)) return null;
    const nextDeadline = browserSessionDeadline(token);
    if (nextDeadline !== null && nextDeadline <= Date.now()) return null;
    if (deadline !== null && (nextDeadline === null || nextDeadline > deadline)) return null;
    writeSharedAccessToken(token);
    window.dispatchEvent(new Event("eleeveon:token-renewed"));
    const profile = payload?.user?.id && payload.account?.id && payload.user.accountId === payload.account.id &&
      Array.isArray(payload.user.memberships) && payload.user.memberships.length && payload.account.status === "active"
      ? { user: payload.user, account: payload.account } : undefined;
    return { token, profile };
  };
  // A browser without Web Locks still gets one request per tab.
  const acquire = async (): Promise<Renewal> => {
    if (!navigator.locks?.request) return request();
    return await navigator.locks.request("eleeveon-session:" + key, { signal: controller.signal }, request);
  };
  const promise = acquire().catch(error => {
    if (!isSessionGenerationCurrent(generation)) return null;
    if (controller.signal.aborted) throw temporaryFailure("Session renewal timed out.");
    throw error;
  }).finally(() => {
    clearTimeout(timeout);
    unregister();
    if (pending.get(key) === promise) pending.delete(key);
  });
  pending.set(key, promise);
  return promise;
}
