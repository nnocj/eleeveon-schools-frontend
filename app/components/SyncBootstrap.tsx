"use client";

/**
 * app/components/SyncBootstrap.tsx
 * --------------------------------------------------------------------------
 * Phase 10 synchronization trigger owner.
 *
 * Covers:
 * - authenticated startup and database readiness;
 * - reconnect after real network loss;
 * - backend WebSocket invalidations;
 * - pending edit notifications;
 * - shared single-flight result handling.
 *
 * Successful login and role-selection screens may also call:
 * - triggerLoginSync()
 * - triggerRoleSelectionSync()
 */

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { useAccount } from "../context/account-context";
import { useActiveBranch } from "../context/active-branch-context";
import { useActiveMembership } from "../context/active-membership-context";
import { prepareExistingWorkspaceImages } from "../lib/media/offlineImageCache";
import { useSyncBootstrap } from "../context/sync-bootstrap-context";
import { useDatabase } from "../context/database-context";
import { subscribeToRealtimeEvents } from "../lib/realtime/realtimeClient";
import { getSessionGeneration, isSessionGenerationCurrent } from "../lib/auth/sessionGeneration";

import { clearCachedSyncPolicy } from "../lib/sync/syncPolicyCache";
import { getAccountId, getDeviceId } from "../lib/sync/syncConfig";
import { isLocalFirstSyncTable } from "../lib/sync/syncTables";

import {
  runSync,
  startAutoSync,
  subscribeToSync,
  triggerSyncNow,
} from "../lib/sync/syncEngine";

function readableError(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;

  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown synchronization error.";
  }
}

const PLATFORM_CACHE_EVENT_TYPES =
  new Set([
    "MEMBERSHIPS_CHANGED",
    "PERMISSIONS_CHANGED",
    "APP_MAINTENANCE_CHANGED",
  ]);

export default function SyncBootstrap() {
  const database = useDatabase();
  const pathname=usePathname();
  const {activeMembership}=useActiveMembership();

  const {
    authenticated,
    accountId,
    loading: accountLoading,
    refreshAccount,
  } = useAccount();

  const {
    refreshInstitution,
  } = useActiveBranch();


  const {
    initialSyncDone,
    autoSyncEnabled,
    markSyncStart,
    markSyncSuccess,
    markSyncFailure,
    markSyncOffline,
    markApplyingChanges,
  } = useSyncBootstrap();

  const bootstrappedAccountRef =
    useRef<string | null>(null);

  const refreshInstitutionRef =
    useRef(refreshInstitution);

  const refreshAccountRef =
    useRef(refreshAccount);

  const markersRef = useRef({
    markSyncStart,
    markSyncSuccess,
    markSyncFailure,
    markSyncOffline,
    markApplyingChanges,
  });

  const lastHandledFinishedAtRef =
    useRef(0);

  // One local scan when an authenticated workspace is entered, and another
  // after a genuine reconnect. This does not request sync or poll the server.
  useEffect(()=>{
    if (!database.ready || !authenticated || !accountId || !activeMembership?.id || !pathname || ["/","/login","/select-role","/launch"].includes(pathname)) return;
    void prepareExistingWorkspaceImages().catch(()=>undefined);
    const reconnect=()=>{void prepareExistingWorkspaceImages(true).catch(()=>undefined);};
    window.addEventListener("online",reconnect);
    return ()=>window.removeEventListener("online",reconnect);
  },[database.ready,authenticated,accountId,activeMembership?.id,pathname]);


  useEffect(() => {
    refreshInstitutionRef.current =
      refreshInstitution;
  }, [refreshInstitution]);

  useEffect(() => {
    refreshAccountRef.current =
      refreshAccount;
  }, [refreshAccount]);

  useEffect(() => {
    markersRef.current = {
      markSyncStart,
      markSyncSuccess,
      markSyncFailure,
      markSyncOffline,
      markApplyingChanges,
    };
  }, [
    markSyncStart,
    markSyncSuccess,
    markSyncFailure,
    markSyncOffline,
    markApplyingChanges,
  ]);

  useEffect(() => {
    return subscribeToSync(
      (result, syncing) => {
        if (syncing) {
          markersRef.current
            .markSyncStart();
          return;
        }

        if (
          !result ||
          result.finishedAt <=
            lastHandledFinishedAtRef
              .current
        ) {
          return;
        }

        lastHandledFinishedAtRef
          .current =
          result.finishedAt;

        const visibleDataChanged =
          Number(result.pulled || 0) > 0 ||
          Number(
            result.cacheUpdated || 0,
          ) > 0;

        const finish = async () => {
          if (visibleDataChanged) {
            markersRef.current
              .markApplyingChanges(true);

            try {
              await refreshInstitutionRef
                .current();
            } catch (error) {
              console.error(
                "[sync] institution refresh failed",
                error,
              );
            } finally {
              markersRef.current
                .markApplyingChanges(false);
            }
          } else {
            markersRef.current
              .markApplyingChanges(false);
          }

          if (result.ok) {
            markersRef.current
              .markSyncSuccess(
                result.pushed,
                result.pulled,
                Number(
                  result.conflicts || 0,
                ),
              );
          } else if (
            result.errors.some(
              (message) =>
                /offline/i.test(message),
            )
          ) {
            markersRef.current
              .markSyncOffline();
          } else {
            markersRef.current
              .markSyncFailure(
                result.errors,
              );
          }
        };

        void finish();
      },
    );
  }, []);

  /**
   * Authenticated startup + database-ready trigger.
   */
  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      if (
        !database.ready ||
        accountLoading
      ) {
        return;
      }

      if (
        !authenticated ||
        !accountId
      ) {
        bootstrappedAccountRef.current =
          null;
        return;
      }

      if (
        bootstrappedAccountRef.current ===
          accountId ||
        initialSyncDone
      ) {
        return;
      }

      if (!autoSyncEnabled) return;
      bootstrappedAccountRef.current =
        accountId;

      if (
        typeof navigator !==
          "undefined" &&
        !navigator.onLine
      ) {
        markersRef.current
          .markSyncOffline();

        await refreshInstitutionRef
          .current()
          .catch(() => undefined);

        return;
      }

      try {
        triggerSyncNow({
          trigger: "startup",
          includePlatformCache: true,
        });
      } catch (error) {
        if (cancelled) return;

        markersRef.current
          .markSyncFailure([
            readableError(error),
          ]);
      }
    };

    void start();

    return () => {
      cancelled = true;
    };
  }, [
    database.ready,
    accountLoading,
    authenticated,
    accountId,
    initialSyncDone,
    autoSyncEnabled,
  ]);

  // Subscribe directly. A React render can coalesce several different events.
  useEffect(() => {
    if (!database.ready || !authenticated || !accountId) return;
    const generation = getSessionGeneration();
    const current = () => getAccountId() === accountId && isSessionGenerationCurrent(generation);
    return subscribeToRealtimeEvents(event => {
      if (!current() || event.accountId !== accountId || event.type === "SUPPORT_CHANGED" ||
          event.type === "SUPPORT_CALL") return;
      const authority = event.type === "MEMBERSHIPS_CHANGED" || event.type === "PERMISSIONS_CHANGED" ||
        event.changedTables.some(t => ["appUsers","userMemberships","permissionRules","accounts"].includes(t));
      if (!authority && event.sourceDeviceId === getDeviceId()) return;
      const includePlatformCache = authority || PLATFORM_CACHE_EVENT_TYPES.has(event.type) ||
        event.type === "SYNC_CONFLICT_CREATED" || event.changedTables.some(table =>
          ["syncConflicts", "accountEntitlements", "accountSubscriptions", "perpetualLicenses",
            "licenseActivations", "subscriptionPlans"].includes(table));
      if (includePlatformCache) clearCachedSyncPolicy(accountId);
      const localTables = event.changedTables.filter(isLocalFirstSyncTable);
      if (!includePlatformCache && (!localTables.length || !autoSyncEnabled)) return;
      const handle = async () => {
        if (authority) await refreshAccountRef.current({ background: true, reason: "membership-change" });
        if (!current()) return;
        await runSync({
          includePlatformCache,
          platformCacheOnly: !autoSyncEnabled || !localTables.length,
          pullTableNames: autoSyncEnabled && localTables.length ? localTables : undefined,
          trigger: "backend-notification",
        });
      };
      void handle().catch(error => console.error("[realtime] invalidation sync failed", error));
    });
  }, [database.ready, authenticated, accountId, autoSyncEnabled]);

  useEffect(() => {
    if (
      !database.ready ||
      !authenticated ||
      !accountId ||
      !autoSyncEnabled
    ) {
      return;
    }

    return startAutoSync({
      includePlatformCache: true,
      syncOnOnline: true,
      syncImmediately: false,
    });
  }, [
    database.ready,
    authenticated,
    accountId,
    autoSyncEnabled,
  ]);

  return null;
}