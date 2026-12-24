import { execFileSync } from "node:child_process";
export const SEED = ".wrangler/e2e-tests/seed.json", PASSWORD = "local-browser-tests";
export default function setup() {
  execFileSync(process.execPath, ["scripts/seed-dev.mjs"], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, SEED_URL: "http://localhost:8799", SEED_PERSIST: ".wrangler/e2e-tests", SEED_OUT: SEED, SEED_PASSWORD: PASSWORD, BOOTSTRAP_TOKEN: "test-only-token-for-local-browsers" } });
}
