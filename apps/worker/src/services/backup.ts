import type { Env } from "../env";
import { all, sha256 } from "../lib";

/** Short-lived or secret rows are left out: sessions, limits, and password hashes stay in D1 only. */
const SKIP = new Set(["sessions", "rate_limits", "batch_guards", "travel_estimates", "live_state", "idempotency_keys", "d1_migrations", "request_metrics", "ai_oauth_states"]);
export const tableNames = async (env: Env) => (await all<{ name: string }>(env, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")).map((t) => t.name).filter((n) => !SKIP.has(n));

/** Logical backup as gzipped JSON lines in a private bucket, written table by table with a checksum manifest. */
export async function backup(env: Env, now: number) {
  const prefix = `d1/${new Date(now).toISOString().replace(/[:.]/g, "-")}/`, manifest: { table: string; rows: number; sha256: string }[] = [];
  for (const table of await tableNames(env)) {
    const lines: string[] = []; let last = 0;
    for (;;) { const rows = await all(env, `SELECT rowid AS _rid,* FROM ${table} WHERE rowid>? ORDER BY rowid LIMIT 1000`, last); if (!rows.length) break; last = rows.at(-1)!._rid; for (const { _rid, ...r } of rows) { if (table === "users") r.password_hash = null; if (table === "ai_connections") Object.assign(r, { credential: null, refresh_credential: null, client_credential: null, status: "not_connected" }); lines.push(JSON.stringify(r)); } }
    const body = lines.join("\n");
    await env.BACKUPS.put(`${prefix}${table}.jsonl.gz`, await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    manifest.push({ table, rows: lines.length, sha256: await sha256(body) });
  }
  await env.BACKUPS.put(`${prefix}manifest.json`, JSON.stringify({ created_at: now, tables: manifest }));
  return { prefix, tables: manifest.length, rows: manifest.reduce((s, m) => s + m.rows, 0) };
}
/** Loads a backup into an empty, already migrated database. Refuses to touch one that holds orders. */
export async function restore(from: R2Bucket, prefix: string, db: D1Database) {
  if ((await db.prepare("SELECT 1 FROM orders LIMIT 1").first()) || (await db.prepare("SELECT 1 FROM users LIMIT 1").first())) throw new Error("target database is not empty");
  const m = (await (await from.get(`${prefix}manifest.json`))!.json()) as { tables: { table: string; rows: number; sha256: string }[] }, triggers = (await db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger'").all<{ name: string; sql: string }>()).results;
  const stmts: D1PreparedStatement[] = [db.prepare("PRAGMA defer_foreign_keys=ON"), ...triggers.map((t) => db.prepare(`DROP TRIGGER ${t.name}`)), ...m.tables.map((t) => db.prepare(`DELETE FROM ${t.table}`))];
  for (const t of m.tables) {
    const body = await new Response((await from.get(`${prefix}${t.table}.jsonl.gz`))!.body.pipeThrough(new DecompressionStream("gzip"))).text();
    if ((await sha256(body)) !== t.sha256) throw new Error("checksum mismatch: " + t.table);
    if (!body) continue;
    const rows = body.split("\n"), cols = Object.keys(JSON.parse(rows[0]!));
    for (let i = 0; i < rows.length; i += 200) stmts.push(db.prepare(`INSERT INTO ${t.table} (${cols.join(",")}) SELECT ${cols.map((k) => `json_extract(value,'$.${k}')`).join(",")} FROM json_each(?)`).bind(`[${rows.slice(i, i + 200).join(",")}]`));
  }
  await db.batch([...stmts, ...triggers.map((t) => db.prepare(t.sql))]); // one transaction: all of it or none
  return m.tables;
}
