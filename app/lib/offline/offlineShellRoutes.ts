/** Public client-rendered application shells. These documents contain no school records. */
export const OFFLINE_SHELL_ROUTES = [
  "/", "/launch", "/login", "/select-role", "/owner", "/branch-admin", "/teacher",
  "/independent/workspace",
] as const;

export function isOfflineShellRoute(path: string): boolean {
  return (OFFLINE_SHELL_ROUTES as readonly string[]).includes(path);
}
