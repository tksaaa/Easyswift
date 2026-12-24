/** Multiplies the invented seed data inside a local test server's database, then times the heaviest screens.
 *  Local machine only: the figures show whether queries stay sensible as data grows, not how fast Cloudflare is.
 *    SEED_URL=http://localhost:8790 SEED_PERSIST=.wrangler/load SEED_OUT=.wrangler/load/seed.json node scripts/load-check.mjs [copies=80] */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const BASE = process.env.SEED_URL ?? "http://localhost:8790", DIR = process.env.SEED_PERSIST ?? ".wrangler/load", K = Number(process.argv[2] ?? 80), PEOPLE = Math.max(1, Math.floor(K / 2));
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("local only");
const wr = (...a) => execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local", "--persist-to", DIR, "--json", ...a], { encoding: "utf8", maxBuffer: 64e6 });
const q = (sql) => JSON.parse(wr("--command", sql))[0].results;
const cols = (t) => q(`PRAGMA table_info(${t})`).map((c) => c.name);
/** Copies a table K times. `set` replaces columns that must differ; every id gets the copy number as a suffix. */
const copy = (t, n, set) => { const c = cols(t), names = c.map((x) => `"${x}"`).join(","); return `WITH RECURSIVE n(k) AS (SELECT 1 UNION ALL SELECT k+1 FROM n WHERE k<${n}) INSERT INTO ${t} (${names}) SELECT ${c.map((x) => set[x] ?? `t."${x}"`).join(",")} FROM ${t} t, n WHERE instr(t.id,'~')=0;`; };
const id = (c) => `t."${c}"||'~'||k`, person = (c) => `t."${c}"||'~'||(1+k%${PEOPLE})`, back = (c) => `t."${c}"-(k%12)*2419200000`, maybe = (c) => `CASE WHEN t."${c}" IS NULL THEN NULL ELSE t."${c}"||'~'||k END`;
if (!q("SELECT 1 x FROM customers WHERE instr(id,'~')>0 LIMIT 1").length) {
  const times = Object.fromEntries(["created_at", "scheduled_start", "scheduled_end", "departed_at", "arrived_at", "started_at", "washed_at", "completed_at"].map((c) => [c, back(c)]));
  writeFileSync(`${DIR}/load.sql`, ["PRAGMA foreign_keys=OFF;",
    copy("customers", PEOPLE, { id: id("id"), phone: "'+97156'||printf('%07d',t.rowid*2000+k)", created_at: back("created_at") }),
    copy("conversations", PEOPLE, { id: id("id"), customer_id: id("customer_id"), phone: "'+97156'||printf('%07d',t.rowid*2000+k)" }),
    copy("orders", K, { id: id("id"), ref: "t.ref||'~'||k", idempotency_key: maybe("idempotency_key"), customer_id: person("customer_id"), conversation_id: "NULL", ...times }),
    copy("order_items", K, { id: id("id"), order_id: id("order_id") }), copy("payments", K, { id: id("id"), order_id: maybe("order_id"), customer_id: person("customer_id"), idempotency_key: id("idempotency_key"), received_at: back("received_at"), reconciliation_id: "NULL" }),
    copy("financial_transactions", K, { id: id("id"), source_id: id("source_id"), order_id: maybe("order_id"), at: back("at") }),
    copy("messages", K * 10, { id: id("id"), conversation_id: person("conversation_id"), provider_id: maybe("provider_id"), idempotency_key: maybe("idempotency_key"), created_at: back("created_at") }),
  ].join("\n")); wr("--file", `${DIR}/load.sql`);
}
const size = q("SELECT (SELECT COUNT(*) FROM customers) customers,(SELECT COUNT(*) FROM orders) orders,(SELECT COUNT(*) FROM payments) payments,(SELECT COUNT(*) FROM messages) messages")[0]; console.log(size);
const day = (n) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10), h = { "content-type": "application/json", "x-requested-with": "easyswift" };
const login = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: h, body: JSON.stringify({ email: "owner@example.test", password: process.env.SEED_PASSWORD ?? "local-browser-tests" }) }); if (!login.ok) throw new Error(`sign-in ${login.status}`);
const cookie = login.headers.getSetCookie().map((x) => x.split(";")[0]).join("; "), r = `from=${day(-29)}&to=${day(0)}`; let slow = 0;
const paths = { "orders, first page": `/orders?${r}&limit=50`, "orders, search": "/orders?q=T-1&limit=50", "customers, search": "/customers?q=050&limit=50", "customer segments": "/analytics/customers?" + r, "map, 30 days": `/orders/map?${r}`, "dashboard figures": `/analytics/overview?${r}`, "area table": `/analytics/areas?${r}&by=district`, heatmap: `/analytics/heatmap?${r}&metric=orders`, forecast: "/analytics/forecast?horizon=14", inbox: "/conversations?limit=50", payments: `/payments?${r}&limit=50`, "books check": "/finance/integrity", duplicates: "/customers/duplicates" };
for (const [name, p] of Object.entries(paths)) {
  const t = []; let status = 0, bytes = 0; for (let i = 0; i < 7; i++) { const a = performance.now(), x = await fetch(`${BASE}/api${p}`, { headers: { cookie } }); bytes = (await x.arrayBuffer()).byteLength; status = x.status; t.push(performance.now() - a); }
  t.sort((a, b) => a - b); if (t[3] > 1000 || status !== 200) slow++; console.log(`${name.padEnd(20)} ${status}  median ${t[3].toFixed(0).padStart(5)} ms  worst ${t[6].toFixed(0).padStart(5)} ms  ${(bytes / 1024).toFixed(0).padStart(6)} KB`);
}
const t0 = performance.now(), many = await Promise.all(Array.from({ length: 50 }, () => fetch(`${BASE}/api/orders?${r}&limit=50`, { headers: { cookie } }).then((x) => x.status))); console.log(`50 at once: ${many.filter((x) => x === 200).length} answered in ${(performance.now() - t0).toFixed(0)} ms`);
process.exit(slow ? 1 : 0);
