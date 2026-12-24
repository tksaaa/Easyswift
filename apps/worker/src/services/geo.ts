import { latLngToCell } from "h3-js";
import { intersect } from "@turf/intersect";
import { union } from "@turf/union";
import { feature, featureCollection } from "@turf/helpers";
import { approxTravel, areaKm2, bbox, geometryError, nearestDistrict, resolveZone, validCoords, type Geometry, type LatLng, type ZoneLike } from "@easyswift/shared/geo";
import { all, audit, bad, batch, conflict, insert, notFound, one, st, uid, update, type Ctx, type Row } from "../lib";
import { dayOf } from "@easyswift/shared/time";
import { routing } from "../adapters/maps";
import { ruleFields } from "./visits";

export const H3_RES = 8; // about 0.7 km² per cell
export interface Located { lat: number | null; lng: number | null; h3: string | null; zone_id: string | null; coverage: "unknown" | "inside" | "outside"; district_id: string | null; district_estimated: number }
const parse = (z: Row) => ({ ...z, geometry: z.geometry ? JSON.parse(z.geometry) : null }) as unknown as ZoneLike;

/** Zone by polygon; district only as the nearest reference point, and flagged as an estimate. */
export async function locate(c: Ctx, p: { lat?: number | null; lng?: number | null }): Promise<Located> {
  if (p.lat == null || p.lng == null) return { lat: null, lng: null, h3: null, zone_id: null, coverage: "unknown", district_id: null, district_estimated: 0 };
  if (!validCoords(p.lat, p.lng)) throw bad("invalid_coordinates");
  const pt = { lat: p.lat, lng: p.lng };
  const [zones, any, ds] = await Promise.all([
    all(c.env, "SELECT * FROM zones WHERE active=1 AND geometry IS NOT NULL AND deleted_at IS NULL AND ? BETWEEN west AND east AND ? BETWEEN south AND north", p.lng, p.lat),
    one(c.env, "SELECT 1 x FROM zones WHERE active=1 AND geometry IS NOT NULL AND deleted_at IS NULL LIMIT 1"),
    all<{ id: string; lat: number; lng: number }>(c.env, "SELECT id,lat,lng FROM districts WHERE active=1 AND lat IS NOT NULL"),
  ]);
  const zone = resolveZone(pt, zones.map(parse)), near = nearestDistrict(pt, ds);
  return { ...pt, h3: latLngToCell(pt.lat, pt.lng, H3_RES), zone_id: zone?.id ?? null, coverage: zone ? "inside" : any ? "outside" : "unknown", district_id: near?.district.id ?? null, district_estimated: near ? 1 : 0 };
}

export interface ZoneInput { code?: string; name_en?: string; name_ar?: string; color?: string; priority?: number; geometry?: Geometry | null; active?: number; approved?: number; open_time?: string | null; close_time?: string | null; daily_capacity?: number | null; travel_fee_minor?: number; min_order_minor?: number }
function shape(g: Geometry | null | undefined): Row {
  if (g === undefined) return {};
  if (g === null) return { geometry: null, area_km2: null, west: null, south: null, east: null, north: null };
  const err = geometryError(g); if (err) throw bad(err);
  const [west, south, east, north] = bbox(g);
  return { geometry: JSON.stringify(g), area_km2: Math.round(areaKm2(g) * 100) / 100, west, south, east, north };
}
const zone = async (c: Ctx, id: string) => { const z = await one(c.env, "SELECT * FROM zones WHERE id=? AND deleted_at IS NULL", id); if (!z) throw notFound(); return z; };
export async function saveZone(c: Ctx, id: string | null, i: ZoneInput) {
  const { geometry, ...rest } = i, s = shape(geometry), current = id ? await zone(c, id) : null;
  const finalGeometry = geometry === undefined ? current?.geometry : geometry;
  if ((i.active ?? current?.active) && !finalGeometry) throw bad("zone_needs_geometry");
  const zid = id ?? uid("zone"), row: Row = { ...rest, ...s, updated_at: c.now, ...(geometry !== undefined ? { synthetic: 0 } : {}) };
  await batch(c.env, [id ? update(c.env, "zones", id, row) : insert(c.env, "zones", { id: zid, region_id: "reg_corridor", ...row }), audit(c, id ? "zone.update" : "zone.create", "zone", zid, { ...rest, geometry_changed: geometry !== undefined })]);
  if (id && (geometry !== undefined || i.approved !== undefined)) await reclassify(c, id);
  return zid;
}
/** A new boundary decides open, unreviewed bookings again. Confirmed visits keep what they were confirmed under. */
async function reclassify(c: Ctx, zoneId: string) {
  if (!(await one(c.env, "SELECT 1 x FROM geo_rules WHERE zone_id=? AND active=1", zoneId))) return;
  for (const o of await all(c.env, "SELECT id,lat,lng,scheduled_start,created_at FROM orders WHERE status IN ('draft','pending_confirmation') AND area_reviewed=0 AND lat IS NOT NULL ORDER BY created_at DESC LIMIT 200")) { const l = await locate(c, { lat: o.lat, lng: o.lng }), { fields } = await ruleFields(c, dayOf(o.scheduled_start ?? c.now), l); await update(c.env, "orders", o.id, { ...fields, zone_id: l.zone_id, coverage: l.coverage }).run(); }
}
export async function deleteZone(c: Ctx, id: string) {
  await zone(c, id);
  const used = await one(c.env, "SELECT (SELECT COUNT(*) FROM orders WHERE zone_id=?1) + (SELECT COUNT(*) FROM employees WHERE zone_id=?1) + (SELECT COUNT(*) FROM teams WHERE zone_id=?1) + (SELECT COUNT(*) FROM expenses WHERE zone_id=?1) + (SELECT COUNT(*) FROM geo_rules WHERE zone_id=?1) n", id);
  if (used!.n > 0) throw conflict("zone_in_use", { count: used!.n });
  await batch(c.env, [...retire(c, [id], null), audit(c, "zone.delete", "zone", id)]);
}
/** Retired zones keep their rows, so past orders still report under the zone they belonged to. */
const anchorFree = async (c: Ctx, ids: string[]) => { for (const i of ids) if (await one(c.env, "SELECT 1 x FROM geo_rules WHERE zone_id=?", i)) throw conflict("zone_anchors_rule"); };
const retire = (c: Ctx, ids: string[], to: string | null) => ids.flatMap((i) => [
  st(c.env, "UPDATE zones SET deleted_at=?, active=0, code=code||'~'||id WHERE id=?", c.now, i),
  ...["districts", "employees", "teams"].map((t) => st(c.env, `UPDATE ${t} SET zone_id=? WHERE zone_id=?`, to, i)),
]);
export async function mergeZones(c: Ctx, ids: string[], name: { code: string; name_en: string; name_ar: string }) {
  if (new Set(ids).size < 2) throw bad("merge_needs_two");
  const zs = await Promise.all([...new Set(ids)].map((i) => zone(c, i)));
  if (zs.some((z) => !z.geometry)) throw bad("zone_needs_geometry");
  await anchorFree(c, ids);
  const g = union(featureCollection(zs.map((z) => feature(JSON.parse(z.geometry) as Geometry))))?.geometry as Geometry;
  const nid = uid("zone"), z0 = zs[0]!;
  await batch(c.env, [insert(c.env, "zones", { id: nid, region_id: z0.region_id, ...name, color: z0.color, priority: z0.priority, active: z0.active, travel_fee_minor: Math.max(...zs.map((z) => z.travel_fee_minor)), min_order_minor: z0.min_order_minor, open_time: z0.open_time, close_time: z0.close_time, synthetic: z0.synthetic, ...shape(g) }), ...retire(c, zs.map((z) => z.id), nid), audit(c, "zone.merge", "zone", nid, { from: ids })]);
  return nid;
}
/** Cuts a zone along the infinite line through a and b by intersecting it with the half-plane on each side. */
export async function splitZone(c: Ctx, id: string, a: LatLng, b: LatLng) {
  const z = await zone(c, id); await anchorFree(c, [id]); if (!z.geometry) throw bad("zone_needs_geometry");
  const dx = b.lng - a.lng, dy = b.lat - a.lat, len = Math.hypot(dx, dy);
  if (len < 1e-6) throw bad("split_line_invalid");
  const g = JSON.parse(z.geometry) as Geometry, k = 20 / len, far = 20;
  const half = (s: 1 | -1): Geometry => {
    const p1 = [a.lng - dx * k, a.lat - dy * k] as const, p2 = [b.lng + dx * k, b.lat + dy * k] as const, nx = (-dy / len) * far * s, ny = (dx / len) * far * s;
    return { type: "Polygon", coordinates: [[[...p1], [...p2], [p2[0] + nx, p2[1] + ny], [p1[0] + nx, p1[1] + ny], [...p1]]] };
  };
  const parts = ([1, -1] as const).map((s) => intersect(featureCollection([feature(g), feature(half(s))]))?.geometry as Geometry | undefined);
  if (parts.some((p) => !p || areaKm2(p) < 0.01)) throw bad("split_line_misses_zone");
  const ids = [uid("zone"), uid("zone")];
  await batch(c.env, [...parts.map((p, i) => insert(c.env, "zones", { id: ids[i], region_id: z.region_id, code: `${z.code}${"AB"[i]}`, name_en: `${z.name_en} ${"AB"[i]}`, name_ar: `${z.name_ar} ${"أب"[i]}`, color: z.color, priority: z.priority, active: z.active, travel_fee_minor: z.travel_fee_minor, min_order_minor: z.min_order_minor, open_time: z.open_time, close_time: z.close_time, synthetic: z.synthetic, ...shape(p!) })), ...retire(c, [id], null), audit(c, "zone.split", "zone", id, { into: ids })]);
  return ids;
}

/** Road estimate with a day-long cache; falls back to a labelled approximation if the provider fails. */
export async function travel(c: Ctx, a: LatLng, b: LatLng): Promise<{ distance_m: number; duration_s: number; approximate: boolean; provider: string }> {
  const r = routing(c.env), k = `${r.name}:${[a.lat, a.lng, b.lat, b.lng].map((x) => x.toFixed(4)).join(",")}`;
  const hit = await one(c.env, "SELECT * FROM travel_estimates WHERE key=? AND expires_at>?", k, c.now);
  if (hit) return { distance_m: hit.distance_m, duration_s: hit.duration_s, approximate: !!hit.approximate, provider: hit.provider };
  try {
    const x = await r.route([a, b]);
    await st(c.env, "INSERT INTO travel_estimates (key,distance_m,duration_s,provider,approximate,expires_at) VALUES (?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET distance_m=excluded.distance_m,duration_s=excluded.duration_s,expires_at=excluded.expires_at", k, x.distance_m, x.duration_s, r.name, x.approximate ? 1 : 0, c.now + 86400_000).run();
    return { distance_m: x.distance_m, duration_s: x.duration_s, approximate: x.approximate, provider: r.name };
  } catch { return { ...approxTravel(a, b), approximate: true, provider: "approximate" }; }
}
