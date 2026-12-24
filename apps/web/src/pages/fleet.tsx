import { Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, useAction, useApi, type Row } from "../lib/api";
import { today, useParams2 } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useCan } from "../lib/session";
import { DayNav } from "../components/board";
import { Figures } from "../components/charts";
import { DataTable } from "../components/data-table";
import { useGeo } from "../components/place";
import { RangePicker, useRange } from "../components/range";
import { ResourceTable } from "../components/resource";
import { Btn, btn, Confirm, Empty, Load, Note, Page, Panel, Tabs, Tag } from "../components/ui";

/** Service vehicles: what a day can take, what each vehicle earned and cost, and its upkeep. */
export function Fleet() {
  const i = useI18n(), [p, set] = useParams2(), tab = p.tab ?? "capacity";
  return <Page title={i.t("nav.fleet")} crumbs={[[i.t("nav.workforce")]]} intro={i.t("wf.location_note")}><Tabs value={tab} onChange={(x) => set({ tab: x })} items={[["capacity", i.t("wf.day_capacity")], ["vehicles", i.t("r.fleet_vehicles")], ["results", i.t("wf.fleet_perf")], ["maintenance", i.t("r.fleet_maintenance")], ["breaks", i.t("wf.breaks")]]}>
    {tab === "capacity" ? <Capacity day={p.day ?? today()} setDay={(day) => set({ day })} /> : tab === "results" ? <Results /> : <Panel flush><ResourceTable key={tab} name={tab === "vehicles" ? "fleet_vehicles" : tab === "maintenance" ? "fleet_maintenance" : "work_breaks"} /></Panel>}</Tabs></Page>;
}
function Capacity({ day, setDay }: { day: string; setDay: (d: string) => void }) {
  const i = useI18n(), q = useApi<Row>("/capacity", { day }, { refetchInterval: 30_000, placeholderData: (x) => x });
  return <div className="grid gap-5"><DayNav day={day} setDay={setDay} /><Load q={q}>{(d) => <><Figures items={(["theoretical", "realistic", "booked"] as const).map((k) => ({ k, label: i.t(`wf.${k}`), value: i.num(d[k]) })).concat([{ k: "left" as never, label: i.t("wf.left"), value: i.num(d.remaining) }])} />
    <p className="text-mute">{i.t("wf.capacity_note", { wash: d.facts.wash_min, travel: i.num(d.facts.travel_min, 0), src: i.t(d.facts.travel_measured ? "wf.measured" : "wf.assumed"), cars: i.num(d.facts.cars_per_visit, 1) })}</p>{d.unassigned > 0 && <Note tone="warn">{i.t("wf.no_team", { n: d.unassigned })} <Link className="lnk font-semibold" to="/dispatch">{i.t("nav.dispatch")}</Link></Note>}
    <Panel flush><DataTable rows={d.teams} empty={<Empty title={i.t("wf.no_teams")} />} cols={[{ key: "name", label: i.t("f.team_id") }, { key: "vehicle", label: i.t("f.fleet_vehicle_id"), cell: (r) => (r.fleet_vehicle_id ? <span className="flex flex-wrap items-center gap-1.5">{i.pick(r, "vehicle")}{r.vehicle_status !== "active" && <Tag v={r.vehicle_status} />}</span> : "—") }, { key: "members", label: i.t("r.team_members"), num: true }, { key: "visits", label: i.t("k.visits"), num: true }, { key: "cars", label: i.t("k.cars"), num: true }, { key: "realistic", label: i.t("wf.realistic"), num: true }, { key: "remaining", label: i.t("wf.left"), num: true }, { key: "utilization", label: i.t("k.capacity_used"), num: true, cell: (r) => i.pct(r.utilization) }]} /></Panel></>}</Load></div>;
}
function Results() {
  const i = useI18n(), r = useRange("last30"), q = useApi<{ rows: Row[] }>("/fleet/performance", r.q, { placeholderData: (x) => x }), can = useCan(), money = can("finance.read");
  return <div className="grid gap-4"><div className="flex justify-end"><RangePicker r={r} /></div><Load q={q}>{(d) => <Panel flush><DataTable rows={d.rows} cols={[{ key: "name", label: i.t("f.name"), cell: (x) => i.pick(x, "name") }, { key: "teams", label: i.t("nav.teams"), cell: (x) => x.teams ?? "—" }, { key: "visits", label: i.t("k.visits"), num: true }, { key: "cars", label: i.t("k.cars"), num: true }, { key: "distance_m", label: i.t("k.distance_m"), num: true, cell: (x) => i.km(x.distance_m) }, ...(money ? (["revenue_minor", "fuel_minor", "expenses_minor", "contribution_minor"] as const).map((k) => ({ key: k, label: i.t(`k.${k}`), num: true, cell: (x: Row) => i.money(x[k]) })) : [])]} /></Panel>}</Load></div>;
}
export function RulesPage() {
  const i = useI18n(), geo = useGeo(), q = useApi<{ rows: Row[] }>("/records/geo_rules", { active: "1", limit: 50 }), zones = geo.data?.zones ?? [], open = (q.data?.rows ?? []).filter((x) => { const z = zones.find((y) => y.id === x.zone_id); return z && !(z.geometry && z.approved); });
  return <Page title={i.t("nav.rules")} crumbs={[[i.t("nav.admin")]]} intro={i.t("geo.rules_intro")}>{geo.data && open.length > 0 && <Note tone="warn" className="mb-4">{i.t("geo.rule_no_boundary")} <Link className="lnk font-semibold" to="/admin/zones">{i.t("geo.draw_boundary")}</Link></Note>}<Panel flush><ResourceTable name="geo_rules" /></Panel></Page>;
}
const COLOURS = ["#35559e", "#edbf69", "#ffffff", "#172f59", "#f5f7fb", "#182230"];
export function BrandPage() {
  const i = useI18n(), write = useCan()("settings.write"), q = useApi<{ logo_en: { size: number; uploaded_at: number } | null }>("/brand"), [ask, setAsk] = useState(false);
  const up = useAction((f: File) => api.put("/brand/logo-en", f), { ok: "u.saved" }), del = useAction(() => api.del("/brand/logo-en"), { ok: "u.deleted", done: () => setAsk(false) });
  return <Page title={i.t("nav.brand")} crumbs={[[i.t("nav.admin")]]} intro={i.t("adm.brand_intro")}><Load q={q}>{(d) => <div className="grid gap-5 md:grid-cols-2"><Panel title={i.t("adm.logo_ar")}><div className="grid place-items-center rounded-md bg-nav p-6"><img src="/brand/logo-512.webp" width={220} height={220} alt={i.t("adm.logo_ar")} /></div><p className="mt-3 text-mute">{i.t("adm.brand_uses")}</p></Panel>
    <Panel title={i.t("adm.logo_en")}>{d.logo_en ? <div className="grid place-items-center rounded-md bg-nav p-6"><img src={`/api/public/brand/logo-en.png?v=${d.logo_en.uploaded_at}`} className="max-h-55 max-w-full" alt={i.t("adm.logo_en")} /></div> : <Note tone="warn">{i.t("adm.logo_en_missing")}</Note>}{write && <div className="mt-4 flex flex-wrap gap-2"><label className={btn("primary") + " cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand"}><Upload size={16} aria-hidden />{i.t("adm.logo_upload")}<input type="file" accept="image/png" className="sr-only" disabled={up.busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) up.run(f); }} /></label>{d.logo_en && <Btn kind="quiet" icon={<Trash2 size={15} />} onClick={() => setAsk(true)}>{i.t("adm.logo_remove")}</Btn>}</div>}</Panel>
    <Panel title={i.t("adm.colours")} className="md:col-span-2"><ul className="flex flex-wrap gap-4">{COLOURS.map((c) => <li key={c} className="grid gap-1.5 text-center"><i aria-hidden className="block h-14 w-24 rounded-md border border-line" style={{ background: c }} /><bdi className="text-sm uppercase">{c}</bdi></li>)}</ul></Panel></div>}</Load>
    <Confirm open={ask} danger busy={del.busy} onClose={() => setAsk(false)} title={i.t("adm.logo_remove")} body={i.t("adm.logo_en_missing")} action={i.t("adm.logo_remove")} onYes={() => del.run()} /></Page>;
}
