/** Starts a clean local server for browser tests: own database folder, own port, synthetic secrets. Never touches Cloudflare. */
import { execFileSync, spawn } from "node:child_process";
import { rmSync } from "node:fs";
const dir = process.env.E2E_DIR ?? ".wrangler/e2e", wr = "node_modules/wrangler/bin/wrangler.js", port = process.env.E2E_PORT ?? "8788";
rmSync(dir, { recursive: true, force: true });
execFileSync(process.execPath, [wr, "d1", "migrations", "apply", "DB", "--local", "--persist-to", dir], { stdio: "inherit", env: { ...process.env, CI: "1" } });
const child = spawn(process.execPath, [wr, "dev", "--port", port, "--persist-to", dir, "--var", `BOOTSTRAP_TOKEN:${process.env.BOOTSTRAP_TOKEN ?? "test-only-token-for-local-browsers"}`, "--test-scheduled"], { stdio: "inherit" });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s)); child.on("exit", (c) => process.exit(c ?? 0));
