"use client";

import { useEffect } from "react";

/** Same root-scoped worker for ordinary browser tabs and installed PWAs. */
export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV === "development") return;
    if (!("serviceWorker" in navigator)) return;
    let cancelled = false;
    let running = false;
    const register = async () => {
      if (cancelled || running || !navigator.onLine) return;
      running = true;
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/", updateViaCache: "none",
        });
        if (cancelled) return;
        // Do not reload or activate a waiting worker in a live school portal.
        // The browser activates it after all old clients close.
        if (registration.active && !registration.installing && !registration.waiting)
          await registration.update();
      } catch (error) {
        console.warn("[eleeveon:pwa] Service worker preparation unavailable", error);
      } finally { running = false; }
    };
    void register();
    window.addEventListener("online", register);
    return () => { cancelled = true; window.removeEventListener("online", register); };
  }, []);
  return null;
}
