/** Shared access-token compatibility layer for the two historical API clients.
 * This is not an offline authorization proof or a refresh-token store.
 */
const KEYS = ["eleeveon_auth_token", "eleeveonToken", "accessToken", "token", "authToken", "eleeveon_access_token"] as const;
export function readSharedAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  for (const key of KEYS) {
    try { const value = window.localStorage.getItem(key); if (value) return value; } catch { /* unavailable */ }
  }
  return null;
}
export function writeSharedAccessToken(token: string): void {
  if (typeof window === "undefined") return;
  const value = token.trim();
  if (!value) throw new Error("Invalid access token");
  for (const key of KEYS) window.localStorage.setItem(key, value);
}
export function clearSharedAccessToken(): void {
  if (typeof window === "undefined") return;
  for (const key of KEYS) {
    try { window.localStorage.removeItem(key); window.sessionStorage.removeItem(key); } catch { /* unavailable */ }
  }
}

/** Unverified scheduling/scope hints only; API authorization is always server-side. */
function tokenClaims(token: string | null): Record<string, unknown> | null {
  try {
    const encoded = token?.split(".")[1]; if (!encoded) return null;
    return JSON.parse(atob(encoded.replace(/-/g, "+").replace(/_/g, "/")));
  } catch { return null; }
}
export function browserSessionDeadline(token = readSharedAccessToken()): number | null {
  const deadline = tokenClaims(token)?.browserSessionExpiresAt;
  return typeof deadline === "number" && Number.isFinite(deadline) ? deadline : null;
}
export function accessTokenNeedsRenewal(token = readSharedAccessToken()): boolean {
  const exp = tokenClaims(token)?.exp;
  return typeof exp !== "number" || exp * 1000 <= Date.now() + 60_000;
}
export function sameBrowserSession(a: string | null, b: string | null): boolean {
  const left = tokenClaims(a), right = tokenClaims(b);
  return Boolean(left && right && left.sid && left.sid === right.sid && left.sub && left.sub === right.sub && left.accountId && left.accountId === right.accountId);
}
