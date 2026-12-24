import { defineConfig, devices } from "@playwright/test";

/** Own server, port and database folder, so these tests never meet development data. Build the web app first: npm run build:web */
const PORT = "8799", env = { E2E_PORT: PORT, E2E_DIR: ".wrangler/e2e-tests", BOOTSTRAP_TOKEN: "test-only-token-for-local-browsers" };
export default defineConfig({
  testDir: "tests/e2e", globalSetup: "./tests/e2e/setup.ts", fullyParallel: false, workers: 1, timeout: 90_000, expect: { timeout: 15_000 }, retries: 0, forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]], outputDir: "test-results/e2e",
  use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${PORT}`, actionTimeout: 12_000, navigationTimeout: 30_000, trace: "retain-on-failure", serviceWorkers: "block" },
  webServer: { command: "node scripts/local-server.mjs", url: `http://localhost:${PORT}/api/health`, env, timeout: 120_000, reuseExistingServer: false },
});
