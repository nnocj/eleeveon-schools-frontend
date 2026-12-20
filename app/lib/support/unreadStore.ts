import { getSessionGeneration } from "../auth/sessionGeneration";

export const SUPPORT_UNREAD_EVENT = "eleeveon:support-unread";
export const SUPPORT_UNREAD_REFRESH = "eleeveon:support-unread-refresh";
let latest: { scope: string; value: number } | undefined;
const listeners = new Set<() => void>();
export const unreadScope = (accountId?: string | null, userId?: string | null) =>
  JSON.stringify([getSessionGeneration(), accountId || "", userId || ""]);
export function publishUnread(scope: string, total: number) {
  const value = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  latest = { scope, value };
  listeners.forEach(fn => fn());
  window.dispatchEvent(new CustomEvent(SUPPORT_UNREAD_EVENT, { detail: { total: value } }));
  return value;
}
export function readUnread(scope: string) { return latest?.scope === scope ? latest.value : 0; }
export function subscribeUnread(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
