import { useState } from "react";
import { CalendarDays, ClipboardCheck, Clock3, Tags, UserRoundCog } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { NOTIFICATION_CATEGORIES } from "@easyswift/shared/notifications";
import { useAction, useApi, api, type Row } from "../lib/api";
import { today, useParams2 } from "../lib/hooks";
import { useI18n, type I18n, type Key } from "../lib/i18n";
import { useCan, useSession } from "../lib/session";
import { Board, DayNav } from "../components/board";
import { Bars, Figures, HourGrid, Trend, type Fig } from "../components/charts";
import { isLate, OrderLine } from "../components/order-bits";
import { OrdersMap } from "../components/orders-map";
import { RangePicker, useRange, type RangeState } from "../components/range";
import { Sel } from "../components/resource";
import { Btn, Dl, Empty, Load, Page, Panel, Segmented } from "../components/ui";
import { NoteRow } from "../shell";

type F = "n" | "money" | "pct" | "min" | "dec";
const KIND: Record<string, F> = { completion_rate: "pct", on_time_rate: "pct", retention_rate: "pct", repeat_rate: "pct", capacity_used: "pct", utilization: "pct", avg_service_min: "min", avg_travel_min: "min", avg_response_min: "min", satisfaction: "dec", orders_per_team: "dec" }, DOWN = new Set(["cancelled", "delayed", "unassigned", "avg_service_min", "avg_travel_min", "avg_response_min", "outstanding_minor", "expenses_minor", "refunds_minor", "estimated_cost_minor", "direct_expenses_minor", "pending", "review_visits", "beyond_visits", "rule_exceptions"]), NOW = new Set(["active_employees", "available_employees", "active_teams", "team_capacity", "subs_pending", "subs_active", "subs_redeemed", "subs_expired", "washes_reserved", "capacity_today", "capacity_left_today", "capacity_realistic"]);
export const fmtKpi = (i: I18n, k: string, v: number | null | undefined) => { const f = KIND[k] ?? (k.endsWith("_minor") ? "money" : "n"); return f === "money" ? i.money(v) : f === "pct" ? i.pct(v) : f === "min" ? i.mins(v) : i.num(v, f === "dec" ? 1 : 0); };
export const figs = (i: I18n, d: { current: Row; previous: Row }, keys: string[]): Fig[] => keys.filter((k) => d.current[k] !== undefined).map((k) => ({ k, value: fmtKpi(i, k, d.current[k]), ...(NOW.has(k) ? {} : { now: d.current[k], before: d.previous[k] }), good: DOWN.has(k) ? "down" : "up", hint: i.t(`h.${k}` as Key) === `h.${k}` ? undefined : i.t(`h.${k}` as Key) }));
export const usePeriodNote = (d?: Row) => { const i = useI18n(); return d ? i.t("u.compared", { a: i.date(d.range.from), b: i.date(d.range.to), c: i.date(d.previous_range.from), d: i.date(d.previous_range.to) }) : ""; };
export type Bucket = "day" | "week" | "month";
export function BucketPick({ v, set }: { v: Bucket; set: (b: Bucket) => void }) { const i = useI18n(); return <Segmented label={i.t("u.group_by")} value={v} onChange={set} items={[["day", i.t("cal.day")], ["week", i.t("cal.week")], ["month", i.t("cal.month")]]} />; }
export const useTrends = (r: RangeState, bucket: Bucket) => useApi<{ rows: Row[] }>("/analytics/trends", { ...r.q, bucket });
export const axisDay = (i: I18n, b: Bucket) => (r: Row) => (b === "month" ? i.date(r.day, "month") : i.date(r.day));

function OwnerDesk({ empty }: { empty: boolean }) {
  const i = useI18n(), can = useCan(), { user } = useSession();
  if (!user.roles.includes("owner")) return null;
  return <>
    <section className="owner-desk" aria-label={i.t("office.quick")}>
      <div className="relative">
        <p className="text-sm font-semibold">{i.date(today(), "long")}</p>
        <h2>{i.t("office.hello", { name: user.name })}</h2>
        <div className="flex flex-wrap gap-2">
          {can("orders.read") && <Link to="/orders/calendar"><CalendarDays size={17} />{i.t("office.schedule")}</Link>}
          <Link to="/daily"><ClipboardCheck size={17} />{i.t("nav.daily")}</Link>
        </div>
      </div>
    </section>
    {empty && <section className="panel owner-start">
      <h2>{i.t("office.setup")}</h2>
      <p className="mt-1 text-sm text-mute">{i.t("office.empty")}</p>
      <div>
        {can("catalog.read") && <Link to="/admin/services"><Tags />{i.t("office.prices")}</Link>}
        {can("settings.read") && <Link to="/admin/settings"><Clock3 />{i.t("office.hours")}</Link>}
        {can("users.manage") && <Link to="/admin/users"><UserRoundCog />{i.t("office.people")}</Link>}
      </div>
    </section>}
  </>;
}

export function Dashboard() {
  const i = useI18n(), can = useCan(), owner = useSession().user.roles.includes("owner"), r = useRange("last30"), [b, setB] = useState<Bucket>("day"), o = useApi<{ current: Row; previous: Row; range: Row; previous_range: Row }>("/analytics/overview", r.q, { refetchInterval: 60_000 }), tr = useTrends(r, b), br = useApi<Row>("/analytics/breakdowns", r.q), pk = useApi<{ rows: { weekday: number; hour: number; orders: number }[] }>("/analytics/peak", r.q), money = can("finance.read"), geo = can("geo.read");
  const zones = useApi<{ rows: Row[] }>(geo ? "/analytics/areas" : null, { ...r.q, by: "zone" }), dist = useApi<{ rows: Row[] }>(geo ? "/analytics/areas" : null, { ...r.q, by: "district" }), wf = useApi<Row>(can("workforce.read") ? "/analytics/workforce" : null, r.q), note = usePeriodNote(o.data), nm = (x: Row) => i.pick(x, "name");
  return <Page title={i.t("nav.dashboard")} crumbs={[[i.t("nav.overview")]]} intro={note} actions={<RangePicker r={r} />}><Load q={o}>{(d) => <div className="grid gap-5"><OwnerDesk empty={d.current.orders === 0 && d.current.completed === 0} /><Figures big className="desk-figures" items={figs(i, d, money ? ["revenue_minor", "net_profit_minor", "cars_washed", "completed"] : ["orders", "completed", "cars_washed", "on_time_rate"])} />
    {!owner && d.current.orders === 0 && d.current.completed === 0 && <Panel><Empty title={i.t("dash.empty")}>{can("orders.write") && <Link className="lnk" to="/orders">{i.t("nav.orders")}</Link>}</Empty></Panel>}
    <DispatchSummary current={d.current} />
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg">{i.t("nav.intelligence")}</h2><BucketPick v={b} set={setB} /></div>
    <div className="grid gap-5 xl:grid-cols-2">{money && <Load q={tr}>{(t) => <Trend title={i.t("dash.money")} rows={t.rows} x={axisDay(i, b)} axis={(n) => i.compact(n / 100)} series={[{ key: "revenue_minor", label: i.t("k.revenue_minor"), kind: "bar", fmt: i.money }, { key: "expenses_minor", label: i.t("k.expenses_minor"), kind: "bar", fmt: i.money }, { key: "profit_minor", label: i.t("k.profit_minor"), fmt: i.money, color: 4 }]} />}</Load>}<Load q={tr}>{(t) => <Trend title={i.t("dash.orders")} rows={t.rows} x={axisDay(i, b)} series={[{ key: "orders", label: i.t("k.orders") }, { key: "completed", label: i.t("k.completed"), color: 4 }, { key: "cancelled", label: i.t("k.cancelled"), color: 6 }]} />}</Load></div>
    <details className="metrics">
      <summary className="flex min-h-12 items-center gap-3 border-y border-line font-semibold text-brand-ink">{i.t("dash.more")}</summary>
      <div className="grid gap-5 pt-4">
    <section><h2 className="mb-2 text-lg">{i.t("nav.operations")}</h2><Figures items={figs(i, d, ["orders", "new_bookings", "confirmed", "scheduled", "completed", "cancelled", "avg_service_min", "avg_travel_min", "on_time_rate", "completion_rate", "satisfaction"])} /></section>
    <section><h2 className="mb-2 text-lg">{i.t("dash.capacity")}</h2><Figures items={figs(i, d, ["cars_booked", "multi_vehicle_visits", "capacity_realistic", "capacity_used", "capacity_today", "capacity_left_today"])} /></section>
    {money && <section><h2 className="mb-2 text-lg">{i.t("nav.finance")}</h2><Figures items={figs(i, d, ["revenue_minor", "collected_minor", "outstanding_minor", "expenses_minor", "gross_profit_minor", "net_profit_minor", "avg_order_minor", "avg_customer_minor", "refunds_minor", "vat_minor", "travel_fee_minor", "estimated_cost_minor"])} /></section>}
    <section><h2 className="mb-2 text-lg">{i.t("dash.rules")}</h2><Figures items={figs(i, d, ["inside_visits", "outside_visits", "review_visits", "beyond_visits", "rule_exceptions", "subs_active", "subs_pending", "subs_redeemed", "subs_expired", "washes_reserved"])} /></section>
      </div>
    </details>
    <div className="grid gap-5 xl:grid-cols-2">
      <Load q={br}>{(x) => <Bars title={i.t(money ? "dash.by_service" : "dash.by_service_n")} rows={x.services.map((s: Row) => ({ label: nm(s), value: money ? s.revenue_minor : s.orders }))} fmt={money ? i.money : undefined} />}</Load>{geo && <Load q={dist}>{(x) => <Bars title={i.t(money ? "dash.by_district" : "dash.by_district_n")} rows={x.rows.filter((s) => s.orders).map((s) => ({ label: nm(s), value: money ? s.revenue_minor : s.orders, sub: money ? i.t("u.orders_n", { n: s.orders }) : undefined })).sort((a, c) => c.value - a.value)} fmt={money ? i.money : undefined} />}</Load>}
      {geo && <Load q={zones}>{(x) => <Bars title={i.t(money ? "dash.by_zone" : "dash.by_zone_n")} rows={x.rows.filter((s) => s.orders).map((s) => ({ label: nm(s), value: money ? s.revenue_minor : s.orders })).sort((a, c) => c.value - a.value)} fmt={money ? i.money : undefined} />}</Load>}<Load q={pk}>{(x) => <HourGrid title={i.t("dash.peak")} rows={x.rows} />}</Load>
      <Load q={tr}>{(t) => <Trend title={i.t("dash.acquisition")} rows={t.rows} x={axisDay(i, b)} series={[{ key: "new_customers", label: i.t("k.new_customers"), kind: "bar" }]} />}</Load>{money && <Load q={br}>{(x) => <Bars title={i.t("dash.expenses")} rows={x.expenses.map((s: Row) => ({ label: nm(s), value: s.amount_minor }))} fmt={i.money} />}</Load>}
      {money && <Load q={br}>{(x) => <Bars title={i.t("dash.methods")} rows={x.payment_methods.map((s: Row) => ({ label: i.o(s.name), value: s.amount_minor, sub: i.t("dash.payments_n", { n: s.payments }) }))} fmt={i.money} />}</Load>}<Load q={br}>{(x) => <Bars title={i.t("dash.cancel_reasons")} rows={x.cancel_reasons.map((s: Row) => ({ label: s.name, value: s.orders }))} />}</Load></div>
    <section><h2 className="mb-2 text-lg">{i.t("nav.customers")}</h2><Figures items={figs(i, d, ["customers", "new_customers", "returning_customers", "active_customers", "retention_rate", "repeat_rate", "satisfaction", "avg_customer_minor", "avg_response_min"])} /></section>
    <div className="grid gap-5 xl:grid-cols-2"><section><h2 className="mb-2 text-lg">{i.t("nav.workforce")}</h2><Figures className="xl:grid-cols-3" items={figs(i, d, ["active_employees", "available_employees", "active_teams", "team_capacity", "utilization", "orders_per_team"])} /></section>{geo && dist.data && zones.data && <Leaders d={dist.data.rows} z={zones.data.rows} />}</div>
    {wf.data && <Bars title={i.t("dash.productivity")} rows={wf.data.employees.filter((e: Row) => e.completed).map((e: Row) => ({ label: e.name, value: e.completed, sub: e.utilization == null ? undefined : `${i.t("k.utilization")} ${i.pct(e.utilization)}` }))} />}
    {can("orders.read") && <section><h2 className="mb-2 text-lg">{i.t("nav.map")}</h2><OrdersMap className="h-[60dvh]" filter={{ from: d.range.from as string, to: d.range.to as string }} /></section>}</div>}</Load></Page>;
}
function DispatchSummary({ current }: { current: Row }) {
  const i = useI18n(), can = useCan(), go = useNavigate();
  return <section className="dispatch-summary" aria-label={i.t("dash.action")}>
    <h2>{i.t("dash.action")}</h2>
    <dl>{(["delayed", "unassigned", "pending", "active"] as const).map((key) =>
      <div key={key} className={key !== "active" && current[key] > 0 ? "attention" : ""}>
        <dt>{i.t(`k.${key}`)}</dt><dd>{i.num(current[key] ?? 0)}</dd>
      </div>)}</dl>
    {can("orders.read") && <Btn kind="primary" onClick={() => go("/live")}>{i.t("nav.live")}</Btn>}
  </section>;
}
function Leaders({ d, z }: { d: Row[]; z: Row[] }) {
  const i = useI18n(), top = (l: Row[], k: string) => l.filter((x) => x[k] != null && x[k] > 0).sort((a, b) => b[k] - a[k])[0], line = (k: Key, x: Row | undefined, v: (r: Row) => string): false | [string, string] => (x ? [i.t(k), `${i.pick(x, "name")} (${v(x)})`] : [i.t(k), "—"]);
  return <section><h2 className="mb-2 text-lg">{i.t("nav.geography")}</h2><div className="panel p-4"><Dl rows={[line("dash.g_requested", top(d, "orders"), (x) => i.t("u.orders_n", { n: x.orders })), d[0]?.estimated_contribution_minor !== undefined && line("dash.g_profitable", top(d, "estimated_contribution_minor"), (x) => i.money(x.estimated_contribution_minor)), line("dash.g_active_zone", top(z, "orders"), (x) => i.t("u.orders_n", { n: x.orders })), line("dash.g_density", top(d, "customers"), (x) => `${x.customers} ${i.t("k.customers")}`), line("dash.g_travel", top(z, "avg_travel_m"), (x) => i.km(x.avg_travel_m)), line("dash.g_growing", top(d, "growth"), (x) => i.pct(x.growth))]} /></div></section>;
}
/** What is happening right now: map, today's boards and everything that needs a person. */
export function Live() {
  const i = useI18n(), day = today(), q = useApi<{ rows: Row[] }>("/orders", { from: day, to: day, limit: 200, sort: "scheduled_start", dir: "asc" }, { refetchInterval: 15_000 }), open = useApi<{ rows: Row[]; total: number }>("/orders", { status: "draft,pending_confirmation", limit: 20 }, { refetchInterval: 15_000 });
  return <Page title={i.t("nav.live")} crumbs={[[i.t("nav.overview")]]} intro={i.t("live.intro")}><Load q={q}>{(d) => { const act = d.rows.filter((o) => ["on_the_way", "arrived", "washing", "quality_check"].includes(o.status)), late = d.rows.filter((o) => isLate(o)), un = d.rows.filter((o) => ["confirmed", "scheduled"].includes(o.status) && !o.team_id && !o.employee_id), next = d.rows.filter((o) => o.status === "assigned" && !isLate(o));
    return <div className="grid gap-5"><Figures items={[["active", act.length], ["delayed", late.length], ["unassigned", un.length], ["pending", open.data?.total ?? 0], ["completed", d.rows.filter((o) => o.status === "completed").length]].map(([k, n]) => ({ k: k as string, value: i.num(n as number) }))} /><OrdersMap className="h-[56dvh]" filter={{ from: day, to: day }} /><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{([["live.attention", late], ["live.now", act], ["live.next", next], ["live.confirm", [...un, ...(open.data?.rows ?? [])]]] as [Key, Row[]][]).map(([k, l]) => <section key={k} className="grid content-start gap-2 rounded-lg bg-sunk p-3"><h2 className="flex justify-between text-base">{i.t(k)}<span className="text-mute">{l.length}</span></h2>{l.slice(0, 12).map((o) => <OrderLine key={o.id} o={o} late={isLate(o)} />)}{!l.length && <p className="py-2 text-sm text-mute">{i.t("live.none")}</p>}</section>)}</div></div>; }}</Load></Page>;
}
export function Daily() {
  const i = useI18n(), [p, set] = useParams2(), day = p.day ?? today(), q = useApi<{ current: Row; previous: Row }>("/analytics/overview", { preset: "custom", from: day, to: day }), can = useCan();
  return <Page title={i.t("nav.daily")} crumbs={[[i.t("nav.overview")]]}><div className="grid gap-5"><DayNav day={day} setDay={(d) => set({ day: d })} /><Load q={q}>{(d) => <><Figures big items={figs(i, d, can("finance.read") ? ["cars_washed", "completed", "revenue_minor", "collected_minor"] : ["cars_washed", "completed", "cancelled", "on_time_rate"])} /><Figures items={figs(i, d, ["orders", "cars_booked", "capacity_used", "rule_exceptions", "review_visits", "vat_minor", "travel_fee_minor", "pending", "active", "cancelled", "unassigned", "delayed", "new_customers", "avg_service_min", "avg_travel_min", "on_time_rate", "utilization", "expenses_minor", "net_profit_minor", "outstanding_minor", "refunds_minor", "avg_response_min"])} /></>}</Load>{can("orders.read") && <section><h2 className="mb-3 text-lg">{i.t("dash.by_team")}</h2><Board day={day} setDay={(d) => set({ day: d })} /></section>}</div></Page>;
}
export function Notifications() {
  const i = useI18n(), [p, set] = useParams2(), off = Number(p.page ?? 0) * 50, q = useApi<{ rows: Row[]; unread: number }>("/notifications", { limit: 50, offset: off, unread: p.unread, category: p.category }, { refetchInterval: 30_000 }), all = useAction(() => api.post("/notifications/read", { id: null }), { ok: "u.saved" }), go = useNavigate();
  return <Page title={i.t("nav.notifications")} crumbs={[[i.t("nav.overview")]]} actions={<><Btn onClick={() => go("/account")}>{i.t("u.notif_prefs")}</Btn><Btn busy={all.busy} disabled={!q.data?.unread} onClick={() => all.run()}>{i.t("u.read_all")}</Btn></>}><Panel flush><div className="flex flex-wrap gap-2 border-b border-line p-3"><Segmented label={i.t("nav.notifications")} value={p.unread ? "1" : "0"} onChange={(v) => set({ unread: v === "1" ? "1" : null })} items={[["0", i.t("u.all")], ["1", i.t("u.unread")]]} /><span className="w-56"><Sel l={i.t("f.kind")} v={p.category} on={(category) => set({ category })} o={NOTIFICATION_CATEGORIES.map((c) => [c, i.t(`nc.${c}` as Key)])} /></span></div><Load q={q}>{(d) => d.rows.length ? <div className="divide-y divide-line">{d.rows.map((n) => <NoteRow key={n.id} n={n} />)}</div> : <Empty title={i.t("u.no_notifications")} />}</Load>{(off > 0 || q.data?.rows.length === 50) && <div className="flex justify-end gap-2 border-t border-line p-3"><Btn small disabled={!off} onClick={() => set({ page: String(off / 50 - 1) })}>{i.t("u.previous")}</Btn><Btn small disabled={q.data?.rows.length !== 50} onClick={() => set({ page: String(off / 50 + 1) })}>{i.t("u.next")}</Btn></div>}</Panel></Page>;
}
