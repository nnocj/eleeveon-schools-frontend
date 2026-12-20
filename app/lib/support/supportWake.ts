import { hasRealtimePush, subscribeToRealtimeEvents, subscribeToRealtimeStatus } from "../realtime/realtimeClient";
import { getSessionGeneration, isSessionGenerationCurrent } from "../auth/sessionGeneration";
import { SUPPORT_UNREAD_REFRESH } from "./unreadStore";

export type WakeOptions = {
  accountId: string;
  initial?: boolean;
  ready?: () => boolean;
  refresh: () => Promise<void>;
};

/** Coalesce actual invalidations, retaining one trailing read. A hidden tab
 * keeps its dirty flag. Focus alone cannot schedule a network request. */
export function watchSupport(options: WakeOptions): () => void {
  const { accountId } = options;
  const generation = getSessionGeneration();
  let disposed = false, pending = false, dirty = options.initial !== false;
  let push = hasRealtimePush(accountId), gap = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const active = () => !disposed && isSessionGenerationCurrent(generation);
  const schedule = (delay = 180) => {
    if (!active() || timer !== undefined || !dirty || pending || document.hidden || !navigator.onLine) return;
    timer = setTimeout(() => { timer = undefined; void run(); }, delay);
  };
  const run = async () => {
    if (!active() || !dirty || pending || document.hidden || !navigator.onLine) return;
    if (options.ready && !options.ready()) { schedule(800); return; }
    pending = true;
    dirty = false;
    try { await options.refresh(); }
    catch { /* Preserve the last count. Retry on the next real signal. */ }
    finally { pending = false; schedule(); }
  };
  const invalidate = () => { dirty = true; schedule(); };
  const resume = () => schedule();
  const offEvent = subscribeToRealtimeEvents(event => {
    if (event.accountId === accountId && ["SUPPORT_CHANGED", "MEMBERSHIPS_CHANGED", "PERMISSIONS_CHANGED"].includes(event.type)) invalidate();
  });
  const offStatus = subscribeToRealtimeStatus(status => {
    if (status.accountId !== accountId) return;
    const next = hasRealtimePush(accountId);
    if (push && !next) gap = true;
    if (next && !push && gap) { gap = false; invalidate(); }
    push = next;
  });
  schedule(0);
  window.addEventListener("online", invalidate);
  window.addEventListener(SUPPORT_UNREAD_REFRESH, invalidate);
  document.addEventListener("visibilitychange", resume);
  return () => {
    disposed = true;
    clearTimeout(timer);
    offEvent(); offStatus();
    window.removeEventListener("online", invalidate);
    window.removeEventListener(SUPPORT_UNREAD_REFRESH, invalidate);
    document.removeEventListener("visibilitychange", resume);
  };
}
