/**
 * app/lib/sync/syncHttp.ts
 * ---------------------------------------------------------
 * Small auth-aware fetch client for sync.
 */

import { getApiBaseUrl } from "./syncConfig";
import { apiClient } from "../api/apiClient";
import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from "../auth/sessionGeneration";
import { IS_INDEPENDENT_RUNTIME, isIndependentPwaRoute } from "../independent/runtimeMode";
import { getAccountId } from "./syncConfig";
import { resolveSyncPolicy } from "./resolveSyncPolicy";
import { canRetrySyncRead, retrySyncRead } from "./syncRecovery";

type SyncHttpOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: any;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

export async function syncHttp<T>(endpoint: string, options: SyncHttpOptions = {}): Promise<T> {
  if (IS_INDEPENDENT_RUNTIME || isIndependentPwaRoute()) throw new Error(`Cloud sync endpoint ${endpoint} is prohibited in Independent mode`);
  const generation = getSessionGeneration();
  const initialAccount = getAccountId();
  if (!isSessionGenerationCurrent(generation)) throw new Error("Session is changing. Sign in again.");
  // Enforce account-scoped transport permissions even if a caller bypasses runSync.
  // /sync/policy itself is exempt so that the policy resolver can fetch it.
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("Network synchronization is unavailable offline.");
  const route = endpoint.split("?")[0].replace(/\/+$/, "");
  // A workspace bootstrap contains school data. It is NEVER a platform-cache
  // request. Check the server-resolved entitlement before making the POST.
  // Do not use the permissive offline/read-only fallback for this decision.
  if (route === "/sync/workspace-bootstrap") {
    const accountId = getAccountId();
    if (!accountId) throw new Error("Workspace bootstrap blocked: no active account.");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new Error("Cloud workspace bootstrap unavailable offline. Existing local records remain unchanged.");
    }
    const policy = await resolveSyncPolicy(accountId, { online: true });
    if (!policy.allowWorkspaceBootstrap || policy.mode === "hybrid" || policy.mode === "offline") {
      throw new Error("Cloud workspace bootstrap is unavailable for this account. Independent accounts use local school records. Local records remain unchanged.");
    }
  }
  const isPush = route === "/sync/push";
  const isPull = route === "/sync/pull" || route === "/sync/changes";
  if (isPush || isPull) {
    const accountId = getAccountId();
    if (!accountId) throw new Error("Cloud sync blocked: account is not selected.");
    const policy = await resolveSyncPolicy(accountId);
    const allowed = isPush ? policy.allowPush : policy.allowPull;
    if (!allowed || policy.mode === "offline" || policy.mode === "hybrid" || policy.mode === "read_only" && isPush) {
      throw new Error(`Cloud ${route} blocked by account sync policy (${policy.mode}).`);
    }
  }
  if (!isSessionGenerationCurrent(generation) || getAccountId() !== initialAccount) {
    throw new Error("Session changed before synchronization.");
  }
  const controller = new AbortController();
  const unregister = registerSessionAbortController(controller);
  const abort = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });
  try {
    const request = () => apiClient<T>(`${getApiBaseUrl()}${endpoint}`, {
      method: options.method, body: options.body, headers: options.headers,
      signal: controller.signal, credentials: "omit",
    });
    const assertCurrent = () => {
      if (!isSessionGenerationCurrent(generation) || getAccountId() !== initialAccount || controller.signal.aborted) {
        throw new Error("Session changed during synchronization.");
      }
    };
    const data = (canRetrySyncRead(route, options.method) || route === "/sync/finance-assessment-preview/read" || route === "/sync/finance-requirements-preview/read")
      ? await retrySyncRead(request, { signal: controller.signal, assertCurrent,
          online: () => typeof navigator === "undefined" || navigator.onLine })
      : await request();
    assertCurrent();
    return data;
  } finally {
    options.signal?.removeEventListener("abort", abort);
    unregister();
  }
}
