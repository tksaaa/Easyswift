import { approxTravel, fuelCostMinor, type LatLng } from "@easyswift/shared/geo";
import { batchOrders } from "@easyswift/shared/insight";
import { slotsFor } from "@easyswift/shared/orders";
import { DAY, dayOf, dayStart } from "@easyswift/shared/time";
import { routing } from "../adapters/maps";
import { all, ApiError, audit, bad, batch, insert, log, notFound, one, run, st, uid, type Ctx, type Row } from "../lib";
import { travel } from "./geo";
import { assign, scheduleProblems } from "./orders";
import { getSettings } from "./settings";

const dayOrders = (c: Ctx, day: string) => all(c.env, "SELECT id,ref,status,scheduled_start,scheduled_end,lat,lng,zone_id,employee_id,team_id,priority FROM orders WHERE scheduled_start>=? AND scheduled_start<? AND status NOT IN ('draft','pending_confirmation','cancelled') ORDER BY scheduled_start", dayStart(day), dayStart(day) + DAY);
const pt = (o: Row): LatLng | null => (o.lat == null ? null : { lat: o.lat, lng: o.lng });

/** Ranks who could take each unassigned order. Nothing is applied here; a dispatcher confirms. */
export async function recommend(c: Ctx, day: string) {
  const s = await getSettings(c.env), orders = await dayOrders(c, day), open = orders.filter((o) => ["confirmed", "scheduled"].includes(o.status)), buffer = s.travel_buffer_min * 60_000;
  const [teams, emps] = await Promise.all([all(c.env, "SELECT t.id,t.name,t.zone_id,t.daily_capacity,(SELECT COUNT(*) FROM team_members m WHERE m.team_id=t.id) members FROM teams t WHERE t.active=1 AND t.available=1"), all(c.env, "SELECT id,name,zone_id FROM employees WHERE status='active' AND available=1 AND id NOT IN (SELECT employee_id FROM team_members)")]);
  const who = [...teams.map((t) => ({ kind: "team" as const, ...t })), ...emps.map((e) => ({ kind: "employee" as const, members: 1, daily_capacity: 10, ...e }))] as (Row & { kind: "team" | "employee" })[];
  const busy = new Map<string, Set<number>>(); for (const x of await all(c.env, "SELECT resource,slot FROM resource_slots WHERE slot>=? AND slot<?", dayStart(day) / 900_000, (dayStart(day) + DAY) / 900_000)) (busy.get(x.resource) ?? busy.set(x.resource, new Set()).get(x.resource)!).add(x.slot);
  const out: Row[] = [];
  for (const o of open.slice(0, 40)) {
    const options: Row[] = [], need = slotsFor(o.scheduled_start, o.scheduled_end + buffer), here = pt(o);
    for (const w of who) {
      if (w.kind === "team" && !w.members) continue;
      const key = (w.kind === "team" ? "t:" : "e:") + w.id; if (need.some((x) => busy.get(key)?.has(x))) continue;
      const jobs = orders.filter((x) => x[`${w.kind}_id`] === w.id), prev = jobs.filter((x) => x.scheduled_end <= o.scheduled_start).at(-1), from = prev && pt(prev);
      const trip = here && from ? approxTravel(from, here) : null;
      if (trip && prev && prev.scheduled_end + trip.duration_s * 1000 > o.scheduled_start) continue;
      const problems = await scheduleProblems(c, o, o.scheduled_start, o.scheduled_end, w.kind === "team" ? { team_id: w.id } : { employee_id: w.id }); if (problems.length) continue;
      const load = jobs.length / (w.daily_capacity || 8), zone = !!o.zone_id && w.zone_id === o.zone_id;
      options.push({ kind: w.kind, id: w.id, name: w.name, score: Math.round(100 - (trip ? Math.min(40, trip.distance_m / 1000) : 15) - load * 30 + (zone ? 20 : 0)), reasons: { same_zone: zone, jobs_today: jobs.length, distance_m: trip?.distance_m ?? null } });
    }
    out.push({ order: { id: o.id, ref: o.ref, start: o.scheduled_start, end: o.scheduled_end, zone_id: o.zone_id, located: !!here }, options: options.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 3) });
  }
  const located = open.filter((o) => o.lat != null), batches = batchOrders(located.map((o) => ({ id: o.id, lat: o.lat, lng: o.lng, start: o.scheduled_start, end: o.scheduled_end })), s.batch_max_leg_m);
  return { day, approximate: true, orders: out, batches: batches.map((b) => ({ ...b, orders: b.ids.map((i) => { const o = open.find((x) => x.id === i)!; return { id: o.id, ref: o.ref, start: o.scheduled_start }; }) })) };
}
/** Assigns one by one and reports each result, because one conflict should not undo the others. */
export async function assignMany(c: Ctx, items: { order_id: string; employee_id?: string | null; team_id?: string | null }[], source: string) {
  const out: Row[] = [];
  for (const i of items) try { await assign(c, i.order_id, i, { source }); await estimateTravel(c, i.order_id); out.push({ order_id: i.order_id, ok: true }); } catch (e) { if (!(e instanceof ApiError)) throw e; out.push({ order_id: i.order_id, ok: false, error: e.code, detail: e.detail }); }
  return out;
}
/** Distance from the same crew's previous stop that day. The first stop has no known origin, so it stays empty. */
export async function estimateTravel(c: Ctx, id: string) {
  const o = await one(c.env, "SELECT * FROM orders WHERE id=?", id); if (!o || o.lat == null || !o.scheduled_start) return;
  const p = await one(c.env, "SELECT lat,lng FROM orders WHERE id<>?1 AND lat IS NOT NULL AND status<>'cancelled' AND scheduled_start>=?2 AND scheduled_start<?3 AND ((?4 IS NOT NULL AND team_id=?4) OR (?5 IS NOT NULL AND employee_id=?5)) ORDER BY scheduled_start DESC LIMIT 1", id, dayStart(dayOf(o.scheduled_start)), o.scheduled_start, o.team_id, o.employee_id);
  if (!p) { await run(c.env, "UPDATE orders SET travel_distance_m=NULL, travel_duration_s=NULL WHERE id=?", id); return; }
  const t = await travel(c, { lat: p.lat, lng: p.lng }, { lat: o.lat, lng: o.lng });
  await run(c.env, "UPDATE orders SET travel_distance_m=?, travel_duration_s=?, travel_estimated=? WHERE id=?", t.distance_m, t.duration_s, t.approximate ? 1 : 0, id);
}

/* ── Route planning ── */
async function measure(c: Ctx, stops: Row[]) {
  const s = await getSettings(c.env), pts = stops.map((x) => ({ lat: x.lat, lng: x.lng }));
  if (pts.length < 2) return { distance_m: 0, duration_s: 0, approximate: true, legs: [], geometry: { type: "LineString", coordinates: pts.map((p) => [p.lng, p.lat]) }, provider: routing(c.env).name, fuel_cost_minor: null };
  const p = routing(c.env); let r, provider = p.name; try { r = await p.route(pts); } catch { log("warn", "routing_fallback", { cid: c.cid }); const legs = pts.slice(1).map((b, i) => approxTravel(pts[i]!, b)); r = { distance_m: legs.reduce((a, x) => a + x.distance_m, 0), duration_s: legs.reduce((a, x) => a + x.duration_s, 0), approximate: true, legs, geometry: { type: "LineString", coordinates: pts.map((q) => [q.lng, q.lat]) } }; provider = "approximate"; }
  return { ...r, provider, fuel_cost_minor: s.fuel_l_per_100km && s.fuel_price_fils ? fuelCostMinor(r.distance_m, s.fuel_l_per_100km, s.fuel_price_fils) : null };
}
const late = (stops: Row[], legs: { duration_s: number }[]) => stops.slice(1).filter((x, i) => stops[i]!.scheduled_end + (legs[i]?.duration_s ?? 0) * 1000 > x.scheduled_start).map((x) => x.id);
const loadStops = async (c: Ctx, ids: string[]) => { const rows = await all(c.env, "SELECT o.id,o.ref,o.lat,o.lng,o.address,o.scheduled_start,o.scheduled_end,o.status,d.name_en district_en,d.name_ar district_ar FROM orders o LEFT JOIN districts d ON d.id=o.district_id WHERE o.id IN (SELECT value FROM json_each(?))", JSON.stringify(ids)); return ids.map((i) => rows.find((r) => r.id === i)).filter((r): r is Row => !!r); };
/** Two candidate orders to compare: the promised appointment order, and a nearest-next heuristic. Neither moves an appointment. */
export async function compareRoutes(c: Ctx, f: { day: string; team_id?: string; employee_id?: string; order_ids?: string[] }) {
  const ids = f.order_ids ?? (await dayOrders(c, f.day)).filter((o) => o.status !== "completed" && (f.team_id ? o.team_id === f.team_id : f.employee_id ? o.employee_id === f.employee_id : true)).map((o) => o.id);
  const every = await loadStops(c, ids.slice(0, 25)), stops = every.filter((o) => o.lat != null), time = f.order_ids ? stops : [...stops].sort((a, b) => a.scheduled_start - b.scheduled_start), near: Row[] = [], left = [...time];
  if (left.length) near.push(left.shift()!);
  while (left.length) { const last = near.at(-1)!; let k = 0; for (let i = 1; i < left.length; i++) if (approxTravel(pt(last)!, pt(left[i]!)!).distance_m < approxTravel(pt(last)!, pt(left[k]!)!).distance_m) k = i; near.push(left.splice(k, 1)[0]!); }
  const mk = async (id: string, st0: Row[]) => { const m = await measure(c, st0); return { id, stops: st0, ...m, late: late(st0, m.legs) }; };
  return { unlocated: every.filter((o) => o.lat == null).map((o) => ({ id: o.id, ref: o.ref })), options: stops.length ? [await mk(f.order_ids ? "manual" : "appointments", time), ...(!f.order_ids && stops.length > 2 ? [await mk("nearest", near)] : [])] : [] };
}
export async function savePlan(c: Ctx, f: { day: string; name?: string; team_id?: string | null; employee_id?: string | null; order_ids: string[] }) {
  if (new Set(f.order_ids).size !== f.order_ids.length) throw bad("duplicate");
  const stops = await loadStops(c, f.order_ids); if (stops.length !== f.order_ids.length) throw notFound(); if (stops.some((s) => s.lat == null)) throw bad("location_required");
  const m = await measure(c, stops), id = uid("rte");
  await batch(c.env, [insert(c.env, "route_plans", { id, day: f.day, name: f.name, team_id: f.team_id, employee_id: f.employee_id, status: "planned", provider: m.provider, approximate: m.approximate ? 1 : 0, distance_m: m.distance_m, duration_s: m.duration_s, fuel_cost_minor: m.fuel_cost_minor ?? 0, geometry: JSON.stringify(m.geometry), created_by: c.actor.id }),
    ...stops.flatMap((s, i) => { const l = i ? m.legs[i - 1] : null; return [insert(c.env, "route_stops", { id: uid("stp"), plan_id: id, order_id: s.id, seq: i + 1, distance_m: l?.distance_m ?? 0, duration_s: l?.duration_s ?? 0 }), l ? st(c.env, "UPDATE orders SET travel_distance_m=?, travel_duration_s=?, travel_estimated=? WHERE id=?", l.distance_m, l.duration_s, m.approximate ? 1 : 0, s.id) : null]; }), audit(c, "route.save", "route_plan", id, { stops: stops.length })]);
  return id;
}
export async function plans(c: Ctx, day: string, only?: { employee_id: string }) {
  const p = await all(c.env, "SELECT p.*,t.name team_name,e.name employee_name FROM route_plans p LEFT JOIN teams t ON t.id=p.team_id LEFT JOIN employees e ON e.id=p.employee_id WHERE p.day=?1 AND (?2 IS NULL OR p.employee_id=?2 OR p.team_id IN (SELECT team_id FROM team_members WHERE employee_id=?2)) ORDER BY p.created_at DESC", day, only?.employee_id ?? null);
  return Promise.all(p.map(async (x) => ({ ...x, geometry: JSON.parse(x.geometry), stops: await all(c.env, "SELECT s.seq,s.distance_m,s.duration_s,o.id,o.ref,o.lat,o.lng,o.address,o.scheduled_start,o.status FROM route_stops s JOIN orders o ON o.id=s.order_id WHERE s.plan_id=? ORDER BY s.seq", x.id) })));
}
