/** Cloud work is event driven. Timer settings are accepted for older callers
 * but never schedule a poll. A reconnect is a single scoped catch-up. */
import { getAccountId, isOnline } from "./syncConfig";
import { getSessionGeneration, isSessionGenerationCurrent } from "../auth/sessionGeneration";
import { hasRealtimePush, subscribeToRealtimeStatus } from "../realtime/realtimeClient";
import { runSync, type RunSyncOptions, type SyncTrigger } from "./runSync";
import { watchPendingWrites } from "./pendingWake";
import { isIndependentPwaRoute, IS_INDEPENDENT_RUNTIME } from "../independent/runtimeMode";

export type AutoSyncOptions = RunSyncOptions & {
  intervalMs?: number;
  syncOnOnline?: boolean;
  syncOnFocus?: boolean;
  syncOnVisibility?: boolean;
  syncImmediately?: boolean;
  minimumTriggerGapMs?: number;
};

export function startAutoSync(intervalOrOptions: number | AutoSyncOptions = {}, legacyOptions?: RunSyncOptions) {
  if (typeof window === "undefined" || IS_INDEPENDENT_RUNTIME || isIndependentPwaRoute()) return () => {};
  const options: AutoSyncOptions = typeof intervalOrOptions === "number" ? { ...legacyOptions } : intervalOrOptions;
  const generation = getSessionGeneration();
  const accountId = getAccountId();
  if (!accountId) return () => {};
  let stopped = false;
  let connected = hasRealtimePush(accountId);
  let missed = false;
  let offline = !isOnline();
  const current = () => !stopped && getAccountId() === accountId && isSessionGenerationCurrent(generation);
  function trigger(source: SyncTrigger) {
    if (!current() || !isOnline()) return;
    // The coordinator serializes work and preserves a trailing edit arriving
    // during a request. A failed save stays in Dexie for retry or reconnect.
    void runSync({ ...options, trigger: source, includePlatformCache: source !== "local-write" && options.includePlatformCache })
      .catch(error => { if (current()) console.warn("[sync] automatic work deferred", error); });
  }
  const unwatch = watchPendingWrites(accountId, current, () => trigger("local-write"));
  const stopStatus = subscribeToRealtimeStatus(status => {
    if (!current() || status.accountId !== accountId) return;
    const ready = hasRealtimePush(accountId);
    if (connected && !ready) missed = true;
    if (ready && !connected && missed && !offline) {
      missed = false;
      trigger("online");
    }
    connected = ready;
  });
  const onOffline = () => { offline = true; };
  const onOnline = () => {
    if (!offline || !isOnline()) return;
    offline = false;
    missed = false;
    trigger("online");
  };
  if (options.syncOnOnline !== false) {
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
  }
  const stop = () => {
    stopped = true;
    unwatch();
    stopStatus();
    window.removeEventListener("offline", onOffline);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("eleeveon:stop-auto-sync", stop);
  };
  window.addEventListener("eleeveon:stop-auto-sync", stop);
  if (options.syncImmediately) queueMicrotask(() => trigger("startup"));
  return stop;
}
