import { execFileSync } from "node:child_process";
import { join } from "node:path";
import type { NextConfig } from "next";

// Eleeveon offline worker is generated explicitly by the npm build pipeline.
const nextConfig: NextConfig = {
  compiler: {
    // Generate the release before the Next 16.2 adapter inventories static assets.
    runAfterProductionCompile: async ({ projectDir, distDir }) => {
      execFileSync(process.execPath, [join(projectDir, "scripts", "build-offline-shell.cjs"), "--generate", distDir], {
        cwd: projectDir, stdio: "inherit",
      });
    },
  },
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

export default nextConfig;
