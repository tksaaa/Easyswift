import { approxTravel, validCoords, type LatLng } from "@easyswift/shared/geo";
import type { Env } from "../env";
import { all, ApiError, like } from "../lib";

export interface RouteResult { distance_m: number; duration_s: number; approximate: boolean; legs: { distance_m: number; duration_s: number }[]; geometry: { type: "LineString"; coordinates: number[][] } }
export interface RoutingProvider { name: string; route(points: LatLng[]): Promise<RouteResult> }
/** Deterministic stand-in: straight line scaled by a road factor. Every caller receives approximate=true. */
export const approximate: RoutingProvider = { name: "approximate", async route(p) {
  const legs = p.slice(1).map((b, i) => approxTravel(p[i]!, b));
  return { distance_m: legs.reduce((s, x) => s + x.distance_m, 0), duration_s: legs.reduce((s, x) => s + x.duration_s, 0), approximate: true, legs, geometry: { type: "LineString", coordinates: p.map((x) => [x.lng, x.lat]) } };
} };
/** Any OSRM-compatible server: self-hosted or a licensed provider. */
export const osrm = (base: string, key?: string, f: typeof fetch = fetch): RoutingProvider => ({ name: "osrm", async route(p) {
  const u = new URL(`${base.replace(/\/$/, "")}/route/v1/driving/${p.map((x) => `${x.lng},${x.lat}`).join(";")}`);
  u.searchParams.set("overview", "full"); u.searchParams.set("geometries", "geojson"); if (key) u.searchParams.set("api_key", key);
  const r = await f(u, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new ApiError(502, "routing_unavailable");
  const d = (await r.json()) as { code: string; routes?: { distance: number; duration: number; geometry: RouteResult["geometry"]; legs: { distance: number; duration: number }[] }[] }, x = d.routes?.[0];
  if (d.code !== "Ok" || !x) throw new ApiError(502, "routing_unavailable");
  return { distance_m: Math.round(x.distance), duration_s: Math.round(x.duration), approximate: false, geometry: x.geometry, legs: x.legs.map((l) => ({ distance_m: Math.round(l.distance), duration_s: Math.round(l.duration) })) };
} });
export const routing = (env: Env): RoutingProvider => (env.ROUTING_ADAPTER === "osrm" && env.ROUTING_URL ? osrm(env.ROUTING_URL, env.ROUTING_API_KEY) : approximate);

export interface Place { label_en: string; label_ar: string; lat: number; lng: number; provider: string }
export async function geocode(env: Env, q: string, f: typeof fetch = fetch): Promise<Place[]> {
  const local = (await all(env, "SELECT name_en,name_ar,lat,lng FROM districts WHERE active=1 AND lat IS NOT NULL AND (name_en LIKE ?1 ESCAPE '\\' OR name_ar LIKE ?1 ESCAPE '\\') LIMIT 5", like(q))).map((d) => ({ label_en: d.name_en, label_ar: d.name_ar, lat: d.lat, lng: d.lng, provider: "districts" }));
  if (env.GEOCODING_ADAPTER !== "nominatim" || !env.GEOCODING_URL) return local;
  try {
    const u = new URL(`${env.GEOCODING_URL.replace(/\/$/, "")}/search`);
    for (const [k, v] of Object.entries({ q, format: "jsonv2", limit: "5", countrycodes: "ae", viewbox: "55.0,24.45,56.0,23.9", ...(env.GEOCODING_API_KEY ? { key: env.GEOCODING_API_KEY } : {}) })) u.searchParams.set(k, v);
    const r = await f(u, { headers: { "user-agent": "business-operations-app/1.0" }, signal: AbortSignal.timeout(5000) }); if (!r.ok) return local;
    return [...local, ...((await r.json()) as { display_name: string; lat: string; lon: string }[]).map((x) => ({ label_en: x.display_name, label_ar: x.display_name, lat: Number(x.lat), lng: Number(x.lon), provider: "nominatim" })).filter((x) => validCoords(x.lat, x.lng))];
  } catch { return local; }
}
