/** Adaptive safety polling. Explicit writes, role changes and realtime invalidations
 * retain their existing scheduler/runner paths and never wait for this backoff. */
import { getAccountId, isOnline } from './syncConfig';
import { getSessionGeneration, isSessionGenerationCurrent } from '../auth/sessionGeneration';
import { getRealtimeStatusSnapshot } from '../realtime/realtimeClient';
import { runSync, isSyncRunning } from './runSync';
import type { RunSyncOptions, SyncTrigger } from './runSync';
import { automaticSyncInterval, automaticTriggerDue, failureBackoffMs } from './adaptiveSyncPolicy';

export type AutoSyncOptions = RunSyncOptions & {
  intervalMs?: number;
  syncOnOnline?: boolean;
  syncOnFocus?: boolean;
  syncOnVisibility?: boolean;
  syncImmediately?: boolean;
  minimumTriggerGapMs?: number;
};
export function startAutoSync(intervalOrOptions: number | AutoSyncOptions = 60_000, legacyOptions?: RunSyncOptions) {
  if (typeof window === 'undefined') return () => {};
  const options: AutoSyncOptions = typeof intervalOrOptions === 'number' ? {...legacyOptions, intervalMs: intervalOrOptions} : {...intervalOrOptions};
  const baseMs = Math.max(15_000, options.intervalMs ?? 60_000);
  const minimumGap = Math.max(1500, options.minimumTriggerGapMs ?? 30_000);
  const generation = getSessionGeneration();
  const accountId = getAccountId();
  let stopped = false, running = false, failures = 0, blockedUntil = 0;
  // Startup/login already perform the initial sync. Do not immediately repeat it.
  let lastAttempt = options.syncImmediately ? 0 : Date.now();
  const current = () => !stopped && !!accountId && getAccountId() === accountId && isSessionGenerationCurrent(generation);
  const trigger = async (source: SyncTrigger) => {
    if (!current() || !isOnline() || running || isSyncRunning()) return;
    const realtime = getRealtimeStatusSnapshot();
    const interval = automaticSyncInterval(baseMs, realtime.connected && realtime.accountId === accountId, document.hidden);
    const now = Date.now();
    if (!automaticTriggerDue({now,lastAttempt,blockedUntil,interval,source,minimumGap})) return;
    running = true;
    lastAttempt = now;
    try {
      const result = await runSync({ ...options, trigger: source });
      if (!current()) return;
      if (result.ok) { failures = 0; blockedUntil = 0; }
      else { failures++; blockedUntil = Date.now() + failureBackoffMs(failures); }
    } catch {
      if (current()) { failures++; blockedUntil = Date.now() + failureBackoffMs(failures); }
    } finally { running = false; }
  };
  const onOnline = () => { void trigger('online'); };
  const onFocus = () => { if (!document.hidden) void trigger('focus'); };
  const onVisibility = () => { if (!document.hidden) void trigger('visibility'); };
  if (options.syncOnOnline !== false) window.addEventListener('online', onOnline);
  if (options.syncOnFocus !== false) window.addEventListener('focus', onFocus);
  if (options.syncOnVisibility !== false) document.addEventListener('visibilitychange', onVisibility);
  const timer = window.setInterval(() => { void trigger('timer'); }, Math.min(baseMs, 15_000));
  const stop = () => {
    stopped = true;
    window.clearInterval(timer);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('eleeveon:stop-auto-sync', stop);
  };
  window.addEventListener('eleeveon:stop-auto-sync', stop);
  if (options.syncImmediately) queueMicrotask(() => { void trigger('startup'); });
  return stop;
}
