/** Backend-owned, account-scoped platform-cache application. */

import { db } from "../db/db";
import {
  assertAccountId,
  type CachePullRecord,
  getDeviceId,
  getAccountId,
  type PlatformCacheResponse,
  setLastPlatformCacheAt,
  SYNC_ENDPOINTS,
} from "./syncConfig";
import { syncHttp } from "./syncHttp";
import { isBackendCacheTable } from "./syncTables";
import { getSessionGeneration, isSessionGenerationCurrent } from "../auth/sessionGeneration";
import { readAccountSyncStorage, writeAccountSyncStorage, SCOPED_SYNC_NAMES } from "./syncStorage";
import { choosePlatformCacheProfile, type PlatformCacheMarker, type PlatformCacheProfile, type PlatformCacheTrigger } from "./platformCachePolicy";

const RETRY_DELAY_MS = 5 * 60_000;
let lastFailure: { accountId: string; generation: number; until: number; errors: string[] } | null = null;
const emptyResult = (): PlatformCacheResult => ({ updated: 0, skipped: 0, errors: [], changedTables: [] });
const markerKey = (profile: PlatformCacheProfile) => profile === "core"
  ? SCOPED_SYNC_NAMES.PLATFORM_CACHE_CORE_V1 : SCOPED_SYNC_NAMES.PLATFORM_CACHE_FULL_V1;
function readMarker(accountId: string, profile: PlatformCacheProfile): PlatformCacheMarker | null {
  try {
    const marker = JSON.parse(readAccountSyncStorage(accountId, markerKey(profile)) || "null") as PlatformCacheMarker | null;
    return marker && Number.isFinite(marker.completedAt) && Number.isFinite(marker.checkpoint) && marker.checkpoint > 0 ? marker : null;
  } catch { return null; }
}
function assertCurrent(accountId: string, generation: number) {
  if (getAccountId() !== accountId || !isSessionGenerationCurrent(generation)) throw new Error("Session changed during platform-cache refresh.");
}


export type PlatformCacheResult = {
  updated: number;
  skipped: number;
  errors: string[];
  changedTables: string[];
};

const SENSITIVE_FIELDS = new Set([
  "passwordHash",
  "secret",
  "secretHash",
  "apiKey",
  "apiKeyHash",
  "token",
  "refreshToken",
  "accessToken",
  "privateKey",
  "licenseSecret",
]);

function sanitizeCacheValue(
  value: unknown,
  seen = new WeakSet<object>(),
): unknown {
  if (value == null) return value;
  if (["string", "number", "boolean"].includes(typeof value)) return value;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeCacheValue(item, seen));
  }
  if (typeof value !== "object") return undefined;
  if (seen.has(value as object)) return undefined;
  seen.add(value as object);

  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_FIELDS.has(key)) continue;
    const safe = sanitizeCacheValue(child, seen);
    if (safe !== undefined) output[key] = safe;
  }
  return output;
}

function normalizeCachePayload(
  record: CachePullRecord,
  activeAccountId: string,
) {
  const raw = sanitizeCacheValue(record.payload || {});
  const payload =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? { ...(raw as Record<string, unknown>) }
      : {};

  const id =
    record.id ??
    record.cloudId ??
    payload.id ??
    payload.accountId;

  if (id != null) payload.id = String(id);

  const recordAccountId =
    record.accountId ?? payload.accountId;

  if (
    recordAccountId != null &&
    String(recordAccountId) !== activeAccountId
  ) {
    throw new Error(
      `Rejected platform-cache record for another account (${String(recordAccountId)}).`,
    );
  }

  if (!payload.accountId) payload.accountId = activeAccountId;
  if (record.updatedAt != null && payload.updatedAt == null) {
    payload.updatedAt = Number(record.updatedAt);
  }

  return payload;
}

export async function applyPlatformCacheRecords(
  records: CachePullRecord[] = [],
): Promise<PlatformCacheResult> {
  const accountId = assertAccountId();
  const generation = getSessionGeneration();
  assertCurrent(accountId, generation);
  const errors: string[] = [];
  const changedTables = new Set<string>();
  let updated = 0;
  let skipped = 0;

  const accepted = records.filter(
    (record) =>
      Boolean(record?.tableName) &&
      isBackendCacheTable(record.tableName),
  );

  // Empty delta is a successful no-op; Dexie needs at least one transaction table.
  if (!accepted.length) return { ...emptyResult(), skipped: records.length };
  const transactionTables = [...new Set(accepted.map((record) => record.tableName))]
    .map((name) => db.tables.find((table) => table.name === name))
    .filter(Boolean) as typeof db.tables;
  if (!transactionTables.length) return { ...emptyResult(), errors: ["Platform-cache tables are missing from Dexie."] };

  await db.transaction(
    "rw",
    transactionTables,
    async () => {
      for (const record of records) {
        // Throw outside per-record recovery so a session switch aborts the transaction.
        assertCurrent(accountId, generation);
        try {
          if (!record?.tableName || !isBackendCacheTable(record.tableName)) {
            skipped += 1;
            continue;
          }

          const table = db.tables.find(
            (candidate) => candidate.name === record.tableName,
          );

          if (!table) {
            skipped += 1;
            errors.push(`${record.tableName}: registered cache table is missing from Dexie.`);
            continue;
          }

          const payload = normalizeCachePayload(record, accountId);
          const id = payload.id;

          if (!id) {
            skipped += 1;
            errors.push(`${record.tableName}: cache record has no stable id.`);
            continue;
          }

          if (record.isDeleted) {
            await table.delete(id as string);
          } else {
            await table.put(payload);
          }

          updated += 1;
          changedTables.add(record.tableName);
        } catch (error) {
          errors.push(
            `${record?.tableName || "unknown"}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
      assertCurrent(accountId, generation);
    },
  );

  return {
    updated,
    skipped,
    errors,
    changedTables: [...changedTables],
  };
}

function responseRecords(response: PlatformCacheResponse) {
  return [
    ...(response.records || []),
    ...(response.cacheRecords || []),
    ...(response.platformRecords || []),
  ];
}

async function applyRefreshResponse(
  response: PlatformCacheResponse,
  profile: PlatformCacheProfile,
  accountId: string,
  generation: number,
): Promise<PlatformCacheResult> {
  assertCurrent(accountId, generation);
  // Reject protocol/session errors before writing anything. A partial response
  // from a valid protocol may apply successful tables, but never advance a marker.
  if (response.profile !== profile) return { ...emptyResult(), errors: ["Platform-cache protocol mismatch. Deploy the Phase A backend first."] };
  const checkpoint = Number(response.checkpoint);
  if (!Number.isFinite(checkpoint) || checkpoint <= 0) return { ...emptyResult(), errors: ["Platform-cache checkpoint is missing."] };
  if (!Array.isArray(response.records) && !Array.isArray(response.cacheRecords) && !Array.isArray(response.platformRecords)) {
    return { ...emptyResult(), errors: ["Platform-cache records are missing."] };
  }
  const result = await applyPlatformCacheRecords(responseRecords(response));
  assertCurrent(accountId, generation);
  if (response.ok === false) result.errors.push("Platform-cache request was incomplete.");
  for (const table of response.unavailableTables || []) result.errors.push(`${table}: platform cache unavailable.`);
  if (!result.errors.length) {
    const marker = JSON.stringify({ completedAt: Date.now(), checkpoint });
    writeAccountSyncStorage(accountId, markerKey(profile), marker);
    if (profile === "full") {
      writeAccountSyncStorage(accountId, markerKey("core"), marker);
      setLastPlatformCacheAt(checkpoint, accountId);
    }
  }
  return result;
}

export async function refreshPlatformCache(options?: {
  silent?: boolean;
  trigger?: PlatformCacheTrigger;
}): Promise<PlatformCacheResult> {
  try {
    const accountId = assertAccountId();
    const generation = getSessionGeneration();
    assertCurrent(accountId, generation);
    const core = readMarker(accountId, "core");
    const full = readMarker(accountId, "full");
    const profile = choosePlatformCacheProfile({ core, full, now: Date.now(), trigger: options?.trigger || "routine" });
    if (!profile) return emptyResult();
    if ((options?.trigger || "routine") === "routine" && lastFailure?.accountId === accountId &&
        lastFailure.generation === generation && Date.now() < lastFailure.until) {
      return { ...emptyResult(), errors: lastFailure.errors };
    }
    try {
      const response = await syncHttp<PlatformCacheResponse>(SYNC_ENDPOINTS.PLATFORM_CACHE, {
        method: "POST",
        body: { accountId, deviceId: getDeviceId(), profile,
          ...(profile === "core" && core ? { since: core.checkpoint } : {}) },
      });
      const result = await applyRefreshResponse(response, profile, accountId, generation);
      lastFailure = result.errors.length ? { accountId, generation, until: Date.now() + RETRY_DELAY_MS, errors: result.errors } : null;
      return result;
    } catch (error) {
      lastFailure = { accountId, generation, until: Date.now() + RETRY_DELAY_MS, errors: [error instanceof Error ? error.message : String(error)] };
      throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!options?.silent) console.warn("[platform-cache] refresh failed", message);
    return { ...emptyResult(), errors: [message] };
  }
}

// Preserve explicit full restoration. Bootstrap wraps its cache in platformCache.
export async function bootstrapAccountContext(options?: { silent?: boolean }): Promise<PlatformCacheResult> {
  try {
    const accountId = assertAccountId();
    const generation = getSessionGeneration();
    const response = await syncHttp<PlatformCacheResponse>(SYNC_ENDPOINTS.BOOTSTRAP, {
      method: "POST", body: { accountId, deviceId: getDeviceId(), profile: "full" },
    });
    return await applyRefreshResponse(response.platformCache || response, "full", accountId, generation);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!options?.silent) console.warn("[platform-cache] bootstrap failed", message);
    return { ...emptyResult(), errors: [message] };
  }
}
