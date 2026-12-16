import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from "./sessionGeneration";
import { readSharedAccessToken, writeSharedAccessToken, sameBrowserSession } from "./sharedAccessToken";
import { browserSessionUrl } from "./browserSessionEndpoint";

const pending = new Map<string, Promise<string | null>>();
function temporaryFailure(message: string, status = 503) { return Object.assign(new Error(message), { status, isNetworkError: true }); }

/** Single-flight renewal; transient failures never become a definitive 401. */
export function renewAccessToken(apiBaseUrl: string, rejectedToken?: string | null): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!navigator.onLine) return Promise.reject(temporaryFailure("Network offline; session renewal postponed."));
  const generation = getSessionGeneration();
  if (!isSessionGenerationCurrent(generation)) return Promise.resolve(null);
  const endpoint = browserSessionUrl("/auth/refresh", apiBaseUrl);
  const key = JSON.stringify([generation, endpoint]);
  const previous = readSharedAccessToken();
  // A different tab may already have renewed this generation. A new login increments generation.
  if (rejectedToken !== undefined && previous && previous !== rejectedToken) return Promise.resolve(sameBrowserSession(previous, rejectedToken) ? previous : null);
  const existing = pending.get(key);
  if (existing) return existing;
  const controller = new AbortController();
  const unregister = registerSessionAbortController(controller);
  const promise = (async () => {
    let response: Response;
    try { response = await fetch(endpoint, { method: "POST", signal: controller.signal, credentials: "include", cache: "no-store", headers: { Accept: "application/json" } }); }
    catch { if (!isSessionGenerationCurrent(generation)) return null; throw temporaryFailure("Network unavailable; session renewal postponed."); }
    if (!isSessionGenerationCurrent(generation)) return null;
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw temporaryFailure("Authentication service temporarily unavailable.", response.status);
    const payload = await response.json().catch(() => null) as { accessToken?: string; token?: string } | null;
    const token = payload?.accessToken || payload?.token;
    if (!token || typeof token !== "string") throw temporaryFailure("Authentication service returned an invalid response.");
    if (!isSessionGenerationCurrent(generation)) return null;
    const current = readSharedAccessToken();
    if (current !== previous) return sameBrowserSession(current, token) ? current : null;
    if (previous && !sameBrowserSession(previous, token)) return null;
    writeSharedAccessToken(token);
    return token;
  })().finally(() => { unregister(); if (pending.get(key) === promise) pending.delete(key); });
  pending.set(key, promise);
  return promise;
}
