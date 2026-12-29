
/**
 * app/lib/sync/runSync.ts
 * --------------------------------------------------------------------------
 * Entitlement-aware, account-safe synchronization coordinator.
 *
 * - One active sync per tab, with a queued request for different workloads.
 * - Identical requests are single-flight (share one Promise).
 * - Interactive table pulls get priority over queued background pulls.
 * - A background pull yields at a committed page boundary and resumes later.
 * - Filtered pulls never mark the account-wide bootstrap as complete.
 * - Subscription policy, repair of pending records, push-first ordering,
 *   device registration and cross-tab locking are preserved.
 *
 * SECURITY: Backend /sync/pull must enforce selected membership and role
 * scope before profile-limited users are given foreground module requests.
 * Frontend filters are NOT a substitute for backend authorization.
 */

import { getSessionGeneration, isSessionGenerationCurrent } from "../auth/sessionGeneration";
import { pullSync } from "./pullSync";
import { isIndependentPwaRoute } from "../independent/runtimeMode";
import { hasPendingWrites, pushSync } from "./pushSync";

import {
  assertAccountId,
  getAccountId,
  getDeviceId,
  getStorageItem,
  isOnline,
  setBootstrapCompleted,
  setLastSyncError,
  setLastSyncOkAt,
  type SyncResult,
} from "./syncConfig";

import {
  acquireSyncLock,
  refreshSyncLock,
  releaseSyncLock,
} from "./syncStorage";

import { refreshPlatformCache } from "./platformCache";
import { platformCacheTrigger } from "./platformCachePolicy";
import { registerSyncDevice } from "./syncDevices";
import {
  createSyncExecutionPlan,
  syncModeLabel,
  type EffectiveSyncMode,
} from "./syncPolicy";
import { resolveSyncPolicy } from "./resolveSyncPolicy";
import { assertSyncRegistryMatchesDatabase } from "./syncRegistryAudit";
import { repairPendingSyncRecords } from "./pendingRecordRepair";
import { markSuccessfulSyncPhase } from "./syncSuccessTimestamps";

export type SyncTrigger =
  | "startup"
  | "login"
  | "role-selection"
  | "online"
  | "focus"
  | "visibility"
  | "timer"
  | "manual"
  | "backend-notification"
  | "local-write"
  | "unknown";

export type SyncPriority = "background" | "normal" | "interactive";

export type RunSyncOptions = {
  includePlatformCache?: boolean;
  /** Platform invalidations must not be submitted as academic table pulls. */
  platformCacheOnly?: boolean;
  pullLimit?: number;
  /** A safe local-first table subset; has its OWN pull cursor. */
  pullTableNames?: string[];
  trigger?: SyncTrigger;
  /** Deliberate manual save requiring server confirmation; upload pending records without pulling. */
  pushOnly?: boolean;
  priority?: SyncPriority;
  refreshPolicy?: boolean;
  /** Repairs legacy pending record metadata before an account-wide push. */
  repairPendingRecords?: boolean;
};

export type SyncListener = (
  result: SyncResult | null,
  syncing: boolean,
) => void;

type RunOutcome = {
  value: SyncResult;
  yielded: boolean;
};

type SyncJob = {
  generation: number;
  key: string;
  accountId: string;
  options: RunSyncOptions;
  priority: number;
  sequence: number;
  promise: Promise<SyncResult>;
  resolve: (result: SyncResult) => void;
};

let activeSyncPromise: Promise<SyncResult> | null = null;
let activeJob: SyncJob | null = null;
let activeAccountId: string | null = null;
let activeOptions: RunSyncOptions | null = null;
let activeMode: EffectiveSyncMode | null = null;
let lastResult: SyncResult | null = null;
let registryAudited = false;
let nextSequence = 0;

const jobs: SyncJob[] = [];
const listeners = new Set<SyncListener>();

function report(input: {
  ok: boolean;
  pushed?: number;
  pulled?: number;
  cacheUpdated?: number;
  conflicts?: number;
  errors?: string[];
  startedAt: number;
}): SyncResult {
  return {
    ok: input.ok,
    pushed: input.pushed ?? 0,
    pulled: input.pulled ?? 0,
    cacheUpdated: input.cacheUpdated ?? 0,
    conflicts: input.conflicts ?? 0,
    errors: input.errors ?? [],
    startedAt: input.startedAt,
    finishedAt: Date.now(),
  };
}

function emit(): void {
  const syncing = Boolean(activeSyncPromise || activeJob || jobs.length);
  for (const listener of listeners) {
    try {
      listener(lastResult, syncing);
    } catch (error) {
      console.error("[sync] listener failed", error);
    }
  }
}

function normalizeOptions(options: RunSyncOptions): RunSyncOptions {
  return {
    ...options,
    pullTableNames: options.pullTableNames?.length
      ? [...new Set(options.pullTableNames.map((table) => table.trim()).filter(Boolean))].sort()
      : undefined,
    pullLimit: options.pullLimit === undefined
      ? undefined
      : Math.min(2_000, Math.max(1, Math.floor(Number(options.pullLimit) || 500))),
  };
}

function priorityOf(options: RunSyncOptions): number {
  if (options.priority === "interactive") return 3;
  if (options.priority === "normal") return 2;
  if (options.priority === "background") return 1;
  if (options.pullTableNames?.length) return 3;
  if (["manual", "local-write", "role-selection"].includes(options.trigger || "")) return 2;
  return 1;
}

function needsChangeCheck(options: RunSyncOptions): boolean {
  return ["startup", "login", "role-selection", "online", "backend-notification",
    "focus", "visibility", "timer"].includes(options.trigger || "");
}

function workKey(accountId: string, options: RunSyncOptions): string {
  // An edit and a manual pull may arrive in the same turn.
  return JSON.stringify({
    accountId, generation: getSessionGeneration(),
    tables: options.pullTableNames || [],
    pushOnly: !options.pullTableNames?.length && (options.trigger === "local-write" || (options.trigger === "manual" && options.pushOnly === true)),
    explicitPush: options.trigger === "manual" && options.pushOnly === true,
    probe: needsChangeCheck(options),
    cache: options.includePlatformCache === true ? platformCacheTrigger(options.trigger) : false,
    cacheOnly: options.platformCacheOnly === true,
    limit: options.pullLimit || 0,
    refreshPolicy: options.refreshPolicy === true,
    repair: options.repairPendingRecords !== false,
  });
}

function createJob(accountId: string, options: RunSyncOptions): SyncJob {
  let resolve!: (result: SyncResult) => void;
  const promise = new Promise<SyncResult>((settle) => { resolve = settle; });
  return {
    accountId,
    generation: getSessionGeneration(),
    options,
    key: workKey(accountId, options),
    priority: priorityOf(options),
    sequence: nextSequence++,
    promise,
    resolve,
  };
}

function enqueue(accountId: string, options: RunSyncOptions): Promise<SyncResult> {
  const key = workKey(accountId, options);
  // A mutation committed after the active job took its snapshot must get a
  // trailing job. Coalesce further notifications into that one queued job.
  if (activeJob?.key === key && options.trigger !== "backend-notification" &&
      options.trigger !== "local-write" && options.trigger !== "online") return activeJob.promise;
  const existing = jobs.find((job) => job.key === key);
  if (existing) {
    existing.priority = Math.max(existing.priority, priorityOf(options));
    return existing.promise;
  }
  const job = createJob(accountId, options);
  jobs.push(job);
  startNextJob();
  return job.promise;
}

function resumeInBackground(previous: SyncJob): void {
  if (!isSessionGenerationCurrent(previous.generation) || getAccountId() !== previous.accountId) return;
  const options: RunSyncOptions = {
    ...previous.options,
    trigger: previous.options.includePlatformCache && platformCacheTrigger(previous.options.trigger) !== "routine" ? previous.options.trigger : "timer",
    priority: "background",
  };
  // This is queued AFTER the foreground work. No new external caller is needed.
  void enqueue(previous.accountId, options);
}

function startNextJob(): void {
  if (activeJob || activeSyncPromise || !jobs.length) return;
  jobs.sort((a, b) => b.priority - a.priority || a.sequence - b.sequence);
  const job = jobs.shift()!;
  activeJob = job;
  activeAccountId = job.accountId;
  activeOptions = job.options;
  activeMode = null;

  let yielded = false;
  const running = executeSync(job)
    .then((outcome) => {
      yielded = outcome.yielded;
      if (isSessionGenerationCurrent(job.generation) && getAccountId() === job.accountId) lastResult = outcome.value;
      return outcome.value;
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      const value = report({ ok: false, startedAt: Date.now(), errors: [message] });
      if (isSessionGenerationCurrent(job.generation) && getAccountId() === job.accountId) { lastResult = value; setLastSyncError(message, job.accountId); }
      return value;
    });

  activeSyncPromise = running.then(value => { job.resolve(value); return value; }).finally(() => {
    activeSyncPromise = null;
    activeJob = null;
    activeAccountId = null;
    activeOptions = null;
    activeMode = null;
    if (yielded) resumeInBackground(job);
    startNextJob();
    emit();
  });
  emit();
}

export function runSync(options: RunSyncOptions = {}): Promise<SyncResult> {
  if (isIndependentPwaRoute()) return Promise.reject(new Error("Cloud synchronization is disabled for Independent school records"));
  const normalized = normalizeOptions(options);
  const accountId = getAccountId();
  if (!accountId) {
    return Promise.resolve(report({
      ok: false,
      startedAt: Date.now(),
      errors: ["Account session is missing. Sign in again."],
    }));
  }
  return enqueue(accountId, normalized);
}

/**
 * Call from a visible module when its server-authorized records are needed.
 * Example: requestPrioritySync(["students", "assessmentScores"])
 * (Use only table names present in the backend role's allow-list.)
 */
export function requestPrioritySync(tableNames: string[]): Promise<SyncResult> {
  if (!tableNames.length) {
    throw new Error("Priority sync requires at least one local-first table.");
  }
  return runSync({
    pullTableNames: tableNames,
    trigger: "manual",
    priority: "interactive",
    includePlatformCache: false,
    repairPendingRecords: false,
  });
}

export function isSyncRunning(): boolean {
  return Boolean(activeJob || activeSyncPromise || jobs.length);
}
export function getActiveSyncPromise(): Promise<SyncResult> | null {
  return activeSyncPromise;
}
export function getSyncingAccountId(): string | null {
  return activeAccountId;
}
export function getActiveSyncOptions(): RunSyncOptions | null {
  return activeOptions;
}
export function getActiveSyncMode(): EffectiveSyncMode | null {
  return activeMode;
}
export function getLastSyncResult(): SyncResult | null {
  return lastResult;
}
export function subscribeToSync(listener: SyncListener): () => void {
  listeners.add(listener);
  listener(lastResult, isSyncRunning());
  return () => { listeners.delete(listener); };
}

async function executeSync(job: SyncJob): Promise<RunOutcome> {
  const startedAt = Date.now();
  const accountId = job.accountId;
  const options = job.options;
  const filtered = Boolean(options.pullTableNames?.length);

  if (!isSessionGenerationCurrent(job.generation) || getAccountId() !== accountId) {
    return {
      value: report({ ok: false, startedAt, errors: ["Account changed before queued sync began."] }),
      yielded: false,
    };
  }
  // All editions use the SAME PWA and Dexie database. Never infer an
  // account's commercial entitlement from a build-time environment variable.
  // The server-authoritative account policy below determines cloud transport.
  // Independent data is retained in Dexie; encrypted Drive/file backups are
  // explicit, separate operations (not native-only snapshots on every sync).
  if (!registryAudited) {
    assertSyncRegistryMatchesDatabase();
    registryAudited = true;
  }
  assertAccountId();

  const pushOnly = !filtered && (options.trigger === "local-write" || (options.trigger === "manual" && options.pushOnly === true));
  // Editors can schedule work before commit, twice, or after another tab
  // finished it. Check Dexie before even resolving a stale network policy.
  if (pushOnly && ((options.trigger === "local-write" && getStorageItem("eleeveon-auto-sync") === "false") || !(await hasPendingWrites(accountId)))) {
    return { value: report({ ok: true, startedAt }), yielded: false };
  }
  assertAccountUnchanged(accountId, "after local queue check", job.generation);
  const online = isOnline();
  const policy = await resolveSyncPolicy(accountId, {
    forceRefresh: options.refreshPolicy === true,
    online,
  });
  assertAccountUnchanged(accountId, "after policy", job.generation);
  activeMode = policy.mode;
  emit();
  // Defense in depth: an inconsistent backend response must never enable
  // school-record push/pull for an offline or platform-only account.
  const plan = createSyncExecutionPlan(policy, options);
  if (pushOnly) {
    plan.shouldPull = false;
    plan.shouldRefreshPlatformCache = false;
    plan.shouldRegisterDevice = false;
  }
  if (policy.mode === "offline" || policy.mode === "hybrid") {
    plan.shouldPush = false;
    plan.shouldPull = false;
  }

  if (policy.mode === "offline") {
    let errors: string[] = [];
    if (online && plan.shouldRefreshPlatformCache) {
      const cache = await refreshPlatformCache({ silent: true, trigger: platformCacheTrigger(options.trigger) });
      errors = cache.errors;
    }
    assertAccountUnchanged(accountId, "after platform-only refresh", job.generation);
    if (errors.length) setLastSyncError(errors.join("; "));
    else setLastSyncError(null);
    return { value: report({ ok: errors.length === 0, startedAt, errors }), yielded: false };
  }

  if (!online) {
    const message = `${syncModeLabel(policy.mode)} requires an internet connection.`;
    setLastSyncError(message);
    return { value: report({ ok: false, startedAt, errors: [message] }), yielded: false };
  }

  const lockOwner = [
    getDeviceId(), startedAt, Math.random().toString(36).slice(2, 9),
  ].join(":");
  if (!acquireSyncLock({ accountId, owner: lockOwner })) {
    return {
      value: report({
        ok: false, startedAt,
        errors: ["This account is already syncing in another Eleeveon tab."],
      }),
      yielded: false,
    };
  }

  // Keep the existing best-effort cross-tab lease alive while a healthy
  // request is slow. A suspended browser may still lose the lease.
  const heartbeat = setInterval(() => {
    if (isSessionGenerationCurrent(job.generation) && getAccountId() === accountId) {
      refreshSyncLock({ accountId, owner: lockOwner });
    }
  }, 30_000);
  try {
    if (options.platformCacheOnly) {
      const cache = plan.shouldRefreshPlatformCache
        ? await refreshPlatformCache({ silent: true, trigger: platformCacheTrigger(options.trigger) })
        : { errors: [] as string[] };
      assertAccountUnchanged(accountId, "after cache-only refresh", job.generation);
      return { value: report({ ok: !cache.errors.length, startedAt, errors: cache.errors }), yielded: false };
    }
    if (plan.shouldRegisterDevice && !filtered) {
      await registerSyncDevice({ silent: true }).catch(() => undefined);
    }
    assertAccountUnchanged(accountId, "before sync", job.generation);

    // Priority table reads should not wait for a full account-wide push.
    // Pending writes remain in Dexie; the resumed normal job pushes them.
    if (!filtered && plan.shouldPush && options.repairPendingRecords !== false) {
      const repair = await repairPendingSyncRecords();
      if (repair.errors.length) {
        console.warn("[sync] Some pending records could not be repaired", repair);
      }
    }
    assertAccountUnchanged(accountId, "before push", job.generation);
    const push = plan.shouldPush && !filtered
      ? await pushSync({ accountId })
      : { pushed: 0, attempted: 0, batches: 0, conflicts: 0, errors: [] as string[] };

    assertAccountUnchanged(accountId, "after push", job.generation);
    // Only an actual successful network push advances the push timestamp.
    // Empty local queues are not remote activity.
    if (plan.shouldPush && !filtered && push.pushed > 0) {
      markSuccessfulSyncPhase(accountId, "push");
    }

    assertAccountUnchanged(accountId, "before pull", job.generation);
    const pull = plan.shouldPull
      ? await pullSync({
          accountId,
          limit: options.pullLimit,
          checkForChanges: needsChangeCheck(options),
          tableNames: options.pullTableNames,
          onPageApplied: () => {
            assertAccountUnchanged(accountId, "during pull", job.generation);
            if (!refreshSyncLock({ accountId, owner: lockOwner })) {
              throw new Error("Cross-tab synchronization lock was lost.");
            }
          },
          shouldYield: () =>
            !filtered && jobs.some((queued) =>
              queued.accountId === accountId && queued.priority > job.priority,
            ),
        })
      : {
          pulled: 0, errors: [] as string[], cacheUpdated: 0,
          completed: true, yielded: false,
        };

    assertAccountUnchanged(accountId, "after pull", job.generation);
    const yielded = pull.yielded === true;
    // Only a complete, successfully applied pull counts. An intentional
    // yield or a skipped network phase must not appear as a successful pull.
    if (plan.shouldPull && pull.pulled > 0 && !yielded && pull.completed === true &&
        (pull.errors?.length ?? 0) === 0) {
      markSuccessfulSyncPhase(accountId, "pull");
    }
    const cacheErrors: string[] = [];
    if (plan.shouldRefreshPlatformCache && !yielded) {
      assertAccountUnchanged(accountId, "before platform-cache refresh", job.generation);
      const cache = await refreshPlatformCache({ silent: true, trigger: platformCacheTrigger(options.trigger) });
      cacheErrors.push(...cache.errors);
    }
    assertAccountUnchanged(accountId, "before publishing sync status", job.generation);
    const errors = [
      ...(push.errors || []),
      ...(pull.errors || []),
      ...cacheErrors,
    ];
    if (plan.shouldPull && !pull.completed && !yielded && !errors.length) {
      errors.push("Pull stopped without completing all pages.");
    }
    const ok = errors.length === 0;

    if (ok && !yielded) {
      // Filtered success does NOT mean a complete account-wide bootstrap.
      if (!filtered) {
        if (push.pushed > 0 || pull.pulled > 0) setLastSyncOkAt(Date.now());
        if (plan.shouldPull && pull.completed) {
          setBootstrapCompleted(true);
        }
      }
      setLastSyncError(null);
    } else if (yielded && !errors.length) {
      // An intentional yield is not a network failure or a complete sync.
      setLastSyncError(null);
    } else {
      setLastSyncError(errors.join("; "));
    }

    return {
      value: report({
        ok, pushed: push.pushed, pulled: pull.pulled, conflicts: push.conflicts,
        cacheUpdated: pull.cacheUpdated, errors, startedAt,
      }),
      yielded: yielded && ok,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isSessionGenerationCurrent(job.generation) && getAccountId() === accountId) setLastSyncError(message, accountId);
    return {
      value: report({ ok: false, startedAt, errors: [message] }),
      yielded: false,
    };
  } finally {
    clearInterval(heartbeat);
    releaseSyncLock(accountId, lockOwner);
  }
}

function assertAccountUnchanged(expectedAccountId: string, stage: string, generation: number): void {
  if (!isSessionGenerationCurrent(generation) || getAccountId() !== expectedAccountId) {
    throw new Error(`Account changed ${stage}; synchronization cancelled.`);
  }
}
