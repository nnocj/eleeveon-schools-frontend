import { getAccountId } from "./syncConfig";
import { getSessionGeneration, isSessionGenerationCurrent } from "../auth/sessionGeneration";

/** Application-level boundary for account-owned local-first records. Not a
 * substitute for server permissions or encryption of the browser database. */
export type LocalAccountScope = { accountId: string; generation: number; membershipId: string | null };
function selectedMembershipId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("activeMembershipId");
}
export function captureLocalAccountScope(): LocalAccountScope {
  const accountId = getAccountId();
  const generation = getSessionGeneration();
  if (!accountId || !isSessionGenerationCurrent(generation)) throw new Error("No active local workspace.");
  return { accountId, generation, membershipId: selectedMembershipId() };
}
export function localAccountScopeCurrent(scope: LocalAccountScope): boolean {
  return getAccountId() === scope.accountId && isSessionGenerationCurrent(scope.generation) && selectedMembershipId() === scope.membershipId;
}
export function assertLocalAccountScope(scope: LocalAccountScope): void {
  if (!localAccountScopeCurrent(scope)) throw new Error("The active account changed. Reopen the workspace before continuing.");
}
export function belongsToLocalAccount(row: unknown, accountId: string): boolean {
  return Boolean(accountId && row && typeof row === "object" && (row as { accountId?: unknown }).accountId === accountId);
}
export function assertLocalRecordAccount(row: unknown, accountId: string): void {
  if (!belongsToLocalAccount(row, accountId)) throw new Error("Local record has a missing or different account identity.");
}
export function assertImmutableLocalIdentity(existing: { id?: unknown; accountId?: unknown }, patch: { id?: unknown; accountId?: unknown }): void {
  if ((patch.id !== undefined && patch.id !== existing.id) ||
      (patch.accountId !== undefined && patch.accountId !== existing.accountId)) {
    throw new Error("A local update cannot change the record ID or owning account.");
  }
}
