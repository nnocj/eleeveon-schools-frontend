/** Retry only read-only sync operations, never an ambiguous write. */
const READ_ROUTES = new Set(["/sync/changes", "/sync/pull", "/sync/workspace-bootstrap", "/sync/policy", "/sync/platform-cache", "/sync/status"]);
export function isTransientSyncFailure(error: unknown): boolean {
  const e = error as { status?: number; statusCode?: number; isNetworkError?: boolean } | null;
  return Boolean(e?.isNetworkError || [408, 429, 502, 503, 504].includes(Number(e?.status ?? e?.statusCode)));
}
export function canRetrySyncRead(route: string, method = "GET"): boolean {
  return READ_ROUTES.has(route) && (method === "GET" || method === "POST");
}
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error("Synchronization cancelled.")); return; }
    const abort = () => { clearTimeout(timer); signal.removeEventListener("abort", abort); reject(new Error("Synchronization cancelled.")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}
export async function retrySyncRead<T>(request: () => Promise<T>, options: {
  signal: AbortSignal; assertCurrent: () => void; online: () => boolean;
  delays?: readonly number[]; pause?: (ms: number, signal: AbortSignal) => Promise<void>;
}): Promise<T> {
  const delays = options.delays ?? [2000, 5000];
  for (let attempt = 0;; attempt++) {
    options.assertCurrent();
    if (options.signal.aborted || !options.online()) throw new Error("Synchronization unavailable offline or cancelled. Saved progress is retained.");
    try { return await request(); }
    catch (error) {
      if (attempt >= delays.length || !isTransientSyncFailure(error) || options.signal.aborted || !options.online()) throw error;
      await (options.pause ?? wait)(delays[attempt], options.signal);
    }
  }
}
