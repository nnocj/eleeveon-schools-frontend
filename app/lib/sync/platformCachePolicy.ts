/** Platform cache scheduling is separate from academic sync scheduling. */
export type PlatformCacheProfile = "core" | "full";
export type PlatformCacheMarker = { completedAt: number; checkpoint: number };
export type PlatformCacheTrigger = "routine" | "core" | "full";
export const CORE_PLATFORM_CACHE_INTERVAL_MS = 15 * 60_000;
export const FULL_PLATFORM_CACHE_INTERVAL_MS = 30 * 60_000;

function fresh(marker: PlatformCacheMarker | null, interval: number, now: number): boolean {
  return !!marker && marker.completedAt > 0 && marker.completedAt <= now && now - marker.completedAt < interval;
}

export function choosePlatformCacheProfile(input: {
  core: PlatformCacheMarker | null;
  full: PlatformCacheMarker | null;
  trigger: PlatformCacheTrigger;
  now: number;
}): PlatformCacheProfile | null {
  if (input.trigger === "full" || !fresh(input.full, FULL_PLATFORM_CACHE_INTERVAL_MS, input.now)) return "full";
  if (input.trigger === "core" || !fresh(input.core, CORE_PLATFORM_CACHE_INTERVAL_MS, input.now)) return "core";
  return null;
}

export function platformCacheTrigger(trigger?: string): PlatformCacheTrigger {
  if (trigger === "manual" || trigger === "login" || trigger === "role-selection") return "full";
  if (trigger === "backend-notification") return "core";
  return "routine";
}
