import type { MultiPolygon, Polygon, Position } from "geojson";
export type Geometry = Polygon | MultiPolygon;
export interface LatLng { lat: number; lng: number }

/** Opening viewport of the operations map: Al Khaznah to the eastern edge of Al Ain. A view, not a service boundary. */
export const CORRIDOR_VIEW: [number, number, number, number] = [55.08, 24.0, 55.98, 24.38];
/** Loose UAE envelope used only to flag suspicious pins for review. */
const UAE: [number, number, number, number] = [51.0, 22.6, 56.5, 26.2];

export const validCoords = (lat: unknown, lng: unknown): boolean => typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
export const inUae = (p: LatLng) => p.lng >= UAE[0] && p.lng <= UAE[2] && p.lat >= UAE[1] && p.lat <= UAE[3];

const rad = Math.PI / 180, R = 6371_008.8;
export function haversine(a: LatLng, b: LatLng): number {
  const s = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
const polys = (g: Geometry): Position[][][] => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);

function inRing(p: LatLng, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number], [xj, yj] = ring[j] as [number, number];
    // points on an edge count as inside, so shared borders are never "outside coverage"
    const cross = (p.lng - xi) * (yj - yi) - (p.lat - yi) * (xj - xi);
    if (Math.abs(cross) < 1e-12 && p.lng >= Math.min(xi, xj) && p.lng <= Math.max(xi, xj) && p.lat >= Math.min(yi, yj) && p.lat <= Math.max(yi, yj)) return true;
    if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const pointInGeometry = (p: LatLng, g: Geometry) => polys(g).some(([outer, ...holes]) => !!outer && inRing(p, outer) && !holes.some((h) => inRing(p, h)));

export function bbox(g: Geometry): [number, number, number, number] {
  let w = 180, s = 90, e = -180, n = -90;
  for (const poly of polys(g)) for (const [x, y] of (poly[0] ?? []) as [number, number][]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [w, s, e, n];
}
function ringArea(ring: Position[]): number {
  let t = 0;
  for (let i = 0; i < ring.length - 1; i++) { const [x1, y1] = ring[i] as [number, number], [x2, y2] = ring[i + 1] as [number, number]; t += (x2 - x1) * rad * (2 + Math.sin(y1 * rad) + Math.sin(y2 * rad)); }
  return Math.abs((t * R * R) / 2);
}
export const areaKm2 = (g: Geometry) => polys(g).reduce((s, [o, ...h]) => s + ringArea(o ?? []) - h.reduce((a, r) => a + ringArea(r), 0), 0) / 1e6;

const orient = (a: Position, b: Position, c: Position) => Math.sign((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!));
function selfIntersects(ring: Position[]): boolean {
  const n = ring.length - 1;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = ring[i]!, b = ring[i + 1]!, c = ring[j]!, d = ring[j + 1]!;
    if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) return true;
  }
  return false;
}
/** Returns null when valid, otherwise a stable error code. */
export function geometryError(g: unknown): string | null {
  const x = g as Geometry | null;
  if (!x || (x.type !== "Polygon" && x.type !== "MultiPolygon") || !Array.isArray(x.coordinates)) return "geometry_type";
  let points = 0;
  for (const poly of polys(x)) {
    if (!Array.isArray(poly) || !poly.length) return "geometry_empty";
    for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 4) return "geometry_ring_short";
      points += ring.length;
      if (points > 2000) return "geometry_too_complex";
      for (const p of ring) if (!Array.isArray(p) || !validCoords(p[1], p[0])) return "geometry_coords";
      const f = ring[0]!, l = ring[ring.length - 1]!;
      if (f[0] !== l[0] || f[1] !== l[1]) return "geometry_open_ring";
      if (selfIntersects(ring)) return "geometry_self_intersection";
    }
  }
  return areaKm2(x) < 0.001 ? "geometry_empty" : null;
}

export interface ZoneLike { id: string; code: string; priority: number; area_km2: number | null; geometry: Geometry | null; active: number }
/** Overlaps resolve the same way every time: priority, then the smaller zone, then code. */
export function resolveZone<Z extends ZoneLike>(p: LatLng, zones: Z[]): Z | null {
  return zones.filter((z) => z.active && z.geometry && pointInGeometry(p, z.geometry))
    .sort((a, b) => b.priority - a.priority || (a.area_km2 ?? 0) - (b.area_km2 ?? 0) || a.code.localeCompare(b.code))[0] ?? null;
}
export function nearestDistrict<D extends { lat: number | null; lng: number | null }>(p: LatLng, ds: D[], maxM = 6000): { district: D; distance_m: number } | null {
  let best: { district: D; distance_m: number } | null = null;
  for (const d of ds) if (d.lat != null && d.lng != null) { const m = haversine(p, { lat: d.lat, lng: d.lng }); if (m <= maxM && (!best || m < best.distance_m)) best = { district: d, distance_m: m }; }
  return best;
}

/** Reads coordinates written inside a map link. It never opens the link, so there is no SSRF surface; short links return null. */
export function parseMapLink(text: string): LatLng | null {
  const url = text.match(/https?:\/\/[^\s]+/i)?.[0];
  if (!url || url.length > 2000) return null;
  let u: URL; try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!/^(www\.|maps\.)?google\.(com|ae|com\.[a-z]{2})$/.test(host) && !["maps.apple.com", "www.openstreetmap.org", "openstreetmap.org", "waze.com", "www.waze.com", "ul.waze.com"].includes(host)) return null;
  const num = "(-?\\d{1,3}(?:\\.\\d+)?)";
  let href = u.href; try { href = decodeURIComponent(href); } catch { /* keep encoded */ }
  // the pin (!3d..!4d) is more exact than the camera position (@lat,lng)
  const m = href.match(new RegExp(`!3d${num}!4d${num}`)) ?? href.match(new RegExp(`[?&](?:q|query|ll|sll|destination|daddr)=(?:loc:)?${num},\\s*${num}`)) ?? href.match(new RegExp(`@${num},${num}`)) ?? (host.includes("openstreetmap") ? href.match(new RegExp(`mlat=${num}&mlon=${num}`)) : null);
  if (!m) return null;
  const p = { lat: Number(m[1]), lng: Number(m[2]) };
  return validCoords(p.lat, p.lng) ? p : null;
}

/** Deterministic planning estimate used when no road router is configured. Always labelled approximate. */
export const ROAD_FACTOR = 1.35, AVG_SPEED_KMH = 55;
export function approxTravel(a: LatLng, b: LatLng) { const d = Math.round(haversine(a, b) * ROAD_FACTOR); return { distance_m: d, duration_s: Math.round(d / ((AVG_SPEED_KMH * 1000) / 3600)) + (d > 0 ? 120 : 0) }; }
/** Fuel cost in fils from metres, litres/100km and fils per litre. */
export const fuelCostMinor = (m: number, l100: number, filsPerLitre: number) => Math.round((m / 100_000) * l100 * filsPerLitre);
