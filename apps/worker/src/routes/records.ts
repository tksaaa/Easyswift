import { z } from "zod";
import { resourceSchema, RESOURCES, type Resource } from "@easyswift/shared/resources";
import * as schema from "@easyswift/database/schema";
import { and, asc, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import { id, pageQ, router } from "../http";
import { all, audit, bad, batch, insert, like, notFound, one, st, uid, update, type Ctx, type Row } from "../lib";
import type { Env } from "../env";

export const records = router();
type Table = SQLiteTable & Record<string, SQLiteColumn>;
const tableOf = (r: Resource) => (schema as unknown as Record<string, Table>)[r.name]!;
/** SQL that turns a referenced row into a readable label. Fixed strings only. */
export const LABEL: Record<string, [string, string]> = { vehicles: ["trim(COALESCE(make,'')||' '||COALESCE(model,''))", "trim(COALESCE(make,'')||' '||COALESCE(model,''))"], orders: ["ref", "ref"], customers: ["name", "name"], users: ["name", "name"], zones: ["name_en", "name_ar"], customer_locations: ["COALESCE(label,address,id)", "COALESCE(label,address,id)"] };
const labelOf = (name: string): [string, string] => LABEL[name] ?? (RESOURCES[name]?.fields.some((f) => f.key === "name_en") ? ["name_en", "name_ar"] : RESOURCES[name]?.label && !["id"].includes(RESOURCES[name]!.label) ? [RESOURCES[name]!.label, RESOURCES[name]!.label] : ["id", "id"]);
const db = (env: Env) => drizzle(env.DB, { schema });

const LOOKUP: Record<string, string[]> = { customers: ["customers.read"], orders: ["orders.read"], zones: ["geo.read", "orders.read"], users: ["users.manage", "whatsapp.read"], subscription_plans: ["growth.read"] };
records.get("/lookup/:name", { perm: "session", summary: "Choices for a reference field", query: z.object({ q: z.string().max(100).optional(), id: id.optional(), customer: id.optional(), kind: z.string().max(20).optional() }) }, async (c, { param, query }) => {
  const n = param("name"), def = RESOURCES[n], need = LOOKUP[n] ?? (def ? [def.read] : null); if (!need) throw notFound(); if (!need.some((p) => c.actor.permissions.has(p))) throw bad("forbidden");
  const [en, ar] = labelOf(n), w = ["1=1"], a: string[] = [];
  if (query.id) { w.push("id=?"); a.push(query.id); } else {
    if (def?.fields.some((f) => f.key === "active") || ["zones", "users"].includes(n)) { if (n !== "zones") w.push("active=1"); else w.push("deleted_at IS NULL"); }
    if (n === "customers") w.push("status='active'"); if (n === "employees") w.push("status<>'terminated'");
    if (query.customer && ["vehicles", "customer_locations"].includes(n)) { w.push("customer_id=?"); a.push(query.customer); }
    if (query.kind && n === "services") { w.push("kind=?"); a.push(query.kind); }
    if (query.q) { const l = like(query.q); w.push(`(${en} LIKE ? ESCAPE '\\' OR ${ar} LIKE ? ESCAPE '\\'${n === "customers" ? " OR phone LIKE ? ESCAPE '\\'" : ""})`); a.push(l, l, ...(n === "customers" ? [l] : [])); }
  }
  return { rows: await all(c.env, `SELECT id,${en} label_en,${ar} label_ar${n === "customers" ? ",phone hint" : ""} FROM ${n} WHERE ${w.join(" AND ")} ORDER BY ${n === "orders" ? "created_at DESC" : "2"} LIMIT 50`, ...a) };
});

async function withLabels(c: Ctx, r: Resource, rows: Row[]) {
  for (const f of r.fields.filter((x) => x.type === "ref")) {
    const ids = [...new Set(rows.map((x) => x[f.key]).filter(Boolean))]; if (!ids.length) continue;
    const [en, ar] = labelOf(f.ref!), m = new Map((await all(c.env, `SELECT id,${en} en,${ar} ar FROM ${f.ref} WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(ids))).map((x) => [x.id, x]));
    for (const x of rows) { const l = m.get(x[f.key]); if (l) { x[`${f.key}__en`] = l.en; x[`${f.key}__ar`] = l.ar; } }
  }
  return rows;
}
const dup = (r: Resource, b: Row) => { for (const [a, z2] of [["date_from", "date_to"], ["starts_on", "ends_on"], ["effective_from", "effective_to"], ["start_time", "end_time"]] as const) if (b[a] && b[z2] && b[a] > b[z2] && !(z2 === "end_time" && b[z2] === "00:00")) throw bad("validation", [{ path: z2, message: "range" }]); if (r.name === "service_prices" && b.price_minor === undefined && !b.service_id) return; };
const cleanBody = (r: Resource, b: Row): Row => { const o = { ...b }; for (const f of r.fields) if (f.type === "select" && f.key === "weekday" && o.weekday != null) o.weekday = Number(o.weekday); if (r.name === "promotions" && o.code) o.code = String(o.code).toUpperCase(); return o; };

for (const r of Object.values(RESOURCES)) {
  const t = tableOf(r), path = `/records/${r.name}`, opt = { flag: r.flag }, body = resourceSchema(r), patch = resourceSchema(r, true), filters = r.fields.filter((f) => f.filter);
  records.get(path, { perm: r.read, ...opt, summary: `List ${r.name}`, query: pageQ.extend(Object.fromEntries(filters.map((f) => [f.key, z.string().max(60).optional()]))) }, async (c, { query }) => {
    const q = query as { q?: string; limit: number; offset: number } & Record<string, string | undefined>, w: (SQL | undefined)[] = [];
    if (q.q && r.search.length) w.push(or(...r.search.map((k) => sql`${t[k]} LIKE ${like(q.q!)} ESCAPE '\\'`)));
    for (const f of filters) if (q[f.key]) w.push(eq(t[f.key]!, f.type === "bool" ? Number(q[f.key]) : q[f.key]!));
    const where = and(...w), d = db(c.env);
    const [rows, n] = await Promise.all([d.select().from(t).where(where).orderBy(r.desc ? desc(t[r.sort]!) : asc(t[r.sort]!), asc(t.id!)).limit(q.limit).offset(q.offset), d.select({ n: sql<number>`count(*)` }).from(t).where(where)]);
    return { rows: await withLabels(c, r, rows as Row[]), total: n[0]?.n ?? 0 };
  });
  records.post(path, { perm: r.write, ...opt, summary: `Create ${r.name}`, body }, async (c, { body: b }) => { const x = cleanBody(r, b as Row), rid = uid(r.name.slice(0, 3)); dup(r, x); await batch(c.env, [insert(c.env, r.name, { id: rid, created_at: c.now, updated_at: c.now, ...x }), ...sideEffects(c, r, rid, x), audit(c, `${r.name}.create`, r.name, rid, x)]); return { id: rid }; });
  records.patch(`${path}/:id`, { perm: r.write, ...opt, summary: `Edit ${r.name}`, body: patch }, async (c, { param, body: b }) => {
    const cur = await one(c.env, `SELECT * FROM ${r.name} WHERE id=?`, param("id")); if (!cur) throw notFound(); const x = cleanBody(r, b as Row); dup(r, { ...cur, ...x });
    if (!Object.keys(x).length) return; await batch(c.env, [update(c.env, r.name, param("id"), { ...x, updated_at: c.now }), ...sideEffects(c, r, param("id"), { ...cur, ...x }, cur), audit(c, `${r.name}.update`, r.name, param("id"), x)]);
  });
  if (r.remove !== "none") records.del(`${path}/:id`, { perm: r.write, ...opt, summary: `${r.remove === "delete" ? "Delete" : "Deactivate"} ${r.name}` }, async (c, { param }) => { const res = await batch(c.env, [r.remove === "delete" ? st(c.env, `DELETE FROM ${r.name} WHERE id=?`, param("id")) : st(c.env, `UPDATE ${r.name} SET active=0, updated_at=? WHERE id=?`, c.now, param("id")), audit(c, `${r.name}.${r.remove}`, r.name, param("id"))]); if (!res[0]!.meta.changes) throw notFound(); });
}
/** The few places where a plain record also moves something else, kept in the same transaction. */
function sideEffects(c: Ctx, r: Resource, rid: string, x: Row, before?: Row): D1PreparedStatement[] {
  if (r.name === "maintenance_records") return [st(c.env, "UPDATE equipment SET next_maintenance_on=COALESCE(?,next_maintenance_on), updated_at=? WHERE id=?", x.next_due_on, c.now, x.equipment_id)];
  if (r.name === "fleet_maintenance") return [st(c.env, "UPDATE fleet_vehicles SET next_maintenance_on=COALESCE(?1,next_maintenance_on), odometer_km=max(COALESCE(odometer_km,0),COALESCE(?2,0)), updated_at=?3 WHERE id=?4", x.next_due_on, x.odometer_km, c.now, x.fleet_vehicle_id)];
  if (r.name === "equipment" && (before?.team_id ?? null) !== (x.team_id ?? null)) return [insert(c.env, "equipment_assignments", { id: uid("eqa"), at: c.now, equipment_id: rid, team_id: x.team_id, actor_id: c.actor.id })];
  if (r.name === "employees" && x.status === "terminated") return [st(c.env, "UPDATE users SET active=0 WHERE employee_id=?", rid), st(c.env, "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE employee_id=?)", rid), st(c.env, "DELETE FROM team_members WHERE employee_id=?", rid)];
  return [];
}
