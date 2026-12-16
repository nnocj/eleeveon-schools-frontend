import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from "./sessionGeneration";
import { readSharedAccessToken, writeSharedAccessToken } from "./sharedAccessToken";

/**
 * Cookie-based, single-flight online renewal. The server must issue a secure,
 * HttpOnly, SameSite refresh cookie at login and implement POST /auth/refresh.
 * No refresh secret is stored in JavaScript-accessible browser storage.
 * If the server has not enabled this contract, existing 401 handling remains.
 */
const pending = new Map<string, Promise<string | null>>();

let lastRenewal: {key: string; previous: string | null; token: string} | null = null;

export function renewAccessToken(apiBaseUrl: string, rejectedToken?: string | null): Promise<string | null> {
  if (typeof window === "undefined" || !navigator.onLine) return Promise.resolve(null);
  const generation = getSessionGeneration();
  if (!isSessionGenerationCurrent(generation)) return Promise.resolve(null);
  const endpoint = apiBaseUrl.replace(/\/$/, "") + "/auth/refresh";
  const key = JSON.stringify([generation, endpoint]);
  const previous = readSharedAccessToken();
  if (rejectedToken !== undefined && previous !== rejectedToken) {
    // Only replay with a token actually renewed by this coordinator, not a
    // token introduced by a different login or workspace transition.
    return Promise.resolve(lastRenewal?.key === key && lastRenewal.previous === rejectedToken && lastRenewal.token === previous ? previous : null);
  }
  const existing = pending.get(key);
  if (existing) return existing;
  const controller = new AbortController();
  const unregister = registerSessionAbortController(controller);
  const promise = (async () => {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return null;
      const payload = await response.json() as { accessToken?: string; token?: string };
      const token = payload.accessToken || payload.token;
      if (!token || typeof token !== "string") return null;
      if (!isSessionGenerationCurrent(generation) || readSharedAccessToken() !== previous) return null;
      writeSharedAccessToken(token);
      lastRenewal = { key, previous, token };
      return token;
    } catch {
      // A network outage is not proof that a session was revoked.
      return null;
    }
  })().finally(() => { unregister(); if (pending.get(key) === promise) pending.delete(key); });
  pending.set(key, promise);
  return promise;
}
