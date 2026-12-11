/** Stage 4: account-scoped, advisory client student-capacity check.
 * Only the backend can ultimately enforce quotas across devices.
 */
import { db } from "../db/db";
import { readEntitlementCache } from "../subscription/entitlementCache";
import { hasStoredBrowserLicenseForAccount, listVerifiedBrowserLicenses } from "../independent/browserLicense";
import { readCachedSyncPolicy } from "../sync/syncPolicyCache";
import { isIndependentPwaRoute } from "../independent/runtimeMode";

export interface StudentCapacity {
  accountId: string;
  usedLocal: number;
  usedServer: number | null;
  effectiveUsed: number;
  limit: number | null;
  remaining: number | null;
  verified: boolean;
  reason: string;
  independentAuthorizationRequired?: boolean;
  source?: "independent-certificate";
}

export async function readStudentCapacity(accountId: string): Promise<StudentCapacity> {
  if (!accountId) throw new Error("An account is required to check capacity.");
  const students = await db.students.where("accountId").equals(accountId).toArray();
  const active = students.filter((row: any) => row.accountId === accountId && !row.isDeleted);
  const usedLocal = new Set(active.map((row: any) => String(row.id || "")).filter(Boolean)).size;
  const cached = readEntitlementCache(accountId);
  // A signed Independent certificate is valid beyond the short-lived UI cache.
  // The active portal still performs its own membership authorization checks.
  const policy = readCachedSyncPolicy(accountId);
  const connected = cached?.value?.snapshot?.deploymentMode === "connected" || policy?.mode === "full";
  const independentHint = !connected && (cached?.value?.snapshot?.deploymentMode === "offline" || policy?.mode === "offline" || isIndependentPwaRoute() || hasStoredBrowserLicenseForAccount(accountId));
  let matches: Awaited<ReturnType<typeof listVerifiedBrowserLicenses>> = [];
  // An explicitly connected account must not inherit old Independent rights.
  if (!connected && independentHint) {
    try { matches = (await listVerifiedBrowserLicenses(accountId)).filter(x => x.claims.accountId === accountId); }
    catch { /* For a known Independent workspace, fail closed below. */ }
  }
  if (matches.length === 1) {
    const limit = matches[0].claims.limits.students;
    return {accountId, usedLocal, usedServer:null, effectiveUsed:usedLocal, limit,
      remaining:limit === null ? null : Math.max(0, limit-usedLocal), verified:true, source:"independent-certificate",
      reason:limit === null ? "No student ceiling in the verified Independent license." : "Capacity from the verified Independent license and local records."};
  }
  if (independentHint || matches.length > 1) {
    return {accountId, usedLocal, usedServer:null, effectiveUsed:usedLocal, limit:null, remaining:null, verified:false,
      independentAuthorizationRequired:true, reason:"Verify the current Independent license before adding students."};
  }
  const now = Date.now();
  const snapshot = cached?.value?.snapshot;
  const matching = snapshot?.accountId === accountId;
  const status = String(snapshot?.status || "").toLowerCase();
  const validUntil = snapshot?.validUntil ? Date.parse(snapshot.validUntil) : null;
  const graceEnds = snapshot?.graceEndsAt ? Date.parse(snapshot.graceEndsAt) : null;
  const inDate = (validUntil === null || (!Number.isNaN(validUntil) && validUntil > now)) ||
    (status === "grace" && graceEnds !== null && !Number.isNaN(graceEnds) && graceEnds > now);
  const verified = Boolean(cached && matching && cached.expiresAt > now && inDate &&
    ["active", "trial", "grace"].includes(status));
  const raw = snapshot?.limits?.students;
  const limit = verified && typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : null;
  const remoteRaw = cached?.value?.usage?.students;
  const usedServer = verified && typeof remoteRaw === "number" && Number.isFinite(remoteRaw) && remoteRaw >= 0
    ? Math.floor(remoteRaw) : null;
  // Conservative preview: the server snapshot may not yet include local pending additions.
  const effectiveUsed = Math.max(usedLocal, usedServer ?? 0);
  const remaining = limit === null ? null : Math.max(0, limit - effectiveUsed);
  return {
    accountId, usedLocal, usedServer, effectiveUsed, limit, remaining, verified,
    reason: !verified ? "Capacity not verified: reconnect and refresh the entitlement. The server will decide on sync."
      : limit === null ? "No student ceiling configured for this account."
      : `${remaining} student place(s) available based on the latest cached entitlement and local records.`,
  };
}

export async function assertLocalStudentCapacity(accountId: string, extra = 1): Promise<StudentCapacity> {
  if (!Number.isSafeInteger(extra) || extra < 1) throw new Error("Invalid additional student count.");
  const capacity = await readStudentCapacity(accountId);
  if (capacity.independentAuthorizationRequired) throw new Error(capacity.reason);
  // Never treat missing or stale cache as proof of entitlement. Offline data may still be
  // saved provisionally; the backend checks authorization and quota when it syncs.
  if (capacity.verified && capacity.limit !== null && capacity.effectiveUsed + extra > capacity.limit) {
    throw new Error(`Student limit of ${capacity.limit} reached. ${capacity.effectiveUsed} students are recorded. Update existing students or choose a larger package.`);
  }
  return capacity;
}
