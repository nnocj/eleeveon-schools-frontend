"use client";
import { useEffect } from "react";
import { prepareOfflineShell } from "../../lib/offline/offlineShellStatus";

/** Root-scoped worker, shared by the installed PWA and normal browser tabs. */
export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV === "development") return;
    const prepare = () => { void prepareOfflineShell(); };
    prepare();
    window.addEventListener("online", prepare);
    return () => window.removeEventListener("online", prepare);
  }, []);
  return null;
}
