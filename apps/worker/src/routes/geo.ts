import { z } from "zod";
import { CORRIDOR_VIEW, parseMapLink, type Geometry } from "@easyswift/shared/geo";
import { PRESETS } from "@easyswift/shared/time";
import { geocode } from "../adapters/maps";
import { day, id, router } from "../http";
import { all, bad, batch, audit, one, rateLimit, st } from "../lib";
import { deleteZone, locate, mergeZones, saveZone, splitZone } from "../services/geo";

export const geoRoutes = router();
const r = geoRoutes, hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(), pt = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }), bit = z.preprocess((v) => (v === true ? 1 : v === false ? 0 : v), z.union([z.literal(0), z.literal(1)])), fils = z.number().int().min(0).max(10_000_000);
const zone = z.object({ code: z.string().trim().min(1).max(20), name_en: z.string().trim().min(1).max(120), name_ar: z.string().trim().min(1).max(120), color: z.string().regex(/^#[0-9a-f]{6}$/i), priority: z.number().int().min(-100).max(100), geometry: z.custom<Geometry | null>((v) => v === null || (typeof v === "object" && v !== undefined)), active: bit, approved: bit, open_time: hhmm, close_time: hhmm, daily_capacity: z.number().int().min(1).max(1000).nullable(), travel_fee_minor: fils, min_order_minor: fils }).partial();

r.get("/geo/view", { perm: "session", summary: "Map viewport and zones" }, async (c) => {
  if (!["geo.read", "orders.read", "team.portal"].some((p) => c.actor.permissions.has(p))) throw bad("forbidden");
  const zones = await all(c.env, "SELECT * FROM zones WHERE deleted_at IS NULL ORDER BY code"), box = zones.filter((z) => z.active && z.geometry), region = await one(c.env, "SELECT west,south,east,north FROM operating_regions WHERE active=1 ORDER BY created_at LIMIT 1");
  const base = region ? [region.west, region.south, region.east, region.north] : CORRIDOR_VIEW; // always show at least the whole corridor
  return { bounds: [Math.min(base[0]!, ...box.map((z) => z.west)), Math.min(base[1]!, ...box.map((z) => z.south)), Math.max(base[2]!, ...box.map((z) => z.east)), Math.max(base[3]!, ...box.map((z) => z.north))], approved: box.length > 0 && box.every((z) => z.approved), zones: zones.map((z) => ({ ...z, geometry: z.geometry ? JSON.parse(z.geometry) : null })), districts: await all(c.env, "SELECT id,name_en,name_ar,lat,lng,zone_id,verified,source FROM districts WHERE active=1 ORDER BY name_en") };
});
r.get("/geo/search", { perm: "orders.read", summary: "Find a place", query: z.object({ q: z.string().trim().min(2).max(100) }) }, async (c, { query }) => { await rateLimit(c.env, "geo:" + c.actor.id, 60, 60_000, c.now); return { rows: await geocode(c.env, query.q) }; });
r.post("/geo/parse-link", { perm: "orders.read", summary: "Read coordinates written in a map link. The link is never opened", body: z.object({ text: z.string().max(3000) }) }, (_c, { body }) => { const p = parseMapLink(body.text); if (!p) throw bad("map_link_unreadable"); return p; });
r.post("/geo/locate", { perm: "orders.read", summary: "Zone, coverage and nearest district of a point", body: pt }, (c, { body }) => locate(c, body));
r.post("/geo/zones", { perm: "geo.write", summary: "Create a zone", body: zone.required({ code: true, name_en: true, name_ar: true }) }, async (c, { body }) => ({ id: await saveZone(c, null, body) }));
r.post("/geo/zones/merge", { perm: "geo.write", summary: "Merge zones into a new one", body: z.object({ ids: z.array(id).min(2).max(10), code: z.string().trim().min(1).max(20), name_en: z.string().trim().min(1).max(120), name_ar: z.string().trim().min(1).max(120) }) }, async (c, { body: { ids, ...n } }) => ({ id: await mergeZones(c, ids, n) }));
r.post("/geo/zones/:id/split", { perm: "geo.write", summary: "Split a zone along a line", body: z.object({ a: pt, b: pt }) }, async (c, { param, body }) => ({ ids: await splitZone(c, param("id"), body.a, body.b) }));
r.patch("/geo/zones/:id", { perm: "geo.write", summary: "Edit a zone or its boundary", body: zone }, async (c, { param, body }) => { await saveZone(c, param("id"), body); });
r.del("/geo/zones/:id", { perm: "geo.write", summary: "Delete an unused zone" }, (c, { param }) => deleteZone(c, param("id")));
r.get("/geo/zones/:id/links", { perm: "geo.read", summary: "Districts, teams, people and services tied to a zone" }, async (c, { param }) => { const x = param("id"); return { districts: (await all(c.env, "SELECT id FROM districts WHERE zone_id=?", x)).map((v) => v.id), teams: (await all(c.env, "SELECT id FROM teams WHERE zone_id=?", x)).map((v) => v.id), employees: (await all(c.env, "SELECT id FROM employees WHERE zone_id=?", x)).map((v) => v.id), unavailable: (await all(c.env, "SELECT service_id FROM zone_services WHERE zone_id=? AND available=0", x)).map((v) => v.service_id) }; });
r.put("/geo/zones/:id/links", { perm: "geo.write", summary: "Set what belongs to a zone", body: z.object({ districts: z.array(id).max(200), teams: z.array(id).max(200), employees: z.array(id).max(500), unavailable: z.array(id).max(200) }) }, async (c, { param, body }) => {
  const x = param("id"), set = (t: string, ids: string[]) => [st(c.env, `UPDATE ${t} SET zone_id=NULL WHERE zone_id=?`, x), st(c.env, `UPDATE ${t} SET zone_id=? WHERE id IN (SELECT value FROM json_each(?))`, x, JSON.stringify(ids))];
  await batch(c.env, [...set("districts", body.districts), ...set("teams", body.teams), ...set("employees", body.employees), st(c.env, "DELETE FROM zone_services WHERE zone_id=?", x), st(c.env, "INSERT INTO zone_services (zone_id,service_id,available) SELECT ?,value,0 FROM json_each(?)", x, JSON.stringify(body.unavailable)), audit(c, "zone.links", "zone", x)]);
});
export const rangeQ = z.object({ preset: z.enum(PRESETS).default("last30"), from: day.optional(), to: day.optional() });
