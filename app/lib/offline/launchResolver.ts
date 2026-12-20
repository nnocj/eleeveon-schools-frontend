/** Local launch resolution. Stored preferences are NEVER a grant of access. */
import { collectUserMemberships, getPortalPathByRole, normalizeMemberships, type UserMembership } from "../auth/roleRedirect";
import { getStoredActiveMembership } from "../auth/activeMembership";

export type LaunchCandidate = { accountId: string; membership: UserMembership; route: string };
const clean = (value: unknown) => String(value ?? "").trim();
const identity = (m: UserMembership) => clean(m.id) || `${m.role}-${m.schoolId ?? "account"}-${m.branchId ?? "root"}-${m.teacherId ?? m.studentId ?? m.parentId ?? "portal"}`;
function usable(m: UserMembership) {
  const status = clean(m.status).toLowerCase();
  return !(m.active === false || m.isActive === false || m.disabled === true || m.isDeleted === true ||
    ["disabled", "inactive", "suspended", "blocked", "deleted"].includes(status) ||
    (m.role === "teacher" && !m.teacherId) || (m.role === "student" && !m.studentId) ||
    (m.role === "parent" && !m.parentId));
}
const INDEPENDENT_HINT = "eleeveon_last_independent_launch_v1";
/** Called after the dedicated Independent host verifies its license AND grant. */
export function rememberIndependentLaunch(args: {userId: string; accountId: string; licenseId: string}) {
  try {
    if (window.location.pathname !== "/independent/workspace") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("renewable") || params.has("activate")) return;
    const selector = params.get("license");
    if (selector && selector !== args.licenseId) return;
    localStorage.setItem(INDEPENDENT_HINT, JSON.stringify({...args, selector}));
  } catch { /* navigation hint only */ }
}
function independentRoute(user: unknown, accountId: string): string | null {
  try {
    const verified = user as {id?: string; offlineGrantEdition?: string; offlineGrantLicenseId?: string};
    if (verified.offlineGrantEdition !== "independent" || !verified.offlineGrantLicenseId) return null;
    const hint = JSON.parse(localStorage.getItem(INDEPENDENT_HINT) || "null");
    if (!hint || hint.userId !== verified.id || hint.accountId !== accountId ||
        hint.licenseId !== verified.offlineGrantLicenseId ||
        (hint.selector !== null && (hint.selector !== hint.licenseId || !/^[a-zA-Z0-9_-]{1,128}$/.test(hint.selector)))) return null;
    return "/independent/workspace" + (hint.selector ? "?license=" + encodeURIComponent(hint.selector) : "");
  } catch { return null; }
}
/** Use only after AccountProvider has authenticated the current online or
 * signature-verified local session. The preference merely selects a role. */
export function resolveSavedLaunch(args: {
  accountId: string | null | undefined; user: unknown; account: unknown; verifiedOffline?: boolean;
}): LaunchCandidate | null {
  if (typeof window === "undefined") return null;
  const accountId = clean(args.accountId);
  if (!accountId) return null;
  const byId = new Map<string, UserMembership>();
  for (const m of normalizeMemberships(collectUserMemberships(args.user))) {
    if (!usable(m) || !m.id || (args.verifiedOffline ? clean(m.accountId) !== accountId :
      (clean(m.accountId) && clean(m.accountId) !== accountId))) continue;
    byId.set(identity(m), {...m, accountId});
  }
  const authorized = [...byId.values()];
  const hints: {membership?: UserMembership; membershipId?: string}[] = [];
  try {
    const raw = localStorage.getItem("eleeveon_open_workspace");
    if (raw) hints.push(JSON.parse(raw));
  } catch {}
  const stored = getStoredActiveMembership();
  if (stored) hints.push({membership: stored, membershipId: identity(stored)});
  let chosen: UserMembership | undefined;
  for (const hint of hints) {
    const m = hint?.membership;
    if (!m || !hint.membershipId || (m.accountId && clean(m.accountId) !== accountId)) continue;
    chosen = authorized.find(candidate => identity(candidate) === clean(hint.membershipId) &&
      candidate.role === m.role && (["schoolId","branchId","teacherId","studentId","parentId"] as const)
        .every(key => clean(candidate[key]) === clean(m[key])));
    if (chosen) break;
  }
  // A sole signed/online membership is unambiguous; never guess between roles.
  chosen ??= authorized.length === 1 ? authorized[0] : undefined;
  if (!chosen) return null;
  const route = independentRoute(args.user, accountId) || getPortalPathByRole(chosen.role);
  return route === "/login" ? null : {accountId, membership: chosen, route};
}
