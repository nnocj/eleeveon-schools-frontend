export type OfflineShellStatus = { ready: boolean; version?: string; routes: string[] };
export type PreparationProgress = {
  version: string; phase: "checking" | "downloading" | "downloaded" | "ready" | "failed";
  downloaded: number; total: number; updatedAt: number; error?: string;
};
export type OfflinePreparation = {
  phase: "checking" | "downloading" | "waiting" | "failed" | "offline" | "unsupported" | "inactive" | "installed";
  text: string; retryable: boolean; detail?: string; progress?: { downloaded: number; total: number };
};
const PROGRESS_CACHE = "eleeveon-offline-shell-progress-v1";
const PROGRESS_PATH = "/__eleeveon_offline_prepare__/";
let preparation: Promise<void> | null = null;
let deployedVersion = "";
let registrationError = "";
let lastAttempt = 0;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 250);
function browserSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "caches" in window && window.isSecureContext;
}
async function deployedWorkerVersion(): Promise<string> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    // Read the actual deployed script, not a cached readiness flag. Do not
    // evaluate the script or send account cookies, tokens or school records.
    async function readWorker(path: string) {
      const response = await fetch(path + "?eleeveon-check=" + Date.now(), {
        cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal,
      });
      if (!response.ok) throw Error("Worker " + path + " returned HTTP " + response.status);
      const type = response.headers.get("content-type") || "";
      if (!/javascript|ecmascript/i.test(type)) throw Error("Worker " + path + " has invalid content type: " + type);
      return response.text();
    }
    const loader = await readWorker("/sw.js");
    if (!loader.includes("ELEEVEON_OFFLINE_LOADER_V1")) {
      throw Error("This deployment is still serving a previous worker. Verify the production branch and Vercel build log.");
    }
    const imported = loader.match(/importScripts\("(\/_next\/static\/eleeveon-offline-release\/[a-f0-9]{24}\.js)"\);/);
    if (!imported) throw Error("Root worker has no valid generated release URL");
    const text = await readWorker(imported[1]);
    if (!text.includes("ELEEVEON_OFFLINE_PROGRESS_V3")) throw Error("Generated worker lacks offline preparation support");
    const match = text.match(/const PLAN = (\{[^\r\n]*\});/);
    if (!match) throw Error("Worker has no generated offline release plan");
    const version = JSON.parse(match[1])?.version;
    if (typeof version !== "string" || !/^[a-f0-9]{24}$/.test(version)) throw Error("Worker release plan is invalid");
    return version;
  } catch (error) {
    throw Error("Worker check on " + window.location.origin + ": " + errorText(error));
  } finally { window.clearTimeout(timeout); }
}

/** Shared between startup, reconnect and user-initiated Retry. Never unregister
 * an existing worker, clear IndexedDB, force a reload, or activate a partial release. */
export function prepareOfflineShell(force = false): Promise<void> {
  if (!browserSupported() || !navigator.onLine || process.env.NODE_ENV === "development") return Promise.resolve();
  if (preparation) return preparation;
  if (!force && Date.now() - lastAttempt < 15_000) return Promise.resolve();
  lastAttempt = Date.now();
  registrationError = "";
  deployedVersion = "";
  preparation = (async () => {
    try {
      deployedVersion = await deployedWorkerVersion();
      const registration = await navigator.serviceWorker.register("/sw.js", {scope: "/", updateViaCache: "none"});
      // Watch an attempt that subsequently goes redundant. Detailed errors
      // from the new worker itself persist in the diagnostic cache.
      function watch() {
        const worker = registration.installing;
        if (worker) worker.addEventListener("statechange", () => {
          if (worker.state === "redundant") registrationError = "Worker installation stopped. See the failed resource below or retry online.";
        });
      }
      watch();
      registration.addEventListener("updatefound", watch, { once: true });
      if (registration.active && !registration.installing) {
        // A previous deployment may be parked in the waiting slot. Give the
        // browser a chance to supersede it with the current self-activating build.
        if (registration.waiting) {
          await registration.update();
          return;
        }
        if (navigator.serviceWorker.controller) {
          const installed = await getOfflineShellStatus();
          if (installed.ready && installed.version === deployedVersion && !force) return;
          if (!installed.ready && installed.version === deployedVersion) {
            navigator.serviceWorker.controller.postMessage({type:"ELEEVEON_OFFLINE_REPAIR_V3"});
            return;
          }
        }
        await registration.update();
      }
    } catch (error) {
      registrationError = errorText(error);
      console.warn("[eleeveon:pwa] Offline preparation:", registrationError);
    } finally { preparation = null; }
  })();
  return preparation;
}
async function readProgress(): Promise<PreparationProgress | null> {
  try {
    if (!deployedVersion || !(await caches.has(PROGRESS_CACHE))) return null;
    const cache = await caches.open(PROGRESS_CACHE);
    const response = await cache.match(PROGRESS_PATH + deployedVersion);
    if (!response) return null;
    const p = await response.json() as PreparationProgress;
    if (p.version !== deployedVersion || !Number.isFinite(p.total) || p.total <= 0 ||
        !Number.isFinite(p.downloaded) || p.downloaded < 0 || p.downloaded > p.total ||
        !["checking","downloading","downloaded","ready","failed"].includes(p.phase)) return null;
    return p;
  } catch { return null; }
}
export async function getOfflinePreparation(): Promise<OfflinePreparation> {
  if (!browserSupported()) return {phase:"unsupported", text:"Offline app storage unavailable in this browser",retryable:false};
  let registration: ServiceWorkerRegistration | undefined;
  try { registration = await navigator.serviceWorker.getRegistration("/"); }
  catch (error) { return {phase:"failed",text:"Worker registration unavailable",detail:errorText(error),retryable:navigator.onLine}; }
  const progress = await readProgress();
  if (registration?.installing) {
    if (progress?.phase === "downloading" || progress?.phase === "downloaded") {
      const percent = Math.round(progress.downloaded / progress.total * 100);
      return {phase:"downloading",text:`Downloading app resources — ${progress.downloaded}/${progress.total} (${percent}%)`,retryable:false,progress:{downloaded:progress.downloaded,total:progress.total}};
    }
    return {phase:"checking",text:"Starting app resource download…",retryable:false};
  }
  if (registration?.waiting || registration?.active?.state === "activating") {
    return {phase:"waiting",text:"Finishing the update in the background",retryable:false};
  }
  if (preparation) return {phase:"checking",text:"Checking deployed app resources…",retryable:false};
  if (progress && (progress.phase === "checking" || progress.phase === "downloading")) {
    if (Date.now() - progress.updatedAt < 30_000) {
      return {phase:"downloading",text:`Downloading app resources — ${progress.downloaded}/${progress.total} (${Math.round(progress.downloaded / progress.total * 100)}%)`,retryable:false,progress:{downloaded:progress.downloaded,total:progress.total}};
    }
    return {phase:"failed",text:`Download paused — ${progress.downloaded}/${progress.total} resources`,detail:"Retry while connected to continue.",retryable:navigator.onLine,progress:{downloaded:progress.downloaded,total:progress.total}};
  }
  if (!navigator.onLine && !navigator.serviceWorker.controller) return {phase:"offline",text:"Connect to download app resources",retryable:false};
  if (progress?.phase === "failed") return {phase:"failed",text:`Download stopped — ${progress.downloaded}/${progress.total} resources`,detail:progress.error || "Installation was interrupted.",retryable:navigator.onLine,progress:{downloaded:progress.downloaded,total:progress.total}};
  if (registrationError) return {phase:"failed",text:"Offline preparation needs attention",detail:registrationError,retryable:navigator.onLine};
  if (registration?.active && navigator.serviceWorker.controller) return {phase:"installed",text:"Checking installed app resources…",retryable:navigator.onLine};
  if (registration?.active) return {phase:"inactive",text:"Worker installed — reopen this app window",retryable:navigator.onLine};
  return {phase:"inactive",text:navigator.onLine ? "No active offline worker — prepare now" : "Connect to download app resources",retryable:navigator.onLine};
}

/** Ask the CURRENT controller, not an arbitrary old Workbox cache. */
export async function getOfflineShellStatus(timeoutMs = 2500): Promise<OfflineShellStatus> {
  const unavailable = { ready: false, routes: [] } as OfflineShellStatus;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return unavailable;
  const controller = navigator.serviceWorker.controller;
  if (!controller || controller.state !== "activated") return unavailable;
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const done = (status: OfflineShellStatus) => {
      clearTimeout(timer); channel.port1.close(); resolve(status);
    };
    const timer = setTimeout(() => done(unavailable), timeoutMs);
    channel.port1.onmessage = event => {
      const value = event.data;
      if (navigator.serviceWorker.controller !== controller ||
          typeof value?.version !== "string" || !Array.isArray(value.routes) ||
          !value.routes.every((r: unknown) => typeof r === "string")) {
        done(unavailable); return;
      }
      done({ ready: value.ready === true, version: value.version, routes: value.ready === true ? value.routes : [] });
    };
    try { controller.postMessage({ type: "ELEEVEON_OFFLINE_SHELL_STATUS" }, [channel.port2]); }
    catch { done(unavailable); }
  });
}
