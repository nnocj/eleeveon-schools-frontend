"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useAccount } from "../context/account-context";
import { useActiveMembership } from "../context/active-membership-context";
import { setStoredActiveMembership } from "../lib/auth/activeMembership";
import { getSessionGeneration, isSessionGenerationCurrent } from "../lib/auth/sessionGeneration";
import { resolveSavedLaunch } from "../lib/offline/launchResolver";
import OfflineLaunchScreen from "../components/offline/OfflineLaunchScreen";
import QuietOpening from "../components/offline/QuietOpening";

// Use the same role components as direct navigation, including the branch
// layout. The installed release already contains their compiled chunks.
async function loadPortal(path: string): Promise<ComponentType | null> {
  if (path === "/branch-admin") {
    const [{ default: Branch }, { default: BranchLayout }] = await Promise.all([
      import("../branch-admin/page"), import("../branch-admin/layout"),
    ]);
    return function BranchPortal() { return <BranchLayout><Branch /></BranchLayout>; };
  }
  if (path === "/teacher") return (await import("../teacher/page")).default;
  if (path === "/owner") return (await import("../owner/page")).default;
  return null;
}

export default function LaunchPage() {
  const { accountId, user, account, restoring, authenticated, offline } = useAccount();
  const { restored } = useActiveMembership();
  const [opened, setOpened] = useState<{ key: string; Portal: ComponentType } | null>(null);
  const navigating = useRef(false);
  const choice = useMemo(() => {
    if (restoring || !restored || !authenticated || !user || !accountId) return null;
    return resolveSavedLaunch({ accountId, user, account, verifiedOffline: offline });
  }, [restoring, restored, authenticated, user, accountId, account, offline]);
  const route = choice?.route;
  const key = JSON.stringify([accountId, user?.id, route, choice?.membership.id,
    choice?.membership.role, choice?.membership.schoolId, choice?.membership.branchId,
    choice?.membership.teacherId]);

  useEffect(() => {
    if (restoring || !restored || navigating.current || opened?.key === key) return;
    const navigate = (path: string) => {
      navigating.current = true;
      window.location.replace(path);
    };
    if (!authenticated || !user || !accountId) {
      if (!offline && navigator.onLine) navigate("/login");
      return;
    }
    if (!choice || !route) { navigate("/select-role"); return; }
    setStoredActiveMembership(choice.membership);
    // Dedicated Independent routes must select their own database at startup.
    if (user.offlineGrantEdition === "independent" || !["/owner","/branch-admin","/teacher"].includes(route)) {
      navigate(route);
      return;
    }
    const generation = getSessionGeneration();
    let active = true;
    void loadPortal(route).then(Portal => {
      if (!active || !isSessionGenerationCurrent(generation)) return;
      if (!Portal) { navigate(route); return; }
      // Update the address without an RSC request or a second initialization
      // of the database, membership providers and server verification.
      window.history.replaceState(null, "", route);
      setOpened({ key, Portal });
    }).catch(() => {
      if (active && isSessionGenerationCurrent(generation)) navigate(route);
    });
    return () => { active = false; };
  }, [restoring, restored, authenticated, accountId, user, offline, choice, route, key, opened]);

  if (opened?.key === key && authenticated && choice) {
    const Portal = opened.Portal;
    return <Portal key={key} />;
  }
  if (!restoring && restored && !authenticated && offline) {
    return (
      <OfflineLaunchScreen loading={false} title="Connect to sign in"
        detail="This device has no valid offline session. Your saved data is still on this device.">
        <button type="button" onClick={() => window.location.replace("/login")}>Continue to sign in</button>
      </OfflineLaunchScreen>
    );
  }
  return <QuietOpening />;
}
