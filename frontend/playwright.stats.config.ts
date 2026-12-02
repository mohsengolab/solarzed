import { defineConfig } from "@playwright/test";

// Dashboard UI checks use an explicit API fixture; backend aggregation has isolated xUnit coverage.
export default defineConfig({
  testDir: "./tests", testMatch: "stats.spec.ts", outputDir: "test-results/stats", workers: 1,
  timeout: 120_000, expect: { timeout: 20_000 },
  use: { baseURL: "http://localhost:3110", channel: process.env.PLAYWRIGHT_CHANNEL || "chrome", screenshot: "only-on-failure", trace: "retain-on-failure" },
  webServer: process.env.STATS_EXTERNAL_SERVER ? undefined : {
    command: "node node_modules/next/dist/bin/next dev --port 3110",
    url: "http://localhost:3110/admin", timeout: 180_000, reuseExistingServer: false,
    env: { NEXT_DIST_DIR: ".next-stats", NEXT_PUBLIC_API_URL: "" },
  },
});
