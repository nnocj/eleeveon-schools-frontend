const COOKIE_PATHS = new Set(["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout", "/auth/google/challenge", "/auth/google/login", "/auth/google/register", "/auth/google/link/challenge", "/auth/google/link"]);
export function isCookieSessionPath(path: string): boolean { return COOKIE_PATHS.has(path.split("?")[0]); }
export function browserSessionUrl(path: string, apiBase: string): string {
  if (typeof window !== "undefined" && isCookieSessionPath(path)) return `/api/session${path.slice(5)}`;
  return `${apiBase.replace(/\/$/, "")}${path}`;
}
