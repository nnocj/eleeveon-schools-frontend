"use client";

/** Offline browser and installed PWA: restore the authorized portal. */
import { useEffect, useRef, useState } from "react";
import { useAccount } from "../context/account-context";
import { useActiveMembership } from "../context/active-membership-context";
import { setStoredActiveMembership } from "../lib/auth/activeMembership";
import { resolveSavedLaunch } from "../lib/offline/launchResolver";
import OfflineLaunchScreen from "../components/offline/OfflineLaunchScreen";

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return matchMedia("(display-mode: standalone)").matches ||
    matchMedia("(display-mode: window-controls-overlay)").matches ||
    Boolean(nav.standalone);
}

export default function LaunchPage() {
  const { accountId, user, account, loading, restoring, authenticated, offline } = useAccount();
  const { restored: membershipRestored } = useActiveMembership();
  const launched = useRef(false);
  const [detail, setDetail] = useState("Restoring your saved workspace…");
  const [ready, setReady] = useState(false);
  const [destination, setDestination] = useState("/login");
  const [standalone, setStandalone] = useState<boolean | null>(null);

  useEffect(() => { setStandalone(isStandalone()); }, []);

  useEffect(() => {
    if (loading || restoring || !membershipRestored || standalone === null) return;
    let next = "/login";
    if (authenticated && user && accountId) {
      const choice = resolveSavedLaunch({ accountId, user, account, verifiedOffline: offline });
      if (choice) setStoredActiveMembership(choice.membership);
      next = choice?.route || "/select-role";
    }
    setDestination(next);
    setReady(true);
    setDetail(next === "/login" ? (offline ? "No valid offline session is available. Connect to the internet to sign in." : "No saved authorized workspace. Sign in to continue.") : "Your previous workspace is available.");
    // A document navigation needs only the precached HTML/JS/CSS. Next router
    // transitions can otherwise request an uncached React Server Component.
    if (!launched.current && next !== "/login") {
      launched.current = true;
      window.location.replace(next);
    } else if (standalone && !offline && navigator.onLine && !launched.current) {
      launched.current = true;
      window.location.replace(next);
    }
  }, [loading, restoring, membershipRestored, authenticated, accountId, user, account, standalone, offline]);

  return (
    <OfflineLaunchScreen
      loading={!ready || launched.current}
      title={ready && !launched.current ? "Welcome to Eleeveon Schools" : "Opening your workspace…"}
      detail={detail}
    >
      {ready && !launched.current && (
        <button
          type="button"
          onClick={() => window.location.replace(destination)}
          style={{ border: "1px solid #cbd5e1", background: "var(--surface,#fff)", color: "var(--text,#0f172a)", borderRadius: 12, padding: "12px 18px", minHeight: 44, font: "inherit", fontWeight: 700, cursor: "pointer", width: "100%", maxWidth: 320 }}
        >
          {destination === "/login" ? "Continue to sign in" : destination === "/select-role" ? "Choose workspace" : "Open saved workspace"}
        </button>
      )}
    </OfflineLaunchScreen>
  );
}
