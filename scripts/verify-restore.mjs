/**
 * Restores a backup into a brand-new local database and proves the copy is complete.
 *   npm run test:restore                                  backs up the running local test server, then restores that backup
 *   node scripts/verify-restore.mjs --bucket NAME --prefix d1/2026-.../ --remote     checks a real backup (reads the bucket only)
 * It always leaves restore.sql in the work folder. Loading that file into a real database is a separate, deliberate step:
 * see docs/BACKUP_AND_RECOVERY.md. This script never writes to Cloudflare.
 */
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";
import { getPlatformProxy } from "wrangler";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, remote = process.argv.includes("--remote");
const BASE = process.env.SEED_URL ?? "http://localhost:8788", source = arg("persist-to", process.env.SEED_PERSIST ?? ".wrangler/e2e"), bucket = arg("bucket", "easyswift-dev-backups"), dir = ".wrangler/restore-check", t0 = Date.now();
const wr = (...a) => execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", ...a], { encoding: "utf8", maxBuffer: 256e6, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1", WRANGLER_HIDE_BANNER: "true" } });
const query = (sql) => JSON.parse(wr("d1", "execute", "DB", "--local", "--persist-to", `${dir}/db`, "--json", "--command", sql))[0].results;
let prefix = arg("prefix");
if (!prefix) {
  if (remote) throw new Error("--remote needs --prefix");
  const h = { origin: BASE, "x-requested-with": "easyswift", "content-type": "application/json" }, s = JSON.parse(readFileSync(".wrangler/seed.json", "utf8"));
  const login = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: h, body: JSON.stringify({ email: "owner@example.test", password: s.password }) }); if (!login.ok) throw new Error(`sign-in failed: ${login.status}`);
  h.cookie = login.headers.getSetCookie()[0].split(";")[0]; h["idempotency-key"] = crypto.randomUUID();
  const r = await fetch(`${BASE}/api/system/backup`, { method: "POST", headers: h, body: "{}" }), b = await r.json(); if (!r.ok) throw new Error(`backup failed: ${JSON.stringify(b)}`);
  let done; for (let i = 0; i < 60 && !done; i++) { await new Promise((x) => setTimeout(x, 1000)); const j = (await (await fetch(`${BASE}/api/system/backups`, { headers: h })).json()).rows.find((x) => x.id === b.job); if (j?.status === "done") done = JSON.parse(j.payload).result; else if (j?.error) throw new Error(j.error); }
  if (!done) throw new Error("the backup job did not finish in a minute");
  prefix = done.prefix; console.log(`backup written: ${done.tables} tables, ${done.rows} rows`);
}
rmSync(dir, { recursive: true, force: true }); mkdirSync(`${dir}/files`, { recursive: true });
const run = promisify(execFile), local = remote ? null : await getPlatformProxy({ persist: { path: `${source}/v3` } });
const get = async (key) => {
  if (local) { const o = await local.env.BACKUPS.get(prefix + key); if (!o) throw new Error(`missing from the backup: ${key}`); return Buffer.from(await o.arrayBuffer()); }
  const f = `${dir}/files/${key}`; await run(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "r2", "object", "get", `${bucket}/${prefix}${key}`, "--file", f, "--remote"], { env: { ...process.env, CI: "1", WRANGLER_HIDE_BANNER: "true" } }); return readFileSync(f);
};
const manifest = JSON.parse((await get("manifest.json")).toString()), files = {}, queue = [...manifest.tables];
await Promise.all(Array.from({ length: 4 }, async () => { for (let t; (t = queue.shift());) files[t.table] = await get(`${t.table}.jsonl.gz`); }));
await local?.dispose();
wr("d1", "migrations", "apply", "DB", "--local", "--persist-to", `${dir}/db`);
const triggers = query("SELECT name,sql FROM sqlite_master WHERE type='trigger'"), sql = ["PRAGMA defer_foreign_keys=ON;", ...triggers.map((t) => `DROP TRIGGER ${t.name};`), ...manifest.tables.map((t) => `DELETE FROM ${t.table};`)];
const lit = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : typeof v === "boolean" ? String(+v) : `'${String(typeof v === "object" ? JSON.stringify(v) : v).replaceAll("'", "''")}'`);
for (const t of manifest.tables) {
  const body = gunzipSync(files[t.table]).toString("utf8"); if (createHash("sha256").update(body).digest("hex") !== t.sha256) throw new Error(`checksum mismatch: ${t.table}`);
  for (const line of body ? body.split("\n") : []) { const r = JSON.parse(line); sql.push(`INSERT INTO ${t.table} (${Object.keys(r).join(",")}) VALUES (${Object.values(r).map(lit).join(",")});`); }
}
sql.push(...triggers.map((t) => `${t.sql.trim().replace(/;$/, "")};`)); writeFileSync(`${dir}/restore.sql`, sql.join("\n") + "\n");
wr("d1", "execute", "DB", "--local", "--persist-to", `${dir}/db`, "--file", `${dir}/restore.sql`);
const problems = [];
const counts = JSON.parse(wr("d1", "execute", "DB", "--local", "--persist-to", `${dir}/db`, "--json", "--command", manifest.tables.map((t) => `SELECT COUNT(*) n FROM ${t.table};`).join(" ")));
manifest.tables.forEach((t, i) => { const n = counts[i].results[0].n; if (n !== t.rows) problems.push(`${t.table}: ${n} of ${t.rows} rows`); });
if (query("PRAGMA foreign_key_check").length) problems.push("broken references"); if (query("SELECT name FROM sqlite_master WHERE type='trigger'").length !== triggers.length) problems.push("missing rules (triggers)");
try { query("DELETE FROM audit_logs"); problems.push("audit log can be deleted after restore"); } catch { /* refused, as it must be */ }
console.log(`restored ${manifest.tables.length} tables, ${manifest.tables.reduce((n, t) => n + t.rows, 0)} rows in ${((Date.now() - t0) / 1000).toFixed(0)}s; ${problems.length ? "PROBLEMS: " + problems.join("; ") : "row counts, checksums, references and rules all match"}`);
process.exit(problems.length ? 1 : 0);
