import withPWAInit from "next-pwa";
import defaultCache from "next-pwa/cache";
import { randomUUID } from "node:crypto";
import { OFFLINE_SHELL_ROUTES } from "./app/lib/offline/offlineShellRoutes";

// Local production builds also need a fresh document revision, even if the
// package version has not changed. Vercel deploys use the commit revision.
const shellRevision = process.env.VERCEL_GIT_COMMIT_SHA || process.env.ELEEVEON_BUILD_ID || randomUUID();

type WorkboxUrlPatternContext = { url: URL; request: Request; event?: unknown };

const withPWA = withPWAInit({
  dest: "public",
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development",
  cleanupOutdatedCaches: true,
  buildExcludes: [/version\.json$/],
  // Each public shell and the generated Next static JS/CSS are versioned by
  // Workbox together. Never hand-edit or distribute the generated sw.js.
  cacheStartUrl: false,
  dynamicStartUrl: false,
  reloadOnOnline: false,
  additionalManifestEntries: [
    ...OFFLINE_SHELL_ROUTES,
    "/manifest.json", "/icons/icon-192.png", "/icons/icon-512.png", "/favicon.ico",
  ].map(url => ({ url, revision: shellRevision })),
  maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
  // The Independent selector is read by the client runtime and verified there.
  // Do not ignore _rsc or arbitrary query parameters: RSC is not HTML.
  ignoreURLParametersMatching: [/^license$/],
  runtimeCaching: [
    {
      urlPattern: ({ url }: WorkboxUrlPatternContext) =>
        url.origin === self.location.origin && url.pathname === "/version.json",
      handler: "NetworkOnly",
      method: "GET",
    },
    // Do not let the generic cross-origin/"others" caches replay API GETs,
    // including auth/me. Offline identity and data are supplied by verified
    // local stores, never an HTTP response cached under another session.
    {
      urlPattern: ({ url, request }: WorkboxUrlPatternContext) =>
        request.headers.has("authorization") ||
        url.pathname.startsWith("/api/") ||
        request.headers.has("rsc") ||
        url.searchParams.has("_rsc") ||
        (url.origin !== self.location.origin && request.destination === ""),
      handler: "NetworkOnly",
      method: "GET",
    },
    // Preserve the existing bounded caches for static resources. No general
    // document/JSON/API runtime cache is needed for the versioned shells.
    ...defaultCache.filter((rule: { options?: { cacheName?: string } }) =>
      ["google-fonts-webfonts", "google-fonts-stylesheets", "static-font-assets",
        "static-image-assets", "next-image", "static-audio-assets", "static-video-assets",
        "static-js-assets", "static-style-assets"].includes(rule.options?.cacheName || "")),
  ],
});

const nextConfig = {
  // Only the Independent native desktop build uses a bundled Node server.
  // Cloud builds retain their existing deployment mode.
  ...(process.env.ELEEVEON_INDEPENDENT_DESKTOP_BUILD === "1" ? { output: "standalone" as const } : {}),
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_ELEEVEON_BUILD_ID:
      process.env.ELEEVEON_BUILD_ID ||
      process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.NEXT_PUBLIC_ELEEVEON_BUILD_ID || "development",
    NEXT_PUBLIC_ELEEVEON_APP_VERSION:
      process.env.ELEEVEON_APP_VERSION ||
      process.env.npm_package_version ||
      process.env.NEXT_PUBLIC_ELEEVEON_APP_VERSION || "0.0.0",
    NEXT_PUBLIC_ELEEVEON_MINIMUM_DB_VERSION:
      process.env.ELEEVEON_MINIMUM_DB_VERSION ||
      process.env.NEXT_PUBLIC_ELEEVEON_MINIMUM_DB_VERSION || "39",
    NEXT_PUBLIC_ELEEVEON_CURRENT_DB_VERSION:
      process.env.ELEEVEON_CURRENT_DB_VERSION ||
      process.env.NEXT_PUBLIC_ELEEVEON_CURRENT_DB_VERSION || "39",
  },
};

export default withPWA(nextConfig);
