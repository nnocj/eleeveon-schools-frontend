"use client";

/**
 * app/context/account-context.tsx
 * ---------------------------------------------------------
 * ELEEVEON ACCOUNT CONTEXT
 * ---------------------------------------------------------
 *
 * Drop-in replacement.
 *
 * Why this version exists:
 * - Login may receive the correct memberships, but after a full page reload
 *   /auth/me can sometimes return a user payload without memberships.
 * - If AccountProvider replaces the user with that thinner payload, the
 *   select-role page sees no memberships and shows "No role membership found".
 * - This context now keeps a small membership backup in localStorage/sessionStorage
 *   and merges it back when /auth/me is missing memberships.
 *
 * Important behavior:
 * - Token/account restoration stays backward-compatible.
 * - Active membership is still cleared only on logout/auth failure.
 * - Account id is still stored for sync.
 * - Membership aliases are preserved exactly as provided so select-role and
 *   RolePortalShell can normalize studentId/teacherId/parentId.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { apiClient, clearAuthToken, getAuthToken, getApiBaseUrl } from "../lib/api/apiClient";
import {
  clearAccountId,
  getAccountId,
  setAccountId,
} from "../lib/sync/syncConfig";
import { clearStoredActiveMembership, getStoredActiveMembership } from "../lib/auth/activeMembership";
import { browserSessionDeadline, accessTokenNeedsRenewal } from "../lib/auth/sharedAccessToken";
import { renewBrowserSession } from "../lib/auth/renewAccessToken";
import { performAtomicLogout, subscribeToAtomicLogout } from "../lib/auth/logout";
import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from "../lib/auth/sessionGeneration";
import { forgetCloudOfflineSession, refreshCloudOfflineSession, restoreCloudOfflineSession } from "../lib/auth/cloudOfflineSession";
import { canUseProvisionalOfflineProfile } from "../lib/auth/startupOfflineMembership";
import { trustedOfflineGrantKeys } from "../lib/auth/trustedOfflineGrantKeys";
import { restoreIndependentStartupAuthorization } from "../lib/auth/restoreIndependentStartupAuthorization";
import { AccountSubscriptionDTO } from "../lib/billing/subscriptionAccess";
import {
  collectUserMemberships,
  normalizeMemberships,
  type UserMembership,
} from "../lib/auth/roleRedirect";

export type AccountUser = {
  id: string;
  accountId: string;
  fullName?: string;
  name?: string;
  email: string;
  role: string;

  /**
   * Normalized active memberships available to the UI.
   * This may come from /auth/me directly or from the local fallback backup.
   */
  memberships?: UserMembership[];

  /**
   * Allow backend aliases without breaking older auth payloads.
   */
  userMemberships?: UserMembership[];
  accountMemberships?: UserMembership[];
  schoolMemberships?: UserMembership[];
  roleMemberships?: UserMembership[];
  membership?: UserMembership | UserMembership[];
  [key: string]: any;
};

export type AccountInfo = {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  country?: string | null;
  currency?: string | null;
  status?: string;
  metadata?: any;
  subscription?: AccountSubscriptionDTO | null;

  /**
   * Optional membership aliases from backend/account payloads.
   */
  memberships?: UserMembership[];
  userMemberships?: UserMembership[];
  accountMemberships?: UserMembership[];
  schoolMemberships?: UserMembership[];
  roleMemberships?: UserMembership[];
  membership?: UserMembership | UserMembership[];
  [key: string]: any;
};

export type RefreshAccountOptions = {
  background?: boolean;
  reason?: "startup" | "sync" | "focus" | "membership-change" | "manual" | "session-maintenance";
};

type AccountContextType = {
  user: AccountUser | null;
  account: AccountInfo | null;
  subscription: AccountSubscriptionDTO | null;
  accountId: string | null;

  /** Initial cached/session restoration only. */
  loading: boolean;
  restoring: boolean;

  /** Non-blocking /auth/me verification. */
  verifying: boolean;
  sessionVerified: boolean;
  offline: boolean;
  offlineDeployment?: "cloud" | "independent";

  authenticated: boolean;
  refreshAccount: (options?: RefreshAccountOptions) => Promise<void>;
  logout: () => Promise<void>;
};

const AccountContext = createContext<AccountContextType | undefined>(undefined);

/** Trusted signing keys must be bundled at build time, never fetched from the grant itself. */
/** Return ONLY the identity and membership authorized by a verified signed grant. */
async function verifiedIndependentOfflineUser(user: AccountUser | null, accountId: string | null): Promise<AccountUser | null> {
  if (!user?.id || !accountId || user.accountId !== accountId) return null;
  const keys = await trustedOfflineGrantKeys();
  if (!Object.keys(keys).length) return null;
  try {
    const grant = await restoreIndependentStartupAuthorization({
      expectedUserId: user.id, expectedAccountId: accountId, trustedSigningKeys: keys,
    });
    if (!grant) return null;
    // The signed grant, rather than a possibly stale/missing cached membership,
    // supplies the exact identity and scope. No unsigned membership can add access.
    const authorizedMembership: UserMembership = {
      id: grant.membershipId, accountId: grant.accountId,
      role: grant.role === "owner" ? "super_admin" : grant.role,
      schoolId: grant.schoolId, branchId: grant.branchId,
      schoolBranchId: grant.branchId, teacherId: grant.teacherId, active: true,
    };
    return {
      id: user.id, accountId, email: user.email, fullName: user.fullName, name: user.name,
      profilePhoto: typeof user.profilePhoto === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(user.profilePhoto) ? user.profilePhoto : null,
      role: authorizedMembership.role, offlineGrantEdition: "independent",
      offlineGrantLicenseId: grant.licenseId,
      offlineGrantExpiresAt: grant.expiresAt ? Date.parse(grant.expiresAt) : undefined,
      memberships: [authorizedMembership],
    };
  } catch { return null; }
}
/** Cloud and Independent grants are verified independently; neither can authorize the other. */
async function verifiedOfflineUser(user: AccountUser | null, accountId: string | null): Promise<AccountUser | null> {
  if (!user?.id || !accountId || user.accountId !== accountId || getAccountId() !== accountId) return null;
  const cloud = await restoreCloudOfflineSession(user);
  if (cloud) return {
    id: user.id, accountId, email: user.email, fullName: user.fullName, name: user.name,
      profilePhoto: typeof user.profilePhoto === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(user.profilePhoto) ? user.profilePhoto : null,
    role: (cloud.memberships.find(m => m.id === getStoredActiveMembership()?.id) || cloud.memberships[0]).role,
    memberships: cloud.memberships,
    offlineGrantEdition: "cloud", offlineGrantExpiresAt: cloud.expiresAt,
  };
  return verifiedIndependentOfflineUser(user, accountId);
}
function offlineAccountInfo(accountId: string): AccountInfo {
  const cached = readStoredAccountInfo();
  // Cached account metadata may describe the account, never add memberships or roles.
  if (cached?.id !== accountId) return {id: accountId, name: "School account"};
  const {id, name, email, phone, country, currency, status, subscription} = cached;
  return {id, name, email, phone, country, currency, status, subscription};
}
const STORED_USER_MEMBERSHIPS_KEY = "eleeveon_user_memberships";
// This is a UX fallback, not cryptographic proof of offline authorization.
// Bind cached identity to the previously verified account/user without a time-based offline cutoff.
const OFFLINE_SESSION_META_KEY = "eleeveon_offline_session_meta_v1";
type OfflineSessionMeta = { userId: string; accountId: string; verifiedAt: number };
function writeOfflineSessionMeta(user: AccountUser, accountId: string) {
  writeJson(OFFLINE_SESSION_META_KEY, { userId: user.id, accountId, verifiedAt: Date.now() });
}
function cachedSessionEligible(user: AccountUser | null, accountId: string | null): boolean {
  if (!user?.id || !accountId || !getAuthToken()) return false;
  const meta = readJson<OfflineSessionMeta>(OFFLINE_SESSION_META_KEY);
  return Boolean(meta && meta.userId === user.id && meta.accountId === accountId &&
    Number.isFinite(meta.verifiedAt));
}
const STORED_ACCOUNT_USER_KEY = "eleeveon_account_user";
const STORED_ACCOUNT_INFO_KEY = "eleeveon_account_info";

// Login-page compatibility keys. Both generations are read and written.
const AUTH_USER_KEY = "eleeveon_auth_user";
const AUTH_ACCOUNT_KEY = "eleeveon_auth_account";

function safeGetStorage(key: string): string | null {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore localStorage failures.
  }

  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore sessionStorage failures.
  }
}

function safeRemoveStorage(key: string) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore localStorage failures.
  }

  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore sessionStorage failures.
  }
}

function readJson<T>(key: string): T | null {
  const raw = safeGetStorage(key);
  if (!raw) return null;

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    safeSetStorage(key, JSON.stringify(value));
  } catch {
    // Ignore serialization/storage failures.
  }
}

function clearStoredAccountSessionCache() {
  safeRemoveStorage(OFFLINE_SESSION_META_KEY);
  safeRemoveStorage(STORED_USER_MEMBERSHIPS_KEY);
  safeRemoveStorage(STORED_ACCOUNT_USER_KEY);
  safeRemoveStorage(STORED_ACCOUNT_INFO_KEY);
  safeRemoveStorage(AUTH_USER_KEY);
  safeRemoveStorage(AUTH_ACCOUNT_KEY);
  safeRemoveStorage("user");
  safeRemoveStorage("account");
}

function clearLocalInstitutionContext() {
  clearStoredActiveMembership();
  safeRemoveStorage("activeSchoolId");
  safeRemoveStorage("activeBranchId");
  safeRemoveStorage("activeRole");
  safeRemoveStorage("activeTeacherId");
  safeRemoveStorage("activeStudentId");
  safeRemoveStorage("activeParentId");
  safeRemoveStorage("activeMembershipId");
}

function normalizeAccountInfo(
  value?: AccountInfo | null,
  fallbackId?: string | null
): AccountInfo | null {
  if (value?.id) return value;
  if (!fallbackId) return null;

  return {
    id: fallbackId,
    name: "Eleeveon Account",
    status: "active",
  };
}

function membershipIdentity(membership: UserMembership) {
  return String(
    membership.id ??
      `${membership.role}-${membership.schoolId ?? "account"}-${
        membership.branchId ?? membership.schoolBranchId ?? "root"
      }-${
        membership.teacherId ??
        membership.studentId ??
        membership.parentId ??
        "profile"
      }`
  );
}

function uniqueMemberships(memberships: UserMembership[]) {
  const unique = new Map<string, UserMembership>();

  memberships.forEach((membership) => {
    if (!membership) return;
    if (membership.active === false) return;
    if (membership.isActive === false) return;
    if (membership.disabled === true) return;
    if (membership.isDeleted === true) return;

    unique.set(membershipIdentity(membership), membership);
  });

  return [...unique.values()];
}

function readStoredMemberships() {
  return normalizeMemberships(readJson<UserMembership[]>(STORED_USER_MEMBERSHIPS_KEY) || []);
}

function saveMembershipBackup(user?: any, account?: any) {
  const memberships = uniqueMemberships([
    ...collectUserMemberships(user),
    ...collectUserMemberships(account),
  ]);

  if (memberships.length) {
    writeJson(STORED_USER_MEMBERSHIPS_KEY, memberships);
  }

  return memberships;
}

function mergeUserWithMembershipFallback(args: {
  incomingUser: AccountUser;
  incomingAccount?: AccountInfo | null;
}) {
  // Online /auth/me is authoritative; offline authorization is verified separately.
  const memberships = uniqueMemberships(collectUserMemberships(args.incomingUser))
    .filter(membership => membership.id && (!membership.accountId || membership.accountId === args.incomingUser.accountId));

  if (memberships.length) {
    writeJson(STORED_USER_MEMBERSHIPS_KEY, memberships);
  }

  const nextUser: AccountUser = {
    ...args.incomingUser,
    memberships,
  };

  writeJson(STORED_ACCOUNT_USER_KEY, nextUser);
  writeJson(AUTH_USER_KEY, nextUser);
  writeJson("user", nextUser);

  if (args.incomingAccount) {
    writeJson(STORED_ACCOUNT_INFO_KEY, args.incomingAccount);
    writeJson(AUTH_ACCOUNT_KEY, args.incomingAccount);
    writeJson("account", args.incomingAccount);
  }

  return nextUser;
}

function readStoredUserWithFallback(storedAccountId?: string | null) {
  const storedUser =
    readJson<AccountUser>(STORED_ACCOUNT_USER_KEY) ||
    readJson<AccountUser>(AUTH_USER_KEY) ||
    readJson<AccountUser>("user");

  const memberships = storedUser?.id &&
    cachedSessionEligible(storedUser, storedUser.accountId || storedAccountId || null)
    ? readStoredMemberships() : [];

  if (!storedUser && !memberships.length) return null;

  return {
    ...(storedUser || {
      id: "",
      accountId: storedAccountId || "",
      email: "",
      role: "",
    }),
    accountId: storedUser?.accountId || storedAccountId || "",
    memberships,
  } as AccountUser;
}

function readStoredAccountInfo() {
  return (
    readJson<AccountInfo>(STORED_ACCOUNT_INFO_KEY) ||
    readJson<AccountInfo>(AUTH_ACCOUNT_KEY) ||
    readJson<AccountInfo>("account")
  );
}

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const initialAccountId = getAccountId();
  const initialUser = readStoredUserWithFallback(initialAccountId);
  const initialAccount = normalizeAccountInfo(
    readStoredAccountInfo(),
    initialUser?.accountId || initialAccountId,
  );
  const hasInitialCachedSession = false; // Cached identity is never an authorization boundary.

  const [user, setUser] = useState<AccountUser | null>(hasInitialCachedSession ? initialUser : null);
  const [account, setAccount] = useState<AccountInfo | null>(initialAccount);
  const [fallbackAccountId, setFallbackAccountId] = useState<string | null>(
    initialUser?.accountId || initialAccountId || null,
  );
  const [restoring, setRestoring] = useState(!hasInitialCachedSession);
  const [verifying, setVerifying] = useState(false);
  const [sessionVerified, setSessionVerified] = useState(false);
  const [offline, setOffline] = useState(false);
  const refreshSequence = useRef(0);

  const refreshAccount = useCallback(async (
    options: RefreshAccountOptions = {},
  ) => {
    const background = options.background === true;
    const generation = getSessionGeneration();
    const sequence = ++refreshSequence.current;
    const current = () => sequence === refreshSequence.current && isSessionGenerationCurrent(generation);
    const controller = new AbortController();
    const unregister = registerSessionAbortController(controller);

    if (background) setVerifying(true);
    else setRestoring(true);

    try {
      if (!current()) { setUser(null); setAccount(null); setFallbackAccountId(null); setRestoring(false); setVerifying(false); return; }
      let token = getAuthToken();
      let renewedProfile: { user: AccountUser; account: AccountInfo } | undefined;
      const storedAccountId = getAccountId();
      const deadline = browserSessionDeadline(token);
      if (deadline !== null && deadline <= Date.now()) {
        // A fixed calendar deadline also applies while an online portal stays open.
        void performAtomicLogout();
        return;
      }
      // Launch against a valid signed local lease first, even on a Wi-Fi
      // connection with no internet or while Render is waking up. The online
      // profile/renewal continues without keeping the portal behind a spinner.
      const knownOffline = typeof navigator !== "undefined" && navigator.onLine === false;
      const explicitLoginIntent = typeof window !== "undefined" && window.location.pathname === "/login" &&
        ["commercialCheckout", "renewableCheckout", "independentPlanId"].some(key => new URLSearchParams(window.location.search).has(key));
      if ((options.reason === "startup" && !explicitLoginIntent) || knownOffline) {
        const authorized = await verifiedOfflineUser(readStoredUserWithFallback(storedAccountId), storedAccountId);
        if (!current()) return;
        // A valid offline lease may only contain Owner, Branch Admin or Teacher.
        // On a connected navigation, do not temporarily replace an explicitly
        // selected Accountant (or other online-only role) with that smaller
        // list: the destination guard would reject it before /auth/me returns.
        // Actual offline operation and signed grants remain unchanged.
        const useProvisional = authorized && (knownOffline || canUseProvisionalOfflineProfile({
          pathname: typeof window !== "undefined" ? window.location.pathname : "/",
          accountId: authorized.accountId,
          selected: getStoredActiveMembership(),
          signedMemberships: authorized.memberships ?? [],
        }));
        if (authorized && useProvisional) {
          setUser(authorized);
          setAccount(offlineAccountInfo(authorized.accountId));
          setFallbackAccountId(authorized.accountId);
          setSessionVerified(false);
          setOffline(true);
          setRestoring(false);
          if (!knownOffline) setVerifying(true);
        }
        if (knownOffline) {
          if (!authorized) {
            setUser(null);
            setSessionVerified(false);
            setOffline(true);
          }
          return;
        }
      }
      if (typeof navigator !== "undefined" && navigator.onLine &&
          (token || readStoredUserWithFallback(storedAccountId)) && accessTokenNeedsRenewal(token)) {
        const renewed = await renewBrowserSession(getApiBaseUrl(), token);
        if (!current()) return;
        if (!renewed) throw Object.assign(new Error("Browser session expired or revoked"), { status: 401 });
        token = renewed.token;
        if (options.reason !== "membership-change") renewedProfile = renewed.profile;
      }

      if (!token && !(typeof navigator !== "undefined" && navigator.onLine === false)) {
        const storedAccount = readStoredAccountInfo();

        setUser(null);
        setAccount(normalizeAccountInfo(storedAccount || null, storedAccountId || null));
        setFallbackAccountId(storedAccountId || null);
        setSessionVerified(true);
        setOffline(false);
        return;
      }

      const res = renewedProfile ?? await apiClient<{
        user: AccountUser;
        account?: AccountInfo | null;
      }>("/auth/me", { signal: controller.signal });

      if (!current()) return;

      const resolvedAccountId =
        res.user?.accountId || res.account?.id || storedAccountId || null;

      const normalizedAccount = normalizeAccountInfo(
        res.account || null,
        resolvedAccountId
      );

      const previous = readStoredUserWithFallback(storedAccountId);
      if (previous && (previous.id !== res.user.id || previous.accountId !== res.user.accountId ||
          previous.membershipRevision !== res.user.membershipRevision || previous.permissionsRevision !== res.user.permissionsRevision)) {
        forgetCloudOfflineSession();
      }
      const nextUser = mergeUserWithMembershipFallback({
        incomingUser: res.user,
        incomingAccount: normalizedAccount,
      });

      setUser(nextUser);
      setAccount(normalizedAccount);

      if (resolvedAccountId) {
        setAccountId(resolvedAccountId);
        setFallbackAccountId(resolvedAccountId);
      }

      saveMembershipBackup(nextUser, normalizedAccount);
      if (resolvedAccountId && nextUser.id) writeOfflineSessionMeta(nextUser, resolvedAccountId);
      setSessionVerified(true);
      setOffline(false);
      // A separate authenticated enrollment must never delay the working online portal.
      if (collectUserMemberships(nextUser).some(m => ["super_admin", "branch_admin", "teacher"].includes(m.role))) {
        void refreshCloudOfflineSession(nextUser, !!previous?.membershipRevision &&
          previous.membershipRevision === nextUser.membershipRevision &&
          previous.permissionsRevision === nextUser.permissionsRevision &&
          previous.accountId === nextUser.accountId && previous.id === nextUser.id).catch(error => {
          if (Number(error?.status) !== 403) console.warn("Cloud offline enrollment unavailable; online portal remains available", error);
        });
      }
    } catch (error: any) {
      if (!current()) return;

      const status = Number(error?.status || error?.statusCode || 0);
      const message = String(error?.message || error || "");
      const networkFailure =
        error?.isNetworkError === true ||
        error instanceof TypeError ||
        /failed to fetch|network|offline|unable to reach|load failed|timeout|timed out|dns|econn|connection refused|server unavailable|service unavailable/i.test(message);

      if (status === 401 || status === 403) {
        setUser(null);
        setAccount(null);
        setFallbackAccountId(null);
        setSessionVerified(true);
        setOffline(false);

        forgetCloudOfflineSession();
        clearAuthToken();
        clearAccountId();
        clearStoredAccountSessionCache();
        clearLocalInstitutionContext();
        void performAtomicLogout();
        return;
      }

      if (networkFailure || [502, 503, 504].includes(status)) {
        // Preserve only a recent, identity-bound cached session during outages.
        const cached = readStoredUserWithFallback(getAccountId());
        const authorized = await verifiedOfflineUser(cached, getAccountId());
        if (!current()) return;
        if (authorized) {
          setUser(authorized);
          setAccount(offlineAccountInfo(authorized.accountId));
          setFallbackAccountId(authorized.accountId);
        } else {
          setUser(null);
        }
        setSessionVerified(false);
        setOffline(true);
        console.warn(
          `[account] ${options.reason || "background"} verification unavailable; using cached session.`,
        );
        return;
      }

      console.error("Failed to refresh account session:", error);
    } finally {
      unregister();
      if (!current()) return;
      setVerifying(false);
      setRestoring(false);
    }
  }, []);

  useEffect(() => {
    void refreshAccount({ reason: "startup" });
  }, [refreshAccount]);

  useEffect(() => {
    const reconnect = () => { void refreshAccount({ background: true, reason: "focus" }); };
    // The API client renews a short access token on demand. An idle tab
    // never refreshes credentials. The fixed local session deadline still applies.
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [refreshAccount]);

  const clearAccountReactState = useCallback(() => {
    setUser(null);
    setAccount(null);
    setFallbackAccountId(null);
    setRestoring(false);
    setVerifying(false);
    setSessionVerified(false);
    setOffline(false);
  }, []);

  useEffect(() => subscribeToAtomicLogout(clearAccountReactState), [clearAccountReactState]);

  // Lock any authenticated browser session when another tab changes the
  // authentication generation or active account. Cloud leases also expire locally.
  useEffect(() => {
    if (!user || !(sessionVerified || offline)) return;
    const generation = getSessionGeneration();
    const check = () => {
      const deadline = browserSessionDeadline();
      if (!isSessionGenerationCurrent(generation) || getAccountId() !== user.accountId ||
          (deadline !== null && Date.now() >= deadline) ||
          (offline && (user.offlineGrantEdition === "cloud" || user.offlineGrantExpiresAt !== undefined) &&
            (!Number.isFinite(user.offlineGrantExpiresAt) || Date.now() >= Number(user.offlineGrantExpiresAt)))) {
        clearAccountReactState();
      }
    };
    check();
    const timer = window.setInterval(check, 1000);
    window.addEventListener("storage", check);
    document.addEventListener("visibilitychange", check);
    return () => { window.clearInterval(timer); window.removeEventListener("storage", check); document.removeEventListener("visibilitychange", check); };
  }, [offline, sessionVerified, user, clearAccountReactState]);

  const logout = useCallback(async () => {
    await performAtomicLogout({ clearReactState: clearAccountReactState, redirectTo: "/login" });
  }, [clearAccountReactState]);

  const value = useMemo<AccountContextType>(
    () => ({
      user,
      account,
      subscription: account?.subscription || null,
      accountId: user?.accountId || account?.id || fallbackAccountId,
      loading: restoring,
      restoring,
      verifying,
      sessionVerified,
      offline,
      offlineDeployment: offline && !sessionVerified ? user?.offlineGrantEdition : undefined,
      authenticated: !!user && (sessionVerified || offline),
      refreshAccount,
      logout,
    }),
    [
      user,
      account,
      fallbackAccountId,
      restoring,
      verifying,
      sessionVerified,
      offline,
      refreshAccount,
      logout,
    ]
  );

  return (
    <AccountContext.Provider value={value}>
      {children}
    </AccountContext.Provider>
  );
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) {
    throw new Error("useAccount must be used inside AccountProvider");
  }

  return context;
}

/** Independent account context. NEVER hydrate this context from Cloud tokens,
 * cached browser users or /auth/me. Supplied only after native certificate and
 * local password validation by IndependentRuntimeShell.
 * This is presentation state, not the native storage authorization boundary.
 */
import type { LocalSession as IndependentLocalSession } from "../lib/independent/localStaffAuth";
import { currentLocalSession as independentCurrentSession } from "../lib/independent/localStaffAuth";
export function IndependentAccountProvider({ children, session, selectedMembership, onLock }: {
  children: React.ReactNode;
  session: IndependentLocalSession;
  selectedMembership?: UserMembership;
  onLock: () => void;
}) {
  const [valid, setValid] = React.useState(true);
  React.useEffect(() => {
    const verify = () => {
      const live = independentCurrentSession();
      if (!live || live.id !== session.id || live.accountId !== session.accountId || live.expiresAt <= Date.now()) {
        setValid(false);
        onLock();
      }
    };
    verify();
    const timer = window.setInterval(verify, 10_000);
    return () => window.clearInterval(timer);
  }, [session, onLock]);
  const local = session as IndependentLocalSession & {schoolId?:string;branchId?:string};
  const membership: UserMembership = selectedMembership || {
    id: `independent:${session.id}`,
    accountId: session.accountId,
    role: session.role === "owner" ? "super_admin" : session.role,
    schoolId: local.schoolId || null,
    branchId: local.branchId || null,
    teacherId: null, // Must be linked to an actual local teacher profile before teacher portal authorization.
    active: true,
  };
  const user: AccountUser = {
    id: session.id,
    accountId: session.accountId,
    fullName: session.displayName,
    email: "",
    role: membership.role,
    memberships: [membership],
  };
  const account: AccountInfo = { id: session.accountId, name: "Independent School", status: "active" };
  const value: AccountContextType = {
    user, account, subscription: null, accountId: session.accountId,
    loading: false, restoring: false, verifying: false, sessionVerified: true,
    offline: true, authenticated: valid,
    refreshAccount: async () => {},
    logout: async () => { setValid(false); onLock(); },
  };
  if (!valid) return null;
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

/** Read-only Independent account projection from a signature-verified grant.
 * The calling runtime MUST verify certificate and grant before mounting this provider.
 */
import type { VerifiedIndependentIdentity } from '../lib/auth/independentVerifiedIdentity';
export function VerifiedIndependentAccountProvider({children,identity,onLogout}:{children:React.ReactNode;identity:VerifiedIndependentIdentity;onLogout:()=>void}) {
  const membership=identity.membership;
  const user:AccountUser={id:identity.userId,accountId:identity.accountId,email:identity.email,fullName:identity.fullName,role:membership.role,memberships:[membership]};
  const account:AccountInfo={id:identity.accountId,name:'Independent School',status:'active'};
  const value:AccountContextType={user,account,subscription:null,accountId:identity.accountId,loading:false,restoring:false,verifying:false,sessionVerified:false,offline:true,authenticated:true,refreshAccount:async()=>{},logout:async()=>onLogout()};
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
