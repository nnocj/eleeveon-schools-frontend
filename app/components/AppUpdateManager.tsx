"use client";

import { useEffect } from "react";
import { getBundledAppVersion, rememberLoadedAppVersion } from "../lib/pwa/appVersion";
import { prepareOfflineShell } from "../lib/offline/offlineShellStatus";

/** ServiceWorkerRegistration handles startup and reconnect. The status sheet
 * already fetched version metadata when it sends the manual check event.
 * Never re-fetch it here or reload a running workspace on controllerchange. */
export default function AppUpdateManager() {
  useEffect(() => {
    rememberLoadedAppVersion(getBundledAppVersion());
    if (!("serviceWorker" in navigator)) return;

    const check = () => { void prepareOfflineShell(true); };
    const onController = () => {
      window.dispatchEvent(new CustomEvent("eleeveon:pwa-update-ready", {
        detail: { waiting: false, at: Date.now() },
      }));
    };
    window.addEventListener("eleeveon:app-version-changed", check);
    navigator.serviceWorker.addEventListener("controllerchange", onController);
    return () => {
      window.removeEventListener("eleeveon:app-version-changed", check);
      navigator.serviceWorker.removeEventListener("controllerchange", onController);
    };
  }, []);
  return null;
}
