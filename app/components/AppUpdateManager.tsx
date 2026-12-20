"use client";

/**
 * app/components/AppUpdateManager.tsx
 * --------------------------------------------------------------------------
 * Safe deployment detection and service-worker activation.
 *
 * The component renders nothing.
 */

import {
  useCallback,
  useEffect,
  useRef,
} from "react";

import { useDatabase } from "../context/database-context";

import {
  compareAppVersions,
  fetchRemoteAppVersion,
  getBundledAppVersion,
  rememberLoadedAppVersion,
  shouldReloadForControllerChange,
  type AppVersionMetadata,
} from "../lib/pwa/appVersion";

const MINIMUM_CHECK_GAP_MS =
  15_000;

type AppVersionChangedDetail = {
  metadata?: Partial<AppVersionMetadata>;
};



/**
 * Publish a stable app-update event for status sheets and installed window
 * controls without forcing those components to know service-worker details.
 */
function publishPwaUpdateReady(
  registration?: ServiceWorkerRegistration | null,
) {
  if (
    typeof window === "undefined"
  ) {
    return;
  }

  window.dispatchEvent(
    new CustomEvent(
      "eleeveon:pwa-update-ready",
      {
        detail: {
          waiting: Boolean(
            registration?.waiting,
          ),
          at: Date.now(),
        },
      },
    ),
  );
}

export default function AppUpdateManager() {
  const database = useDatabase();

  const checkingRef =
    useRef(false);

  const lastCheckedAtRef =
    useRef(0);

  const pendingBuildIdRef =
    useRef<string | null>(
      null,
    );

  const controllerChangeHandledRef =
    useRef(false);

  const requestWorkerUpdate =
    useCallback(
      async (
        metadata:
          AppVersionMetadata,
      ) => {
        if (
          !("serviceWorker" in navigator)
        ) {
          return;
        }

        pendingBuildIdRef.current =
          metadata.buildId;

        const registration =
          await navigator
            .serviceWorker
            .getRegistration();

        if (!registration) {
          return;
        }

        await registration.update();

        const waiting =
          registration.waiting;

        if (waiting) {
          waiting.postMessage({
            type: "SKIP_WAITING",
          });
        }
      },
      [],
    );

  const checkForUpdate =
    useCallback(
      async (
        force = false,
      ) => {
        if (
          typeof window ===
            "undefined" ||
          !navigator.onLine ||
          checkingRef.current
        ) {
          return;
        }

        const now =
          Date.now();

        if (
          !force &&
          now -
            lastCheckedAtRef.current <
            MINIMUM_CHECK_GAP_MS
        ) {
          return;
        }

        checkingRef.current =
          true;

        lastCheckedAtRef.current =
          now;

        try {
          const remote =
            await fetchRemoteAppVersion();

          const comparison =
            compareAppVersions(
              remote,
            );

          if (
            !comparison
              .updateAvailable
          ) {
            rememberLoadedAppVersion(
              comparison.local,
            );

            return;
          }

          /**
           * DatabaseBootstrap remains mounted outside the application provider
           * tree. After reload it opens/migrates Dexie before children render.
           *
           * Do not attempt to clear IndexedDB or manually mutate its version.
           */
          await requestWorkerUpdate(
            remote,
          );
        } catch (error) {
          console.warn(
            "[app-update] version check failed",
            error,
          );
        } finally {
          checkingRef.current =
            false;
        }
      },
      [requestWorkerUpdate],
    );

  useEffect(() => {
    rememberLoadedAppVersion(
      getBundledAppVersion(),
    );
  }, []);

  useEffect(() => {
    if (
      typeof window ===
        "undefined" ||
      !(
        "serviceWorker" in
        navigator
      )
    ) {
      return;
    }

    const handleControllerChange =
      () => {
        if (
          controllerChangeHandledRef
            .current
        ) {
          return;
        }

        controllerChangeHandledRef
          .current = true;

        const buildId =
          pendingBuildIdRef.current ||
          "controller-change";

        if (
          shouldReloadForControllerChange(
            buildId,
          )
        ) {
          window.dispatchEvent(new Event("eleeveon:app-reloading"));
      window.location.reload();
        }
      };

    navigator.serviceWorker
      .addEventListener(
        "controllerchange",
        handleControllerChange,
      );

    return () => {
      navigator.serviceWorker
        .removeEventListener(
          "controllerchange",
          handleControllerChange,
        );
    };
  }, []);

  useEffect(() => {
    if (
      typeof window ===
      "undefined"
    ) {
      return;
    }

    const onBackendVersionChanged =
      (
        event: Event,
      ) => {
        const detail =
          (
            event as CustomEvent<
              AppVersionChangedDetail
            >
          ).detail;

        if (
          detail?.metadata
            ?.buildId
        ) {
          pendingBuildIdRef.current =
            String(
              detail.metadata
                .buildId,
            );
        }

        void checkForUpdate(
          true,
        );
      };

    window.addEventListener("eleeveon:app-version-changed", onBackendVersionChanged);
    // Check once per launch. The status sheet also offers an explicit check.
    void checkForUpdate();
    return () => {
      window.removeEventListener("eleeveon:app-version-changed", onBackendVersionChanged);
    };
  }, [checkForUpdate]);

  /**
   * This dependency makes the intended ordering explicit:
   * database-dependent application children are already guarded by
   * DatabaseBootstrap, while update checks themselves may run independently.
   */
  useEffect(() => {
    if (
      database.ready
    ) {
      void checkForUpdate();
    }
  }, [
    database.ready,
    checkForUpdate,
  ]);

  return null;
}