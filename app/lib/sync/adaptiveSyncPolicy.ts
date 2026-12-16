/** Pure scheduling policy; no network activity or authorization decisions. */
export const MAX_AUTOMATIC_BACKOFF_MS = 10 * 60_000;
export function automaticSyncInterval(baseMs: number, realtimeConnected: boolean, hidden: boolean): number {
  const base = Math.max(15_000, baseMs);
  return hidden ? Math.max(base, 5 * 60_000) : realtimeConnected ? Math.max(base, 2 * 60_000) : base;
}
export function failureBackoffMs(failures: number, baseMs = 30_000): number {
  return failures > 0 ? Math.min(MAX_AUTOMATIC_BACKOFF_MS, baseMs * 2 ** Math.min(10, failures - 1)) : 0;
}
export function automaticTriggerDue(input: { now: number; lastAttempt: number; blockedUntil: number; interval: number; source: string; minimumGap: number }): boolean {
  if (input.source === 'online' || input.source === 'startup') return input.now - input.lastAttempt >= 1500 || !input.lastAttempt;
  if (input.now < input.blockedUntil) return false;
  const gap = input.source === 'timer' ? input.interval : input.minimumGap;
  return !input.lastAttempt || input.now - input.lastAttempt >= gap;
}
