import * as ML from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Feature, FeatureCollection, LineString, Position } from "geojson";
import { CORRIDOR_VIEW, type Geometry } from "@easyswift/shared/geo";
import { STATUS_COLOR, type OrderStatus } from "@easyswift/shared/orders";
import { STAGE_COLOR, type Stage } from "@easyswift/shared/stages";
import type { Row } from "../lib/api";
import { useLatest } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useSession } from "../lib/session";
import { cn, Note } from "./ui";

ML.setWorkerUrl(workerUrl);
void ML.setRTLTextPlugin(location.origin + "/rtl-text.js", true).catch(() => { /* Arabic place names fall back to unshaped text */ });

export interface MapZone { id: string; code: string; name_en: string; name_ar: string; color: string; geometry: Geometry | null; active: number; approved: number }
export interface MapProps {
  className?: string; bounds?: [number, number, number, number]; zones?: MapZone[]; points?: Row[]; selected?: string | null; onSelect?: (ids: string[]) => void;
  heat?: FeatureCollection | null; heatMax?: number; heatLabel?: (v: number) => string; lines?: { id: string; geometry: LineString; color: string }[]; stops?: { lat: number; lng: number; n: number; color: string }[];
  /** A single pin the person can place or drag. */ pin?: { lat: number; lng: number } | null; onPin?: (p: { lat: number; lng: number }) => void;
  /** An editable ring of [lng, lat] corners without the repeated closing point. */ ring?: Position[] | null; onRing?: (r: Position[]) => void; closed?: boolean;
  onZone?: (id: string) => void; focus?: { lat: number; lng: number; z?: number } | null; children?: ReactNode; layers?: { zones?: boolean; points?: boolean; heatmap?: boolean };
  /** Short lines shown while the pointer rests on a marker. */ pointTip?: (id: string) => string[] | null;
}
const SYMBOL: Record<OrderStatus, string> = { draft: "…", pending_confirmation: "?", confirmed: "✓", scheduled: "◷", assigned: "●", on_the_way: "➤", arrived: "⚑", washing: "≈", quality_check: "★", completed: "✔", cancelled: "✕" };
export const statusSymbol = (s: string) => SYMBOL[s as OrderStatus] ?? "•";
/** Icons are drawn here, so markers keep working when the tile provider or its fonts do not. */
function draw(size: number, paint: (c: CanvasRenderingContext2D) => void) { const k = 2, el = document.createElement("canvas"); el.width = el.height = size * k; const c = el.getContext("2d")!; c.scale(k, k); c.textAlign = "center"; c.textBaseline = "middle"; paint(c); return c.getImageData(0, 0, size * k, size * k); }
function image(id: string): ImageData | null {
  const [kind, a, b, cars] = id.split("|"), many = Number(cars) > 1;
  if (kind === "st") return draw(many ? 42 : 30, (c) => { if (many) c.translate(4, 8); c.beginPath(); c.arc(15, 15, 13, 0, 7); c.fillStyle = "#fff"; c.fill(); c.beginPath(); c.arc(15, 15, 11, 0, 7); c.fillStyle = b === "1" ? "#cf3a3a" : (STATUS_COLOR[a as OrderStatus] ?? "#7b8494"); c.fill(); c.fillStyle = "#fff"; c.font = "700 13px system-ui"; c.fillText(b === "1" ? "!" : statusSymbol(a!), 15, 15.5); if (many) { c.beginPath(); c.arc(28, 2, 8.5, 0, 7); c.fillStyle = "#edbf69"; c.fill(); c.lineWidth = 1.5; c.strokeStyle = "#fff"; c.stroke(); c.fillStyle = "#172f59"; c.font = "700 11px system-ui"; c.fillText(cars!, 28, 2.5); } });
  if (kind === "sg") return draw(many ? 44 : 34, (c) => { // colour, shape and symbol all say the stage, so colour alone is never needed
    if (many) c.translate(4, 8); c.beginPath(); if (a === "washing") c.roundRect(3, 3, 28, 28, 8); else c.arc(17, 17, 14, 0, 7); c.fillStyle = "#fff"; c.fill(); c.beginPath(); if (a === "washing") c.roundRect(5, 5, 24, 24, 6); else c.arc(17, 17, 12, 0, 7); c.fillStyle = STAGE_COLOR[a as Stage] ?? "#7b8494"; c.fill(); c.fillStyle = "#fff"; c.font = "700 14px system-ui"; c.fillText(a === "washing" ? "≈" : a === "completed" ? "✔" : a === "cancelled" ? "✕" : "●", 17, 17.5);
    if (b === "1") { c.beginPath(); c.arc(27, 27, 6, 0, 7); c.fillStyle = "#cf3a3a"; c.fill(); c.lineWidth = 1.5; c.strokeStyle = "#fff"; c.stroke(); c.fillStyle = "#fff"; c.font = "700 9px system-ui"; c.fillText("!", 27, 27.5); }
    if (many) { c.beginPath(); c.arc(30, 2, 8.5, 0, 7); c.fillStyle = "#edbf69"; c.fill(); c.lineWidth = 1.5; c.strokeStyle = "#fff"; c.stroke(); c.fillStyle = "#172f59"; c.font = "700 11px system-ui"; c.fillText(cars!, 30, 2.5); } });
  if (kind === "cl") { const n = Number(a), r = n > 99 ? 22 : n > 9 ? 19 : 16, s = r * 2 + 4; return draw(s, (c) => { c.beginPath(); c.arc(s / 2, s / 2, r + 1, 0, 7); c.fillStyle = "#edbf69"; c.fill(); c.beginPath(); c.arc(s / 2, s / 2, r - 2, 0, 7); c.fillStyle = "#172f59"; c.fill(); c.fillStyle = "#fff"; c.font = "700 13px system-ui"; c.fillText(n > 999 ? "999+" : String(n), s / 2, s / 2 + 0.5); }); }
  return null;
}
const fc = (features: Feature[]): FeatureCollection => ({ type: "FeatureCollection", features });
const BLANK: ML.StyleSpecification = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#e4e9f2" } }] };

export default function MapView(p: MapProps) {
  const box = useRef<HTMLDivElement>(null), ref = useRef<ML.Map | null>(null), [ready, setReady] = useState(0), [broken, setBroken] = useState(false), s = useSession(), i = useI18n(), live = useLatest(p);
  useEffect(() => {
    const style = s.settings.map_style_url || BLANK; let fell = false, loaded = false;
    const m = new ML.Map({ container: box.current!, style, bounds: live.current.bounds ?? CORRIDOR_VIEW, fitBoundsOptions: { padding: 24 }, attributionControl: { compact: true, customAttribution: typeof style === "string" && style.includes("openfreemap") ? undefined : s.settings.map_attribution || undefined }, maxPitch: 0, dragRotate: false, locale: { "NavigationControl.ZoomIn": i.t("m.zoom_in"), "NavigationControl.ZoomOut": i.t("m.zoom_out"), "AttributionControl.ToggleAttribution": i.t("m.credits"), "Map.Title": i.t("m.map") } });
    ref.current = m; m.touchZoomRotate.disableRotation(); m.addControl(new ML.NavigationControl({ showCompass: false }), i.rtl ? "top-left" : "top-right"); m.addControl(new ML.ScaleControl({ unit: "metric" }), i.rtl ? "bottom-right" : "bottom-left");
    m.setMissingStyleImageResolver((id) => { const d = image(id); if (d) m.addImage(id, d, { pixelRatio: 2 }); });
    const fall = () => { if (loaded || fell) return; fell = true; setBroken(true); m.setStyle(BLANK); };
    const timer = setTimeout(fall, 12_000); m.on("error", (e) => { if (!loaded && !fell) fall(); else if (!/tile|abort/i.test(e.error?.message ?? "")) console.warn("map", e.error?.message); });
    const setup = () => {
      loaded = true; clearTimeout(timer); const before = undefined, add = (l: ML.AddLayerObject) => m.addLayer(l, before), src = (id: string, extra = {}) => m.addSource(id, { type: "geojson", data: fc([]), ...extra });
      src("zones"); src("heat"); src("lines"); src("ring"); src("points", { cluster: true, clusterRadius: 46, clusterMaxZoom: 17 }); src("dens");
      add({ id: "zones-fill", type: "fill", source: "zones", paint: { "fill-color": ["get", "color"], "fill-opacity": ["case", ["==", ["get", "active"], 1], 0.14, 0.05] } });
      add({ id: "zones-line", type: "line", source: "zones", paint: { "line-color": ["get", "color"], "line-width": 2, "line-dasharray": [3, 1.5] } });
      add({ id: "heat-fill", type: "fill", source: "heat", paint: { "fill-color": ["interpolate", ["linear"], ["get", "t"], 0, "#c9d8f8", 0.5, "#5b82d8", 1, "#172f59"], "fill-opacity": 0.72, "fill-outline-color": "#ffffff" } });
      add({ id: "dens", type: "heatmap", source: "dens", paint: { "heatmap-weight": ["get", "w"], "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 8, 14, 14, 38], "heatmap-opacity": 0.75, "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(58,98,189,0)", 0.3, "#a9c1f5", 0.7, "#35559e", 1, "#172f59"] } });
      add({ id: "lines", type: "line", source: "lines", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 4, "line-opacity": 0.85 } });
      add({ id: "ring-fill", type: "fill", source: "ring", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#edbf69", "fill-opacity": 0.25 } });
      add({ id: "ring-line", type: "line", source: "ring", paint: { "line-color": "#b97a10", "line-width": 2.5 } });
      add({ id: "clusters", type: "symbol", source: "points", filter: ["has", "point_count"], layout: { "icon-image": ["concat", "cl|", ["to-string", ["get", "point_count"]]], "icon-allow-overlap": true } });
      add({ id: "sel", type: "circle", source: "points", filter: ["==", ["get", "id"], ""], paint: { "circle-radius": 19, "circle-color": "rgba(237,191,105,.35)", "circle-stroke-color": "#edbf69", "circle-stroke-width": 3 } });
      add({ id: "points", type: "symbol", source: "points", filter: ["!", ["has", "point_count"]], layout: { "icon-image": ["concat", ["get", "kind"], "|", ["get", "status"], "|", ["get", "issue"], "|", ["to-string", ["get", "cars"]]], "icon-allow-overlap": true } });
      setReady((n) => n + 1);
    };
    m.on("style.load", setup);
    m.on("click", (e) => void (async () => {
      const q = live.current, at = e.lngLat; if (q.onRing && !q.closed) { q.onRing([...(q.ring ?? []), [at.lng, at.lat]]); return; }
      const hits = m.getLayer("points") ? m.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ["clusters", "points"] }) : [];
      if (hits.length && q.onSelect) {
        const ids: string[] = [], source = m.getSource<ML.GeoJSONSource>("points")!;
        for (const f of hits) { if (f.properties.point_count) { const leaves = await source.getClusterLeaves(f.properties.cluster_id as number, Number(f.properties.point_count), 0), c = leaves.map((l) => (l.geometry as GeoJSON.Point).coordinates), same = c.every((x) => Math.abs(x[0]! - c[0]![0]!) < 2e-4 && Math.abs(x[1]! - c[0]![1]!) < 2e-4); if (!same && m.getZoom() < 16) { const z = await source.getClusterExpansionZoom(f.properties.cluster_id as number); m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: Math.min(18, z + 0.3) }); return; } ids.push(...leaves.map((l) => l.properties!.id as string)); } else ids.push(f.properties.id as string); }
        q.onSelect([...new Set(ids)]); return;
      }
      if (q.onPin) { q.onPin({ lat: at.lat, lng: at.lng }); return; }
      if (q.onZone && m.getLayer("zones-fill")) { const z = m.queryRenderedFeatures(e.point, { layers: ["zones-fill"] })[0]; if (z) { q.onZone(z.properties.id as string); return; } }
      q.onSelect?.([]);
    })());
    const tip = new ML.Popup({ closeButton: false, closeOnClick: false, className: "text-[#182230]" });
    m.on("mousemove", (e) => { const h = m.getLayer("heat-fill") ? m.queryRenderedFeatures(e.point, { layers: ["heat-fill", "points", "clusters"] }) : []; m.getCanvas().style.cursor = live.current.onRing && !live.current.closed ? "crosshair" : h.length ? "pointer" : ""; const x = h.find((f) => f.layer.id === "heat-fill"); if (x && live.current.heatLabel) tip.setLngLat(e.lngLat).setText(live.current.heatLabel(Number(x.properties.value))).addTo(m); else { const o = h.find((f) => f.layer.id === "points"), lines = o && live.current.pointTip?.(o.properties.id as string);
      if (!lines?.length) tip.remove(); else { const box = document.createElement("div"); lines.forEach((l, k) => { const d = document.createElement("div"); d.textContent = l; d.dir = "auto"; if (!k) d.style.fontWeight = "700"; box.appendChild(d); }); tip.setLngLat((o!.geometry as GeoJSON.Point).coordinates as [number, number]).setOffset(18).setDOMContent(box).addTo(m); } } });
    m.on("mouseout", () => tip.remove());
    const ro = new ResizeObserver(() => m.resize()); ro.observe(box.current!);
    return () => { clearTimeout(timer); ro.disconnect(); m.remove(); ref.current = null; };
  }, [s.settings.map_style_url, s.settings.map_attribution, i.lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const put = (id: string, d: FeatureCollection) => ref.current?.getSource<ML.GeoJSONSource>(id)?.setData(d);
  useEffect(() => { if (ready) put("zones", fc((p.layers?.zones === false ? [] : (p.zones ?? [])).filter((z) => z.geometry).map((z) => ({ type: "Feature", geometry: z.geometry!, properties: { id: z.id, color: z.color, active: z.active } })))); }, [ready, p.zones, p.layers?.zones]);
  useEffect(() => { if (!ready) return; const f = (p.points ?? []).filter((o) => o.lat != null).map((o): Feature => ({ type: "Feature", geometry: { type: "Point", coordinates: [o.lng, o.lat] }, properties: { id: o.id, kind: o.stage ? "sg" : "st", status: o.stage ?? o.status, issue: o.late || o.flag ? "1" : "0", cars: o.vehicle_count ?? 1, w: o.weight ?? 1 } })); put("points", fc(p.layers?.points === false ? [] : f)); put("dens", fc(p.layers?.heatmap ? f : [])); }, [ready, p.points, p.layers?.points, p.layers?.heatmap]);
  useEffect(() => { if (ready) put("heat", p.heat ? fc(p.heat.features.map((f) => ({ ...f, properties: { ...f.properties, t: Math.max(0, Number(f.properties?.value)) / (p.heatMax || 1) } }))) : fc([])); }, [ready, p.heat, p.heatMax]);
  useEffect(() => { if (ready) put("lines", fc((p.lines ?? []).map((l) => ({ type: "Feature", geometry: l.geometry, properties: { color: l.color } })))); }, [ready, p.lines]);
  useEffect(() => { if (ready) ref.current?.setFilter("sel", ["==", ["get", "id"], p.selected ?? ""]); }, [ready, p.selected]);
  const b = p.bounds?.join(); useEffect(() => { if (ready && live.current.bounds) ref.current?.fitBounds(live.current.bounds, { padding: 24, duration: 0 }); }, [b, ready, live]);
  useEffect(() => { if (p.focus) ref.current?.flyTo({ center: [p.focus.lng, p.focus.lat], zoom: p.focus.z ?? Math.max(14, ref.current.getZoom()), duration: 600 }); }, [p.focus]);
  useEffect(() => { // numbered stops of a route
    const m = ref.current; if (!m) return; const l = (p.stops ?? []).map((x) => { const el = document.createElement("div"); el.textContent = String(x.n); el.style.cssText = `width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:${x.color};color:#fff;font:700 13px system-ui;border:2px solid #fff;pointer-events:none`; return new ML.Marker({ element: el }).setLngLat([x.lng, x.lat]).addTo(m); }); return () => l.forEach((x) => x.remove());
  }, [p.stops, ready]);
  useEffect(() => { const m = ref.current; if (!m || !p.pin) return; const k = new ML.Marker({ color: "#35559e", draggable: !!live.current.onPin }).setLngLat([p.pin.lng, p.pin.lat]).addTo(m); k.on("dragend", () => { const x = k.getLngLat(); live.current.onPin?.({ lat: x.lat, lng: x.lng }); }); return () => { k.remove(); }; }, [p.pin, ready, live]);
  const ring = p.ring, editing = !!p.onRing;
  useEffect(() => {
    const m = ref.current; if (!ready || !m) return; const r = ring ?? [], done = p.closed && r.length > 2;
    put("ring", fc(r.length < 2 ? [] : [{ type: "Feature", properties: {}, geometry: done ? { type: "Polygon", coordinates: [[...r, r[0]!]] } : { type: "LineString", coordinates: r } }]));
    if (!editing || r.length > 400) return; const marks: ML.Marker[] = [];
    r.forEach((c, k) => {
      const el = document.createElement("button"); el.type = "button"; el.setAttribute("aria-label", live.current.closed ? i.t("m.corner_edit", { n: k + 1 }) : i.t("m.corner", { n: k + 1 })); el.style.cssText = "width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid #b97a10;cursor:move;padding:0";
      const mk = new ML.Marker({ element: el, draggable: true }).setLngLat(c as [number, number]).addTo(m); mk.on("dragend", () => { const x = mk.getLngLat(); live.current.onRing?.(r.map((y, j) => (j === k ? [x.lng, x.lat] : y))); });
      el.addEventListener("dblclick", (e) => { e.stopPropagation(); if (r.length > 3) live.current.onRing?.(r.filter((_, j) => j !== k)); }); el.addEventListener("keydown", (e) => { if ((e.key === "Delete" || e.key === "Backspace") && r.length > 3) live.current.onRing?.(r.filter((_, j) => j !== k)); }); el.addEventListener("click", (e) => e.stopPropagation()); marks.push(mk);
      if (done && r.length < 120) { const n = r[(k + 1) % r.length]!, mid: [number, number] = [(c[0]! + n[0]!) / 2, (c[1]! + n[1]!) / 2], a = document.createElement("button"); a.type = "button"; a.setAttribute("aria-label", i.t("m.add_corner")); a.style.cssText = "width:11px;height:11px;border-radius:50%;background:#edbf69;border:1px solid #fff;cursor:copy;padding:0;opacity:.85"; a.addEventListener("click", (e) => { e.stopPropagation(); live.current.onRing?.([...r.slice(0, k + 1), mid, ...r.slice(k + 1)]); }); marks.push(new ML.Marker({ element: a }).setLngLat(mid).addTo(m)); }
    });
    return () => marks.forEach((x) => x.remove());
  }, [ready, ring, editing, p.closed, i, live]);

  return <div className={cn("relative overflow-hidden", p.className)}><div ref={box} className="size-full" data-testid="map" data-ready={ready > 0} />{broken && <Note tone="warn" className="absolute inset-x-3 bottom-8 z-10 w-fit">{i.t("m.tiles_down")}</Note>}{p.children}</div>;
}
