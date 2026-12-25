/** Generate the domain-only release without any back-office assets or credentials. */
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
const database_id = process.env.D1_DATABASE_ID;
if (!database_id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(database_id)) throw new Error("D1_DATABASE_ID required");
const directory = "dist/storefront";
mkdirSync(directory, { recursive: true });
for (const file of ["brand", "fonts", "favicon.ico", "site.css", "theme.js", "wash.js", "order.js", "wash.mp4", "wash.webm", "wash-poster.webp", "wash.webp", "hero.webp", "mobile.webp", "interior.webp", "polish.webp", "monthly.webp", "wheel.webp", "steam.webp"]) {
  cpSync("apps/web/public/" + file, directory + "/" + file, { recursive: true });
}
const hosts = ["easyswift.online", "www.easyswift.online"];
const cfg = {
  name: "easyswift-production", main: "apps/worker/src/site/public.ts",
  compatibility_date: "2026-12-01", compatibility_flags: ["nodejs_compat"],
  workers_dev: false, preview_urls: false,
  assets: { directory, binding: "ASSETS", run_worker_first: true, not_found_handling: "none" },
  routes: hosts.map((pattern) => ({ pattern, custom_domain: true })),
  d1_databases: [{ binding: "DB", database_name: "easyswift-production", database_id, migrations_dir: "migrations" }],
  services: [{ binding: "OFFICE", service: "easyswift-production-office" }],
  vars: { APP_ENV: "production", PUBLIC_HOST: hosts[0], WWW_HOST: hosts[1], API_HOST: "api.easyswift.online" },
};
writeFileSync("wrangler.storefront.jsonc", JSON.stringify(cfg, null, 2) + "\n");
