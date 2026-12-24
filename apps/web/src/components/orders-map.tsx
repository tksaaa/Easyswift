import { ExternalLink, Layers, Maximize2, MessageCircle, Minimize2, Navigation, SquareDashedMousePointer } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Position } from "geojson";
import { pointInGeometry } from "@easyswift/shared/geo";
import { ORDER_STATUSES } from "@easyswift/shared/orders";
import { useApi, type Row } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useCan } from "../lib/session";
import { LazyMap } from "./lazy-map";
import { CarCount, dueTone, isLate, RuleTag, services, who } from "./order-bits";
import { useGeo } from "./place";
import { Btn, Check, cn, Dl, Empty, IconBtn, Ltr, Note, Status, Tag } from "./ui";

export const directions = (o: Row) => `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}`;
/** Map and list show the same orders: choosing in one highlights the other. */
export function OrdersMap({ filter, className }: { filter: Record<string, string | undefined>; className?: string }) {
  return <MapPage key={JSON.stringify(filter)} filter={filter} className={className} />;
}
function MapPage({ filter, className }: { filter: Record<string, string | undefined>; className?: string }) {
  const [offset, setOffset] = useState(0), [limit, setLimit] = useState(100);
  const size = 1000;
  const i = useI18n(), can = useCan(), go = useNavigate(), geo = useGeo(), q = useApi<{ rows: Row[]; unlocated: number; more: boolean }>("/orders/map", { ...filter, map_offset: offset, map_limit: size }, { refetchInterval: 15_000 });
  const [sel, setSel] = useState<string[]>([]), [ring, setRing] = useState<Position[] | null>(null), [closed, setClosed] = useState(false), [full, setFull] = useState(false), [panel, setPanel] = useState(false), [layers, setLayers] = useState({ zones: true, points: true, heatmap: false }), [focus, setFocus] = useState<{ lat: number; lng: number } | null>(null);
  const rows = useMemo(() => (q.data?.rows ?? []).map((o) => ({ ...o, late: isLate(o) })) as Row[], [q.data]), inside = useMemo(() => (ring && closed && ring.length > 2 ? rows.filter((o) => pointInGeometry({ lat: o.lat, lng: o.lng }, { type: "Polygon", coordinates: [[...ring, ring[0]!]] })) : null), [ring, closed, rows]);
  const selected = new Set(sel);
  const list = inside ?? (sel.length > 1 ? rows.filter((o) => selected.has(o.id)) : rows), one = sel.length === 1 ? rows.find((o) => o.id === sel[0]) : undefined;
  function changePage(next: number) {
    setSel([]); setRing(null); setClosed(false); setLimit(100); setFocus(null); setOffset(next);
  }
  return <div className={cn("grid min-h-96 overflow-hidden rounded-lg border border-line bg-panel max-lg:grid-rows-[minmax(12rem,1fr)_minmax(10rem,42%)] lg:grid-cols-[1fr_21rem]", className, full && "fixed inset-0 z-40 h-dvh rounded-none")}>
    <LazyMap className="min-h-0 lg:min-h-80" bounds={geo.data?.bounds} zones={geo.data?.zones} points={rows} layers={layers} selected={one?.id} onSelect={ring && !closed ? undefined : setSel} focus={focus} ring={ring} closed={closed} onRing={ring ? setRing : undefined}>
      <div className="absolute start-3 top-3 z-10 flex flex-col items-start gap-2"><div className="flex gap-1 rounded-md border border-line bg-panel p-0.5 shadow"><IconBtn small label={i.t("m.layers")} aria-pressed={panel} icon={<Layers size={17} />} onClick={() => setPanel(!panel)} /><IconBtn small label={i.t(ring ? "m.select_clear" : "m.select_area")} aria-pressed={!!ring} icon={<SquareDashedMousePointer size={17} />} onClick={() => { setSel([]); setClosed(false); setRing(ring ? null : []); }} /><IconBtn small label={i.t(full ? "m.exit_full" : "m.full")} icon={full ? <Minimize2 size={17} /> : <Maximize2 size={17} />} onClick={() => setFull(!full)} /></div>
        {ring && !closed && <div className="flex items-center gap-2 rounded-md border border-line bg-panel p-2 text-sm shadow">{i.t("m.select_hint")}<Btn small kind="primary" disabled={ring.length < 3} onClick={() => setClosed(true)}>{i.t("m.finish")}</Btn></div>}
        {panel && <div className="max-h-[min(42dvh,20rem)] w-56 overflow-auto rounded-md border border-line bg-panel p-3 shadow"><Check label={i.t("m.l_orders")} checked={layers.points} onChange={(e) => setLayers({ ...layers, points: e.target.checked })} /><Check label={i.t("m.l_zones")} checked={layers.zones} onChange={(e) => setLayers({ ...layers, zones: e.target.checked })} /><Check label={i.t("m.l_heat")} checked={layers.heatmap} onChange={(e) => setLayers({ ...layers, heatmap: e.target.checked })} /><h3 className="mt-2 mb-1 text-sm">{i.t("m.legend")}</h3><ul className="grid gap-1">{ORDER_STATUSES.map((s) => <li key={s}><Status s={s} /></li>)}<li className="flex items-center gap-1.5 text-sm font-semibold"><i aria-hidden className="grid size-4 place-items-center rounded-full bg-[#cf3a3a] text-xs font-bold text-white not-italic">!</i>{i.t("ord.late")}</li></ul></div>}</div></LazyMap>
    <aside className="flex max-h-[45dvh] min-h-0 flex-col border-line lg:max-h-none lg:border-s">{one ? <div className="overflow-y-auto p-4"><button type="button" className="lnk mb-3 min-h-9 text-sm" onClick={() => setSel([])}>{i.t("m.back_to_list")}</button><div className="mb-3 flex items-center justify-between"><Ltr className="text-lg font-semibold">{one.ref}</Ltr><Status s={one.status} /></div>
      <Dl rows={[can("customers.read") && [i.t("f.customer_id"), one.customer_name], [i.t("ord.services"), services(i, one)], [i.t("f.vehicle_count"), i.num(one.vehicle_count)], !!one.area_status && [i.t("f.area_status"), <span key="r" className="flex flex-wrap gap-1.5">{i.o(one.area_status === "outside" ? "outside_rule" : one.area_status)} <RuleTag o={one} /></span>], one.travel_fee_minor > 0 && [i.t("f.travel_fee_minor"), i.money(one.travel_fee_minor)], [i.t("f.scheduled_start"), i.dateTime(one.scheduled_start)], [i.t("f.employee_id"), one.employee_name ?? "—"], [i.t("f.team_id"), one.team_name ?? "—"], [i.t("f.total_minor"), i.money(one.total_minor)], [i.t("f.payment_status"), <Tag key="p" v={one.payment_status} tone={dueTone(one)} />], [i.t("f.address"), one.address ?? "—"], [i.t("f.location_status"), <Tag key="l" v={one.location_status} />]]} />
      <div className="mt-4 grid gap-2"><Btn kind="primary" onClick={() => go(`/orders/${one.id}`)}>{i.t("m.open_order")}</Btn><a className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-line font-semibold hover:bg-sunk" href={directions(one)} target="_blank" rel="noreferrer"><Navigation size={16} aria-hidden />{i.t("m.navigate")}<ExternalLink size={13} aria-hidden /></a>{one.conversation_id && can("whatsapp.read") && <Btn icon={<MessageCircle size={16} />} onClick={() => go(`/whatsapp/${one.conversation_id}`)}>{i.t("m.open_chat")}</Btn>}</div></div>
      : <><header className="border-b border-line px-4 py-2.5"><b>{i.t(inside ? "m.in_area" : sel.length > 1 ? "m.same_place" : "m.on_map", { n: list.length })}</b>{!!q.data?.unlocated && <Link className="lnk block text-sm" to="/orders?location=missing">{i.t("m.unlocated", { n: q.data.unlocated })}</Link>}{geo.data && !geo.data.approved && <Note tone="warn" className="mt-2">{i.t("m.not_approved")}</Note>}</header><ul className="flex-1 divide-y divide-line overflow-y-auto">{list.slice(0, limit).map((o) => <li key={o.id}><button type="button" className="grid w-full gap-0.5 px-4 py-2.5 text-start hover:bg-sunk" onClick={() => { setSel([o.id]); setFocus({ lat: o.lat, lng: o.lng }); }}><span className="flex justify-between gap-2"><Ltr className="font-semibold">{o.ref}</Ltr><Status s={o.status} /></span><span className="flex justify-between gap-2 text-sm text-mute"><span className="flex min-w-0 items-center gap-1.5">{o.vehicle_count > 1 && <CarCount n={o.vehicle_count} />}<span className="truncate">{o.customer_name} · {who(i, o)}</span></span><span className="shrink-0">{i.dateTime(o.scheduled_start)}</span></span></button></li>)}
        {list.length > limit && <li className="p-2"><Btn small onClick={() => setLimit(limit + 100)}>{i.t("m.more_orders")}</Btn></li>}
      </ul>
      {sel.length > 1 && <Btn small onClick={() => setSel([])}>{i.t("m.back_to_list")}</Btn>}
      {q.isError ? <div role="alert" className="p-3"><Btn onClick={() => void q.refetch()}>{i.t("u.retry")}</Btn></div> : !q.isPending && !list.length && <Empty title={i.t("m.none")} />}
      {(offset > 0 || q.data?.more) && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-2">
        <Btn small disabled={!offset} onClick={() => changePage(offset - size)}>{i.t("u.previous")}</Btn>
        <span className="text-sm">{i.t("m.batch", { n: offset / size + 1 })}</span>
        <Btn small disabled={!q.data?.more} onClick={() => changePage(offset + size)}>{i.t("u.next")}</Btn>
      </div>}</>}</aside></div>;
}
