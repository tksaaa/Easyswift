import { LocateFixed, MapPin, Search } from "lucide-react";
import { useState } from "react";
import { api, useAction, useApi, type Row } from "../lib/api";
import { useDebounced } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { LazyMap } from "./lazy-map";
import type { MapZone } from "./map";
import { Btn, Input, Tag } from "./ui";

export interface Place { lat: number | null; lng: number | null; location_source?: "manual_pin" | "map_link" | "saved" }
export const useGeo = () => useApi<{ bounds: [number, number, number, number]; approved: boolean; zones: MapZone[]; districts: Row[] }>("/geo/view", undefined, { staleTime: 120_000 });
/** Choose a point by search, by pasting a map link, or by placing the pin. The answer says which zone it falls in. */
export function PlacePicker({ value, onChange, height = "h-64" }: { value: Place; onChange: (p: Place) => void; height?: string }) {
  const i = useI18n(), geo = useGeo(), [q, setQ] = useState(""), dq = useDebounced(q, 350), link = /https?:\/\//i.test(q), found = useApi<{ rows: Row[] }>(!link && dq.trim().length > 1 ? "/geo/search" : null, { q: dq.trim() }), [focus, setFocus] = useState<{ lat: number; lng: number } | null>(null);
  const put = (p: { lat: number; lng: number }, location_source: Place["location_source"], go = false) => { onChange({ ...p, location_source }); if (go) setFocus({ ...p }); };
  const parse = useAction(() => api.post("/geo/parse-link", { text: q }), { done: (r) => { put(r as { lat: number; lng: number }, "map_link", true); setQ(""); } });
  const at = useQueryPoint(value);
  return <div className="grid gap-2"><div className="relative"><Search size={16} aria-hidden className="absolute start-3 top-3 text-mute" /><Input className="ps-9" dir="auto" value={q} aria-label={i.t("m.search_place")} placeholder={i.t("m.search_place")} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (link) parse.run(); } }} />
    {link ? <Btn small className="mt-2" busy={parse.busy} icon={<LocateFixed size={15} />} onClick={() => parse.run()}>{i.t("m.read_link")}</Btn> : !!found.data?.rows.length && q && <ul className="absolute inset-x-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-md border border-line bg-panel shadow-lg">{found.data.rows.map((r, k) => <li key={k}><button type="button" className="flex min-h-10 w-full items-center gap-2 px-3 text-start hover:bg-sunk" onClick={() => { put({ lat: r.lat, lng: r.lng }, "manual_pin", true); setQ(""); }}><MapPin size={15} aria-hidden />{i.pick(r, r.name_en ? "name" : "label")}</button></li>)}</ul>}</div>
    <LazyMap className={`rounded-md border border-line ${height}`} bounds={geo.data?.bounds} zones={geo.data?.zones} pin={value.lat != null ? { lat: value.lat, lng: value.lng! } : null} onPin={(p) => put(p, "manual_pin")} focus={focus} />
    <div className="flex min-h-7 flex-wrap items-center gap-2 text-sm">{value.lat == null ? <span className="text-mute">{i.t("m.place_hint")}</span> : <><Tag v={at.data?.coverage ?? "unknown"} /><span>{at.data?.zone ? i.pick(at.data.zone, "name") : ""}</span><bdi dir="ltr" className="text-mute">{value.lat.toFixed(5)}, {value.lng!.toFixed(5)}</bdi><button type="button" className="lnk ms-auto" onClick={() => onChange({ lat: null, lng: null })}>{i.t("m.remove_pin")}</button></>}</div></div>;
}
function useQueryPoint(v: Place) { const geo = useGeo(), r = useApi<Row>(v.lat == null ? null : "/geo/locate", { lat: v.lat, lng: v.lng }, { queryFn: () => api.post("/geo/locate", { lat: v.lat, lng: v.lng }), staleTime: 60_000 }); return { data: r.data && { ...r.data, coverage: r.data.coverage as string, zone: geo.data?.zones.find((z) => z.id === r.data!.zone_id) as unknown as Row | undefined } }; }
