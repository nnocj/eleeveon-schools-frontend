import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from "./sessionGeneration";
import { writeSharedAccessToken } from "./sharedAccessToken";

/**
 * Cookie-based, single-flight online renewal. The server must issue a secure,
 * HttpOnly, SameSite refresh cookie at login and implement POST /auth/refresh.
 * No refresh secret is stored in JavaScript-accessible browser storage.
 * If the server has not enabled this contract, existing 401 handling remains.
 */
let pending: { generation: number; promise: Promise<string | null> } | null = null;

export function renewAccessToken(apiBaseUrl: string): Promise<string | null> {
  if (typeof window === "undefined" || !navigator.onLine) return Promise.resolve(null);
  const generation = getSessionGeneration();
  if (!isSessionGenerationCurrent(generation)) return Promise.resolve(null);
  if (pending?.generation === generation) return pending.promise;
  const controller = new AbortController();
  const unregister = registerSessionAbortController(controller);
  const timeout = setTimeout(() => controller.abort(), 15_000);
  const promise = (async () => {
    try {
      const response = await fetch(`${apiBaseUrl.replace(/\/$/, "")}/auth/refresh`, {
        method: "POST",
        signal: controller.signal,
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return null;
      const payload = await response.json() as { accessToken?: string; token?: string };
      const token = payload.accessToken || payload.token;
      if (!token || typeof token !== "string") return null;
      if (!isSessionGenerationCurrent(generation)) return null;
      writeSharedAccessToken(token);
      return token;
    } catch {
      // A network outage is not proof that a session was revoked.
      return null;
    }
  })().finally(() => { clearTimeout(timeout); unregister(); if (pending?.promise === promise) pending = null; });
  pending = { generation, promise };
  return promise;
}
