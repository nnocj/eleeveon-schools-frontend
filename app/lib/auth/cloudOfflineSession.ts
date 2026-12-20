/** Cloud-only offline authorization. Signed grants are not API bearer tokens.
 * The persisted bundle is untrusted; each token is verified on every restoration.
 * The installation/session binding is browser-profile scoped, not hardware-backed.
 */
import { apiClient } from '../api/apiClient';
import { browserInstallationId } from '../independent/browserLicense';
import { getAccountId } from '../sync/syncConfig';
import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from './sessionGeneration';
import { trustedOfflineGrantKeys } from './trustedOfflineGrantKeys';
import { verifyOfflineGrant, type OfflineGrant, type OfflineGrantBinding } from './verifyOfflineGrant';
import type { UserMembership } from './roleRedirect';

const KEY = 'eleeveon_cloud_offline_grants_v1';
type Identity = { id: string; accountId: string; permissionsRevision?: string };
type Bundle = { generation: number; grants: string[] };
let epoch = 0;
let pending: { key: string; promise: Promise<void> } | null = null;

function binding(user: Identity, generation: number): OfflineGrantBinding {
  return { userId: user.id, accountId: user.accountId, licenseId: `cloud:${user.accountId}`,
    installationId: `${browserInstallationId()}:${generation}` };
}
function current(user: Identity, generation: number): boolean {
  return isSessionGenerationCurrent(generation) && getAccountId() === user.accountId;
}
export function forgetCloudOfflineSession(): void {
  epoch++;
  pending = null;
  if (typeof window !== 'undefined') localStorage.removeItem(KEY);
}
async function verifyBundle(tokens: unknown, expected: OfflineGrantBinding, keys: Record<string, JsonWebKey>): Promise<OfflineGrant[]> {
  if (!Array.isArray(tokens) || !tokens.length || tokens.some(token => typeof token !== 'string')) throw Error('Missing Cloud grants');
  const grants = await Promise.all(tokens.map(token => verifyOfflineGrant(token, expected, keys)));
  if (grants.some(grant => grant.edition !== 'cloud') || new Set(grants.map(grant => grant.membershipId)).size !== grants.length) {
    throw Error('Invalid Cloud membership bundle');
  }
  return grants;
}

/** Pure projection: no cached roles or unsigned scope are used as authorization. */
export function cloudMembershipsFromVerifiedGrants(grants: readonly OfflineGrant[]): UserMembership[] {
  return grants.map(grant => {
    if (grant.edition !== 'cloud') throw Error('Cloud grant required');
    return { id: grant.membershipId, accountId: grant.accountId,
      role: grant.role === 'owner' ? 'super_admin' : grant.role, schoolId: grant.schoolId,
      branchId: grant.branchId, schoolBranchId: grant.branchId, teacherId: grant.teacherId,
      active: true, status: 'active' };
  });
}

export async function restoreCloudOfflineSession(user: Identity): Promise<{ memberships: UserMembership[]; expiresAt: number } | null> {
  if (typeof window === 'undefined' || !user.id || !user.accountId) return null;
  const generation = getSessionGeneration();
  if (!current(user, generation)) return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const bundle = JSON.parse(raw) as Bundle;
    if (bundle.generation !== generation) return null;
    const grants = await verifyBundle(bundle.grants, binding(user, generation), await trustedOfflineGrantKeys());
    if (!current(user, generation) || localStorage.getItem(KEY) !== raw) return null;
    return { memberships: cloudMembershipsFromVerifiedGrants(grants), expiresAt: Math.min(...grants.map(grant => Date.parse(grant.expiresAt!))) };
  } catch { return null; }
}

/** Called only after /auth/me succeeds. Never block online portal entry on enrollment.
 * A new bundle replaces the prior bundle atomically, including removed memberships.
 */
export function refreshCloudOfflineSession(user: Identity, maintenance = false): Promise<void> {
  const generation = getSessionGeneration();
  if (!current(user, generation) || !navigator.onLine) return Promise.resolve();
  const key = JSON.stringify([user.id, user.accountId, generation]);
  if (pending?.key === key) return pending.promise;
  const requestEpoch = epoch;
  const stillCurrent = () => requestEpoch === epoch && current(user, generation);
  const controller = new AbortController();
  const unregister = registerSessionAbortController(controller);
  const promise = (async () => {
    const keys = await trustedOfflineGrantKeys();
    if (!Object.keys(keys).length) throw Error('Cloud offline authorization signing key is not configured');
    if (!stillCurrent()) return;
    const expected = binding(user, generation);
    // Only reuse a verified grant after an unchanged online profile. An actual
    // authorization change, or an approaching deadline still contacts the server.
    if (maintenance && user.permissionsRevision) {
      try {
        const raw = localStorage.getItem(KEY);
        const bundle = raw ? JSON.parse(raw) as Bundle : null;
        if (bundle?.generation === generation) {
          const existing = await verifyBundle(bundle.grants, expected, keys);
          if (stillCurrent() && localStorage.getItem(KEY) === raw && existing.every(g =>
            g.permissionsRevision === user.permissionsRevision &&
            Date.now() - Date.parse(g.issuedAt) < 60 * 60_000 &&
            Date.parse(g.expiresAt!) > Date.now() + 30 * 60_000)) return;
        }
      } catch { /* Invalid or unavailable bundles require enrollment. */ }
      if (!stillCurrent()) return;
    }
    try {
      const response = await apiClient<{grants: string[]; keyId: string}>('/auth/cloud-offline-grants', {
        method: 'POST', body: {installationId: expected.installationId}, signal: controller.signal,
      });
      if (!keys[response.keyId]) throw Error('Untrusted Cloud grant issuer');
      await verifyBundle(response.grants, expected, keys);
      if (!stillCurrent()) return;
      localStorage.setItem(KEY, JSON.stringify({generation, grants: response.grants} satisfies Bundle));
    } catch (error) {
      const status = Number((error as {status?: number})?.status);
      if (stillCurrent() && (status === 401 || status === 403)) forgetCloudOfflineSession();
      throw error;
    }
  })().finally(() => { unregister(); if (pending?.promise === promise) pending = null; });
  pending = {key, promise};
  return promise;
}
