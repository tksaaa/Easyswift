/** Starts a clean local server for browser tests: own database folder, own port, synthetic secrets. Never touches Cloudflare. */
import { execFileSync } from "node:child_process";
import { rmSync, lstatSync } from "node:fs";
import { resolve } from "node:path";
import { unstable_dev } from "wrangler";
const dir = process.env.E2E_DIR ?? ".wrangler/e2e", wr = "node_modules/wrangler/bin/wrangler.js", port = process.env.E2E_PORT ?? "8788";
// Never let an environment override wipe a developer's database.
if (!/^\.wrangler\/e2e(?:-[a-z0-9]+)*$/.test(dir) || lstatSync(".wrangler", { throwIfNoEntry: false })?.isSymbolicLink() || lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error("Expected a disposable .wrangler/e2e directory");
rmSync(resolve(dir), { recursive: true, force: true });
execFileSync(process.execPath, [wr, "d1", "migrations", "apply", "DB", "--local", "--persist-to", dir], { stdio: "inherit", env: { ...process.env, CI: "1" } });
// Pin the build for the entire run. A dev-server reload can interrupt a write
// in the middle of a multi-page import and invalidate the entire fixture.
const server = await unstable_dev("apps/worker/src/index.ts", {
  config: "wrangler.jsonc", ip: "127.0.0.1", port: Number(port), local: true, persistTo: dir,
  vars: { BOOTSTRAP_TOKEN: process.env.BOOTSTRAP_TOKEN ?? "test-only-token-for-local-browsers" },
  experimental: { watch: false, testScheduled: true, disableDevRegistry: true, forceLocal: true },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => void server.stop());
await server.waitUntilExit();
