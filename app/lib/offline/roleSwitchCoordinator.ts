/**
 * Eleeveon Phase 4 — defensive offline role-switch preflight.
 * A cached route is required for full-document offline navigation.
 * This is an availability check, NOT an authentication grant.
 * A cached HTML response alone cannot guarantee all dynamic JS chunks are available;
 * full cold-start verification is part of the release hardening phase.
 */
import { isOfflineShellRoute } from "./offlineShellRoutes";
import { getOfflineShellStatus } from "./offlineShellStatus";

const IDENTITY_KEYS = [
  "eleeveon_open_workspace", "activeMembership", "activeMembershipId",
  "activeRole", "activeSchoolId", "activeBranchId",
  "activeTeacherId", "activeStudentId", "activeParentId",
] as const;

type IdentityKey = typeof IDENTITY_KEYS[number];
export type WorkspaceStorageSnapshot = Record<IdentityKey, string | null>;

export function captureWorkspaceStorage(): WorkspaceStorageSnapshot {
  const snapshot = {} as WorkspaceStorageSnapshot;
  for (const key of IDENTITY_KEYS) {
    try { snapshot[key] = typeof window === "undefined" ? null :
      (window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key)); }
    catch { snapshot[key] = null; }
  }
  return snapshot;
}

export function restoreWorkspaceStorage(snapshot: WorkspaceStorageSnapshot): void {
  if (typeof window === "undefined") return;
  for (const key of IDENTITY_KEYS) {
    try {
      if (snapshot[key] == null) {
        window.localStorage.removeItem(key);
        window.sessionStorage.removeItem(key);
      } else {
        window.localStorage.setItem(key, snapshot[key]!);
        window.sessionStorage.setItem(key, snapshot[key]!);
      }
    } catch { /* storage might be disabled */ }
  }
}

/** Call before changing membership and before a document navigation. */
export async function assertSwitchTargetAvailable(targetPath: string): Promise<void> {
  if (typeof window === "undefined") return;
  if (!targetPath.startsWith("/") || targetPath.startsWith("//")) {
    throw new Error("Invalid workspace destination.");
  }
  if (navigator.onLine) return;
  if (!("caches" in window)) {
    throw new Error("Offline role switching is unavailable in this browser. Keep your current workspace open.");
  }
  const destination = new URL(targetPath, window.location.origin);
  if (!isOfflineShellRoute(destination.pathname)) {
    throw new Error("This portal is not supported for offline role switching. Connect first.");
  }
  if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) {
    throw new Error("Offline application resources are not active in this browser. Connect once and reopen the app.");
  }
  const status = await getOfflineShellStatus();
  if (!status.ready || !status.routes.includes(destination.pathname)) {
    throw new Error("This portal has not completed offline preparation. Connect once and wait for the app to finish; your current role is unchanged.");
  }
}
