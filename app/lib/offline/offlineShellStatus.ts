export type OfflineShellStatus = { ready: boolean; version?: string; routes: string[] };

/** Ask the CURRENT controller, not an arbitrary old Workbox cache. */
export async function getOfflineShellStatus(timeoutMs = 2500): Promise<OfflineShellStatus> {
  const unavailable = { ready: false, routes: [] } as OfflineShellStatus;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return unavailable;
  const controller = navigator.serviceWorker.controller;
  if (!controller) return unavailable;
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const done = (status: OfflineShellStatus) => {
      clearTimeout(timer); channel.port1.close(); resolve(status);
    };
    const timer = setTimeout(() => done(unavailable), timeoutMs);
    channel.port1.onmessage = event => {
      const value = event.data;
      if (navigator.serviceWorker.controller !== controller || value?.ready !== true ||
          !Array.isArray(value.routes) || !value.routes.every((r: unknown) => typeof r === "string")) {
        done(unavailable); return;
      }
      done({ ready: true, version: String(value.version || ""), routes: value.routes });
    };
    try { controller.postMessage({ type: "ELEEVEON_OFFLINE_SHELL_STATUS" }, [channel.port2]); }
    catch { done(unavailable); }
  });
}
