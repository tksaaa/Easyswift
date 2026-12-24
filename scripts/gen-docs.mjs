/** Writes docs/API_SPECIFICATION.md, docs/openapi.json and docs/DATABASE_SCHEMA.md from the code itself. `--check` fails when they are out of date. */
import { build } from "esbuild";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const check = process.argv.includes("--check"), tmp = ".wrangler/gen"; let stale = 0; mkdirSync(tmp, { recursive: true });
function out(path, text) { let old = ""; try { old = readFileSync(path, "utf8"); } catch { /* new file */ } if (old === text) return; if (check) { console.error(`${path} is out of date: run npm run docs:generate`); stale++; } else { writeFileSync(path, text); console.log(`wrote ${path}`); } }

/* API: load the Worker's own route table */
writeFileSync(`${tmp}/entry.ts`, 'import "../../apps/worker/src/index"; export { openapi, ROUTES } from "../../apps/worker/src/http"; export { PERMISSIONS, ROLES, ROLE_PERMISSIONS } from "@easyswift/shared/access";');
await build({ entryPoints: [`${tmp}/entry.ts`], outfile: `${tmp}/api.mjs`, bundle: true, format: "esm", platform: "node", target: "node22", tsconfig: "tsconfig.json", loader: { ".ttf": "binary", ".bin": "binary" }, external: ["cloudflare:*"], logLevel: "error", banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' } });
const { openapi, ROUTES, ROLES, ROLE_PERMISSIONS, PERMISSIONS } = await import(pathToFileURL(`${tmp}/api.mjs`).href), spec = openapi(), groups = Map.groupBy(ROUTES, (r) => r.path.split("/")[1]);
out("docs/openapi.json", JSON.stringify(spec, null, 1) + "\n");
const yes = (r, p) => (ROLE_PERMISSIONS[r].includes(p) ? "●" : "");
out("docs/API_SPECIFICATION.md", `# API specification

Generated from the route table by \`npm run docs:generate\`. Do not edit by hand. The full schemas are in [openapi.json](openapi.json); a running server also answers \`GET /api/openapi.json\` for people with \`system.read\`.

## Rules that apply to every call

- Base path \`/api\`. JSON in and out, except uploads, CSV, PDF and images.
- Sign-in is a session cookie. In staging and production Cloudflare Access is checked first, and its email must match the session.
- Any call that changes something needs the header \`x-requested-with: easyswift\` and the same origin.
- Calls that create money, orders, messages or stock need an \`idempotency-key\` header (8 to 100 letters, digits, \`-\`, \`_\`). Repeating a key never repeats the effect.
- Money is whole fils (1 AED = 100). Times are Unix milliseconds. Days are \`YYYY-MM-DD\` in Asia/Dubai.
- Errors look like \`{ "error": "code", "detail": …, "correlation_id": "…" }\`. 401 not signed in, 403 not allowed, 404 not found, 409 conflict, 422 invalid fields, 429 slow down.

## Endpoints (${ROUTES.length})

"session" means any signed-in person. "public" means no session; those endpoints protect themselves in other ways (signature, one-time token, rate limit).
${[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([g, l]) => `\n### ${g}\n\n| Method | Path | Permission | Purpose |\n|---|---|---|---|\n${l.map((r) => `| ${r.method.toUpperCase()} | \`/api${r.path}\` | ${r.perm}${r.flag ? ` + flag \`${r.flag}\`` : ""} | ${r.summary} |`).join("\n")}\n`).join("")}
## Default roles

| Permission | ${ROLES.join(" | ")} |
|---|${ROLES.map(() => ":-:").join("|")}|
${PERMISSIONS.map((p) => `| ${p} | ${ROLES.map((r) => yes(r, p)).join(" | ")} |`).join("\n")}
`);

/* Database: read the migration snapshot, and the triggers from the SQL */
const meta = JSON.parse(readFileSync("migrations/meta/_journal.json", "utf8")), snap = JSON.parse(readFileSync(`migrations/meta/${String(meta.entries.at(-1).idx).padStart(4, "0")}_snapshot.json`, "utf8")), sql = readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort(), body = sql.map((f) => readFileSync(`migrations/${f}`, "utf8")).join("\n");
const triggers = [...body.matchAll(/CREATE TRIGGER (?:IF NOT EXISTS )?[`"]?(\w+)[`"]?\s+(BEFORE|AFTER)\s+(INSERT|UPDATE|DELETE)(?:\s+OF\s+([\w`, ]+?))?\s+ON\s+[`"]?(\w+)/gi)].map((m) => ({ name: m[1], when: `${m[2]} ${m[3]}${m[4] ? ` of ${m[4]}` : ""}`.toLowerCase(), table: m[5] })), tables = Object.values(snap.tables).sort((a, b) => a.name.localeCompare(b.name));
out("docs/DATABASE_SCHEMA.md", `# Database schema

Generated from the migrations by \`npm run docs:generate\`. Do not edit by hand. Source: \`packages/database/src/schema.ts\` and \`migrations/\` (${sql.join(", ")}).

Cloudflare D1 (SQLite). ${tables.length} tables, ${tables.reduce((n, t) => n + Object.keys(t.indexes).length, 0)} indexes, ${triggers.length} triggers.

- Money columns end in \`_minor\` and hold whole fils. Percentages end in \`_bp\` and hold basis points.
- Time columns hold Unix milliseconds; day columns (\`day\`, \`*_on\`) hold Dubai calendar days as text.
- Triggers keep financial, audit and history rows append-only, even if application code were wrong. Double bookings are blocked by the primary key of \`resource_slots\` (one row per employee or team and 15-minute slot).

## Triggers

| Table | Trigger | Runs |
|---|---|---|
${triggers.map((t) => `| ${t.table} | ${t.name} | ${t.when} |`).join("\n")}

## Tables
${tables.map((t) => { const fk = Object.fromEntries(Object.values(t.foreignKeys).map((f) => [f.columnsFrom.join(), `${f.tableTo}.${f.columnsTo.join()}`])), ix = Object.values(t.indexes), ck = Object.values(t.checkConstraints ?? {}); return `\n### ${t.name}\n\n| Column | Type | Required | Refers to |\n|---|---|:-:|---|\n${Object.values(t.columns).map((c) => `| ${c.name}${c.primaryKey ? " (key)" : ""} | ${c.type} | ${c.notNull ? "yes" : ""} | ${fk[c.name] ?? ""} |`).join("\n")}\n${ix.length ? `\nIndexes: ${ix.map((x) => `${x.name} (${x.columns.join(", ")})${x.isUnique ? " unique" : ""}`).join("; ")}.\n` : ""}${ck.length ? `\nChecks: ${ck.map((x) => `\`${x.value.replaceAll("|", "\\|")}\``).join("; ")}.\n` : ""}`; }).join("")}`);
rmSync(tmp, { recursive: true, force: true }); process.exit(stale ? 1 : 0);
